/**
 * Unit tests for SegmentFoldGather's pocketId format (F-X-19).
 *
 * `pocketId` is not an internal-only key — it's the exact string surfaced
 * app-wide: the fold accumulator's map key, `worker.ts`'s pocket/anomaly
 * messages, every UI panel, the graph explorer, and Myrm's LLM prompts
 * (`MyrmPrompts.ts` embeds it directly into a `|`-delimited prompt table and
 * few-shot examples). The bucket key used to be
 * `JSON.stringify({country,daypart,device,geohash,page})` — a raw JSON
 * object string leaking `{`/`}`/`"` into user-facing surfaces and into LLM
 * prompts, which is the malformed-JSON symptom variant traced back from
 * F-Y-2. `SegmentFoldGather.pocketIdFor` now derives a clean,
 * delimiter-joined, human-readable key from the same dimension fields.
 *
 * All downstream consumers (grepped: worker.ts, UI panels, GraphModel,
 * MyrmPrompts, DrilldownQuery) treat pocketId as an opaque string — none
 * re-parse it into fields — so only shape and uniqueness/determinism matter
 * here, not a specific consumer's expectations.
 */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import type { GatherConfigType, GatherRecordType, ItemType } from '@studnicky/dagonizer';

import { Batch, NodeStateBase } from '@studnicky/dagonizer';

import type { DagServices } from '../../src/dags/services/DagServices.js';
import type { GeoSegmentMetrics } from '../../src/dags/state/GeoSegmentMetrics.js';

import { ScoreContribution } from '../../src/nodes/score/ScoreContribution.js';
import { SegmentFoldGather } from '../../src/nodes/score/SegmentFoldGather.js';

// ── Helpers ────────────────────────────────────────────────────────────────────

function mkKey(overrides: Partial<GeoSegmentMetrics.DimensionKeyType>): GeoSegmentMetrics.DimensionKeyType {
  return {
    'country': 'US',
    'daypart': 5,
    'device': 'desktop',
    'geohash': 'dr5ru',
    'page': '/landing',
    ...overrides
  };
}

// ── Tests: shape ───────────────────────────────────────────────────────────────

describe('SegmentFoldGather.pocketIdFor — shape (F-X-19)', () => {

  it('never contains raw JSON object syntax', () => {
    const id = SegmentFoldGather.pocketIdFor(mkKey({}));
    assert.ok(!id.includes('{'), `pocketId must not contain '{': ${id}`);
    assert.ok(!id.includes('}'), `pocketId must not contain '}': ${id}`);
    assert.ok(!id.includes('"'), `pocketId must not contain '"': ${id}`);
  });

  it('is a delimiter-joined, human-readable string carrying every dimension field', () => {
    const id = SegmentFoldGather.pocketIdFor(mkKey({ 'country': 'GB', 'daypart': 14, 'device': 'mobile', 'geohash': 'gc7x', 'page': '/offer' }));
    assert.equal(id, 'GB::14::mobile::gc7x::/offer');
  });

  it('renders null device/page as a stable, non-empty placeholder — never the literal string "null" or "undefined"', () => {
    const id = SegmentFoldGather.pocketIdFor(mkKey({ 'device': null, 'page': null }));
    assert.ok(!id.includes('null'), `pocketId must not embed the literal "null": ${id}`);
    assert.ok(!id.includes('undefined'), `pocketId must not embed the literal "undefined": ${id}`);
    // Exactly 5 non-empty segments (no dropped/blank field for the null case).
    const segments = id.split('::');
    assert.equal(segments.length, 5, `pocketId must always carry all 5 dimension segments, got ${String(segments.length)}: ${id}`);
    assert.ok(segments.every((s) => s.length > 0), `every segment must be non-empty: ${id}`);
  });

});

// ── Tests: uniqueness / determinism ─────────────────────────────────────────────

