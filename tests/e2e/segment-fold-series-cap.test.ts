/**
 * Unit tests for SegmentFoldGather's configurable series cap (F-X-30).
 *
 * `clickSeries`/`cplSeries` were previously capped by a hardcoded
 * `SERIES_CAP = 48` literal, completely independent of the
 * `sourceEval.baselineMax` config field the UI exposes as "Baseline history
 * size." `SegmentFoldGather` now accepts the cap as a constructor
 * parameter (defaulting to `ConfigEntity.CONFIG_DEFAULTS.sourceEval.baselineMax`),
 * so the control is real and independently verifiable without needing the
 * full ingest pipeline wired to a live config.
 *
 * These tests drive `SegmentFoldGather.initial`/`.reduce` directly with real
 * Dagonizer primitives (`Batch`, `NodeStateBase`) — no part of Dagonizer's
 * own contract is faked, only the surrounding parent-state object (a plain
 * `{}`) and a structural accessor matching `SegmentFoldGather`'s own
 * documented `StateAccessorType`.
 */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import type { GatherConfigType, GatherRecordType, ItemType } from '@studnicky/dagonizer';

import { Batch, NodeStateBase } from '@studnicky/dagonizer';

import type { DagServices } from '../../src/dags/services/DagServices.js';
import type { GeoSegmentMetrics } from '../../src/dags/state/GeoSegmentMetrics.js';

import { ScoreContribution } from '../../src/nodes/score/ScoreContribution.js';
import { SegmentFoldGather } from '../../src/nodes/score/SegmentFoldGather.js';
import { ConfigEntity } from '../../src/schemas/config/ConfigEntity.js';

// ── Helpers ────────────────────────────────────────────────────────────────────

const GATHER_CONFIG: GatherConfigType = { 'strategy': 'segment-fold' };

const DIMENSION_KEY: GeoSegmentMetrics.DimensionKeyType = {
  'country': 'US',
  'daypart': 5,
  'device': 'desktop',
  'geohash': 'seg',
  'page': null
};

/** SegmentFoldGather's constructor accepts a scoring service but never calls it. */
const NOOP_SCORING: DagServices.ScoringServiceInterface = {
  'evaluate': () => {
    throw new Error('SegmentFoldGather does not call ScoringServiceInterface.evaluate');
  }
};

type StateAccessorType = {
  'get': (state: object, path: string) => unknown;
  'set': (state: object, path: string, value: unknown) => void;
};

/** NodeStateBase clones read/write via metadata; the flat parent state reads/writes plain properties. */
const ACCESSOR: StateAccessorType = {
  'get': (state, path) => {
    if (state instanceof NodeStateBase) {
      return state.getMetadata(path);
    }
    return (state as Record<string, unknown>)[path];
  },
  'set': (state, path, value) => {
    (state as Record<string, unknown>)[path] = value;
  }
};

function mkContribution(overrides: Partial<ScoreContribution.Type>): ScoreContribution.Type {
  return {
    'approvalLatencyCountDelta': 0,
    'approvalLatencyMsDelta': 0,
    'approvedDelta': 0,
    'campaignIdFacet': null,
    'clickDelta': 0,
    'complaintDelta': 0,
    'dimensionKey': DIMENSION_KEY,
    'duplicateDelta': 0,
    'leadDelta': 0,
    'offerIdFacet': null,
    'payoutDelta': 0,
    'perRecordComposite': null,
    'perRecordTier': null,
    'platformFacet': 'everflow',
    'postbackDelta': 0,
    'recordIri': null,
    'refundValueDelta': 0,
    'regionFacet': null,
    'rejectedDelta': 0,
    'reportedConversionsDelta': 0,
    'revenueDelta': 0,
    'saleValueDelta': 0,
    'spendDelta': 0,
    'totalDelta': 1,
    'unsubscribeDelta': 0,
    'validContactDelta': 0,
    ...overrides
  };
}

/** Builds a real `Batch` of clone records, each carrying one contribution in its clone state's metadata. */
function mkBatch(contributions: readonly ScoreContribution.Type[]): Batch<GatherRecordType> {
  const items: ItemType<GatherRecordType>[] = contributions.map((contribution, i) => {
    const cloneState = new NodeStateBase();
    cloneState.setMetadata(ScoreContribution.METADATA_KEY, contribution);
    const record: GatherRecordType = {
      'cloneState': cloneState,
      'index': i,
      'item': null,
      'output': 'default',
      'terminalOutcome': 'completed'
    };
    return { 'id': String(i), 'state': record };
  });
  return Batch.from(items);
}

/** Runs `initial` + `reduce` over `contributions` (all sharing DIMENSION_KEY) and returns the single resulting bucket. */
function runFold(contributions: readonly ScoreContribution.Type[], seriesCap?: number): GeoSegmentMetrics.Type {
  const strategy = seriesCap === undefined
    ? new SegmentFoldGather(NOOP_SCORING, 25_000)
    : new SegmentFoldGather(NOOP_SCORING, 25_000, seriesCap);
  const state = new NodeStateBase();
  strategy.initial(GATHER_CONFIG, state, ACCESSOR);
  strategy.reduce(GATHER_CONFIG, mkBatch(contributions), state, ACCESSOR);

  const accumulator = ACCESSOR.get(state, ScoreContribution.AGGREGATES_KEY) as GeoSegmentMetrics.FoldAccumulatorType;
  const [bucket] = Object.values(accumulator);
  assert.ok(bucket !== undefined, 'fold must produce exactly one bucket for the shared dimension key');
  return bucket;
}

// ── Tests ─────────────────────────────────────────────────────────────────────

describe('SegmentFoldGather — configurable series cap (F-X-30)', () => {

  it('caps clickSeries at the configured seriesCap, not the old hardcoded 48', () => {
    const contributions = Array.from({ 'length': 60 }, () => mkContribution({ 'clickDelta': 1 }));

    const cappedAt10 = runFold(contributions, 10);
    assert.equal(cappedAt10.clickSeries.length, 10, 'clickSeries must cap at the configured value (10), not 48');

    const cappedAt30 = runFold(contributions, 30);
    assert.equal(cappedAt30.clickSeries.length, 30, 'a different configured cap must produce a different observed clickSeries length');
  });

  it('caps cplSeries at the configured seriesCap', () => {
    const contributions = Array.from({ 'length': 60 }, () => mkContribution({ 'leadDelta': 1, 'spendDelta': 1 }));

    const cappedAt10 = runFold(contributions, 10);
    assert.equal(cappedAt10.cplSeries.length, 10, 'cplSeries must cap at the configured value (10)');

    const cappedAt30 = runFold(contributions, 30);
    assert.equal(cappedAt30.cplSeries.length, 30, 'a different configured cap must produce a different observed cplSeries length');
  });

  it('falls back to ConfigEntity.CONFIG_DEFAULTS.sourceEval.baselineMax when no cap is supplied', () => {
    const contributions = Array.from({ 'length': 60 }, () => mkContribution({ 'clickDelta': 1 }));
    const bucket = runFold(contributions);

    assert.equal(
      bucket.clickSeries.length,
      ConfigEntity.CONFIG_DEFAULTS.sourceEval.baselineMax,
      'unspecified cap falls back to the configured baselineMax default, not a literal disconnected from config'
    );
  });

});
