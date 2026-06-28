/**
 * data-gaps.test.ts — unit tests for ComputeDataGaps and the DATA_GAPS FSM event.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { AppMachine } from '../../src/app/machine/AppMachine.js';
import { ComputeDataGaps } from '../../src/orchestration/computeDataGaps.js';
import type { GeoSegmentMetrics } from '../../src/dags/state/GeoSegmentMetrics.js';

// Minimal bucket factory
function makeBucket(overrides: Partial<GeoSegmentMetrics.Type> = {}): GeoSegmentMetrics.Type {
  return {
    clickSeries: [],
    counters: {
      approvalLatencyCount: 0,
      approvalLatencyMsSum: 0,
      approvedCount: 0,
      clickCount: 0,
      complaintCount: 0,
      duplicateCount: 0,
      leadCount: 0,
      payout: 0,
      postbackCount: 0,
      refundValue: 0,
      rejectedCount: 0,
      reportedConversions: 0,
      revenue: 0,
      saleValue: 0,
      spend: 0,
      totalCount: 0,
      unsubscribeCount: 0,
      validContactCount: 0,
    },
    cplSeries: [],
    dimensionKey: {
      country: 'US',
      daypart: 0,
      device: null,
      geohash: 'abcd',
      offerId: null,
      page: null,
      platform: 'meta',
      region: null,
    },
    metrics: {
      approvedLeadRate: null,
      confidence: null,
      cpl: null,
      margin: null,
      revenuePerLead: null,
      signals: null,
      tier: null,
      trafficQuality: null,
    },
    sampleIris: [],
    updatedAt: 0,
    ...overrides,
  };
}

/** Default low-sample threshold matching ConfigEntity.CONFIG_DEFAULTS.sourceEval.minBaselineSamples. */
const MIN_BASELINE_SAMPLES = 5;

test('ComputeDataGaps.fromFold — empty fold returns empty result', () => {
  const result = ComputeDataGaps.fromFold({}, MIN_BASELINE_SAMPLES);
  assert.equal(result.gaps.size, 0);
  assert.equal(result.lowSamplePocketIds.size, 0);
  assert.deepEqual(result.globalWarnings, []);
});

test('ComputeDataGaps.fromFold — bucket with null signals emits all 7 gaps', () => {
  const fold: GeoSegmentMetrics.FoldAccumulatorType = {
    pk1: makeBucket({ metrics: { approvedLeadRate: null, confidence: null, cpl: null, margin: null, revenuePerLead: null, signals: null, tier: null, trafficQuality: null } }),
  };
  const result = ComputeDataGaps.fromFold(fold, MIN_BASELINE_SAMPLES);
  const pk1Gaps = result.gaps.get('pk1');
  assert.ok(pk1Gaps, 'expected gaps for pk1');
  assert.equal(pk1Gaps.length, 7);
  const signals = pk1Gaps.map(g => g.signal);
  for (const s of ['cadence', 'contamination', 'delayedValue', 'monetization', 'platformTruth', 'suppression', 'validity'] as const) {
    assert.ok(signals.includes(s), `expected ${s} gap`);
  }
});

test('ComputeDataGaps.fromFold — bucket with all signals populated emits no gaps', () => {
  const signals: GeoSegmentMetrics.SignalsBreakdownType = {
    cadence: 0.8,
    contamination: 0.1,
    delayedValue: 0.5,
    monetization: 0.9,
    platformTruth: 0.95,
    suppression: 0.05,
    validity: 0.7,
  };
  const fold: GeoSegmentMetrics.FoldAccumulatorType = {
    pk1: makeBucket({
      counters: { ...makeBucket().counters, totalCount: 100, leadCount: 50, postbackCount: 10 },
      metrics: { approvedLeadRate: null, confidence: 0.9, cpl: null, margin: null, revenuePerLead: null, signals, tier: 'scale', trafficQuality: 0.8 },
    }),
  };
  const result = ComputeDataGaps.fromFold(fold, MIN_BASELINE_SAMPLES);
  assert.equal(result.gaps.size, 0);
  assert.ok(!result.lowSamplePocketIds.has('pk1'), 'totalCount=100 should not be low-sample');
});