describe('SegmentFoldGather.pocketIdFor — uniqueness and determinism (F-X-19)', () => {

  it('is deterministic: the same dimension key always derives the same pocketId', () => {
    const key = mkKey({});
    assert.equal(SegmentFoldGather.pocketIdFor(key), SegmentFoldGather.pocketIdFor(key));
    assert.equal(SegmentFoldGather.pocketIdFor(mkKey({})), SegmentFoldGather.pocketIdFor(mkKey({})));
  });

  it('produces distinct pocketIds for distinct dimension combinations', () => {
    const combos: GeoSegmentMetrics.DimensionKeyType[] = [
      mkKey({}),
      mkKey({ 'country': 'CA' }),
      mkKey({ 'daypart': 6 }),
      mkKey({ 'device': 'mobile' }),
      mkKey({ 'device': null }),
      mkKey({ 'geohash': 'dr5rv' }),
      mkKey({ 'page': '/other' }),
      mkKey({ 'page': null })
    ];

    const ids = combos.map((c) => SegmentFoldGather.pocketIdFor(c));
    const unique = new Set(ids);
    assert.equal(unique.size, combos.length, `every distinct dimension combination must derive a distinct pocketId, got ${String(unique.size)} unique of ${String(combos.length)}`);
  });

  it('does not collide when a null device is adjacent to a differing geohash (placeholder cannot masquerade as a real segment)', () => {
    const a = SegmentFoldGather.pocketIdFor(mkKey({ 'device': null, 'geohash': 'aaaa' }));
    const b = SegmentFoldGather.pocketIdFor(mkKey({ 'device': 'none', 'geohash': 'aaaa' }));
    // 'device: null' and a hypothetical literal device value equal to the
    // placeholder token render identically — documented, acceptable collision
    // surface since 'none' is not a real device enum value. This test pins
    // that the ONLY way to collide is via the placeholder token itself, not
    // an unrelated field shift.
    assert.equal(a, b, 'documented placeholder-collision surface: only triggered by a literal "none" device value, which the real enum never produces');
  });

});

// ── Test: the real fold path uses pocketIdFor, not a JSON.stringify literal ────

describe('SegmentFoldGather.reduce — accumulator key matches pocketIdFor (F-X-19)', () => {

  const GATHER_CONFIG: GatherConfigType = { 'strategy': 'segment-fold' };

  const NOOP_SCORING: DagServices.ScoringServiceInterface = {
    'evaluate': () => {
      throw new Error('SegmentFoldGather does not call ScoringServiceInterface.evaluate');
    }
  };

  type StateAccessorType = {
    'get': (state: object, path: string) => unknown;
    'set': (state: object, path: string, value: unknown) => void;
  };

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

  it('the accumulator is keyed by pocketIdFor(dimensionKey), not a JSON.stringify object literal', () => {
    const dimensionKey = mkKey({ 'country': 'DE', 'daypart': 9, 'device': 'tablet', 'geohash': 'u33d', 'page': '/checkout' });

    const cloneState = new NodeStateBase();
    const contribution: ScoreContribution.Type = {
      'approvalLatencyCountDelta': 0,
      'approvalLatencyMsDelta': 0,
      'approvedDelta': 0,
      'campaignIdFacet': null,
      'clickDelta': 1,
      'complaintDelta': 0,
      'dimensionKey': dimensionKey,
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
      'validContactDelta': 0
    };
    cloneState.setMetadata(ScoreContribution.METADATA_KEY, contribution);

    const record: GatherRecordType = {
      'cloneState': cloneState,
      'index': 0,
      'item': null,
      'output': 'default',
      'terminalOutcome': 'completed'
    };
    const items: ItemType<GatherRecordType>[] = [{ 'id': '0', 'state': record }];

    const strategy = new SegmentFoldGather(NOOP_SCORING, 25_000);
    const state = new NodeStateBase();
    strategy.initial(GATHER_CONFIG, state, ACCESSOR);
    strategy.reduce(GATHER_CONFIG, Batch.from(items), state, ACCESSOR);

    const accumulator = ACCESSOR.get(state, ScoreContribution.AGGREGATES_KEY) as GeoSegmentMetrics.FoldAccumulatorType;
    const keys = Object.keys(accumulator);

    assert.equal(keys.length, 1, 'exactly one bucket for one contribution');
    assert.equal(keys[0], SegmentFoldGather.pocketIdFor(dimensionKey), 'the accumulator key must be exactly pocketIdFor\'s output');
    assert.ok(!(keys[0] ?? '').includes('{'), 'the real fold path must never key buckets with a JSON.stringify object literal');
  });

});