test('ComputeDataGaps.fromFold — low-sample boundary derives from minBaselineSamples', () => {
  const below: GeoSegmentMetrics.FoldAccumulatorType = {
    pk1: makeBucket({ counters: { ...makeBucket().counters, totalCount: 4 } }),
  };
  const atFloor: GeoSegmentMetrics.FoldAccumulatorType = {
    pk1: makeBucket({ counters: { ...makeBucket().counters, totalCount: 5 } }),
  };
  // With minBaselineSamples=5: totalCount=4 is low-sample, totalCount=5 is not.
  assert.ok(ComputeDataGaps.fromFold(below, 5).lowSamplePocketIds.has('pk1'), '4 < 5 → low-sample');
  assert.ok(!ComputeDataGaps.fromFold(atFloor, 5).lowSamplePocketIds.has('pk1'), '5 >= 5 → not low-sample');
  // Threshold is tunable: raising it to 10 flags the 5-record pocket.
  assert.ok(ComputeDataGaps.fromFold(atFloor, 10).lowSamplePocketIds.has('pk1'), '5 < 10 → low-sample');
});

test('ComputeDataGaps.fromFold — global warning when no postback or reported conversions', () => {
  const fold: GeoSegmentMetrics.FoldAccumulatorType = {
    pk1: makeBucket({ counters: { ...makeBucket().counters, totalCount: 50, leadCount: 30 } }),
  };
  const result = ComputeDataGaps.fromFold(fold, MIN_BASELINE_SAMPLES);
  assert.equal(result.globalWarnings.length, 1);
  assert.ok(result.globalWarnings[0]!.includes('no downstream value data'));
});

test('ComputeDataGaps.fromFold — no global warning when postbacks present', () => {
  const fold: GeoSegmentMetrics.FoldAccumulatorType = {
    pk1: makeBucket({ counters: { ...makeBucket().counters, totalCount: 50, postbackCount: 5, reportedConversions: 5 } }),
  };
  const result = ComputeDataGaps.fromFold(fold, MIN_BASELINE_SAMPLES);
  assert.ok(!result.globalWarnings.some(w => w.includes('no downstream value data')));
});

test('AppMachine DATA_GAPS: folds gaps into state', () => {
  const m = new AppMachine();
  const init = m.getInitialState();
  const result = m.reduce(init, {
    type: 'DATA_GAPS',
    gaps: [
      { pocketId: 'pk1', signal: 'validity', reason: 'lead count is zero' },
      { pocketId: 'pk1', signal: 'monetization', reason: 'no spend data' },
      { pocketId: 'pk2', signal: 'cadence', reason: 'fewer than 3 non-zero click observations' },
    ],
    globalWarnings: ['no downstream value data'],
    lowSamplePocketIds: ['pk1'],
  });
  assert.equal(result.state.dataGaps.get('pk1')?.length, 2);
  assert.equal(result.state.dataGaps.get('pk2')?.length, 1);
  assert.deepEqual(result.state.dataGlobalWarnings, ['no downstream value data']);
  assert.ok(result.state.lowSamplePocketIds.has('pk1'));
  assert.ok(!result.state.lowSamplePocketIds.has('pk2'));
  assert.equal(result.effects.length, 0);
});

test('AppMachine CLEARED: resets dataGaps and lowSamplePocketIds', () => {
  const m = new AppMachine();
  const init = m.getInitialState();
  const withGaps = m.reduce(init, {
    type: 'DATA_GAPS',
    gaps: [{ pocketId: 'pk1', signal: 'validity', reason: 'test' }],
    globalWarnings: [],
    lowSamplePocketIds: ['pk1'],
  });
  const cleared = m.reduce(withGaps.state, { type: 'CLEARED' });
  assert.equal(cleared.state.dataGaps.size, 0);
  assert.equal(cleared.state.lowSamplePocketIds.size, 0);
  assert.deepEqual(cleared.state.dataGlobalWarnings, []);
});
