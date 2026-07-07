/**
 * Unit tests for TrafficQuality.composite's insufficient-data guard and
 * BucketScore.derive's end-to-end tiering (F-S-11).
 *
 * Root cause: `composite()` defaulted `base` to 0 whenever every positive
 * signal (validity, monetization, platformTruth, cadence) was null or
 * disabled — indistinguishable from "positive signals scored the worst
 * possible value." Any bucket with a nonzero `totalCount` but no real
 * quality signal (no leads, no spend, no postback data) trivially resolves
 * `contamination`/`suppression` to 0 (their only requirement is
 * `totalCount > 0`), which bypasses `EvaluateBucket`'s cold-start bypass
 * (it requires fewer than 2 non-null signals) and falls into `composite()`
 * with a phantom `base = 0`, landing every such bucket in the poison band.
 *
 * `composite()` now returns `{ score: 0, tier: 'uncertain' }` directly when
 * no positive signal contributes any weight, before the base/penalty
 * subtraction ever runs.
 */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import type { GeoSegmentMetrics } from '../../src/dags/state/GeoSegmentMetrics.js';

import { BucketScore } from '../../src/scoring/BucketScore.js';
import { ConfigEntity } from '../../src/schemas/config/ConfigEntity.js';
import { TrafficQuality } from '../../src/scoring/TrafficQuality.js';

// ── Helpers ────────────────────────────────────────────────────────────────────

const DIMENSION_KEY: GeoSegmentMetrics.DimensionKeyType = {
  'country': 'US',
  'daypart': 12,
  'device': 'desktop',
  'geohash': 'abc',
  'page': null
};

const SCORING_CONFIG: BucketScore.ScoringConfigType = {
  'signals': ConfigEntity.CONFIG_DEFAULTS.signals,
  'sourceEval': ConfigEntity.CONFIG_DEFAULTS.sourceEval,
  'tierThresholds': ConfigEntity.CONFIG_DEFAULTS.tierThresholds
};

function mkCounters(overrides: Partial<GeoSegmentMetrics.CountersType>): GeoSegmentMetrics.CountersType {
  return {
    'approvalLatencyCount': 0,
    'approvalLatencyMsSum': 0,
    'approvedCount': 0,
    'clickCount': 0,
    'complaintCount': 0,
    'duplicateCount': 0,
    'leadCount': 0,
    'payout': 0,
    'postbackCount': 0,
    'refundValue': 0,
    'rejectedCount': 0,
    'reportedConversions': 0,
    'revenue': 0,
    'saleValue': 0,
    'spend': 0,
    'totalCount': 0,
    'unsubscribeCount': 0,
    'validContactCount': 0,
    ...overrides
  };
}

function mkBucket(overrides: {
  'attributedSpend'?: number | null;
  'clickSeries'?: number[];
  'counters': GeoSegmentMetrics.CountersType;
  'cplSeries'?: number[];
}): GeoSegmentMetrics.Type {
  return {
    'attributedSpend': overrides.attributedSpend ?? null,
    'clickSeries': overrides.clickSeries ?? [],
    'counters': overrides.counters,
    'cplSeries': overrides.cplSeries ?? [],
    'dimensionKey': DIMENSION_KEY,
    'facets': { 'offerIds': [], 'regions': [] },
    'metrics': {
      'approvedLeadRate': null,
      'confidence': null,
      'cpl': null,
      'margin': null,
      'revenuePerLead': null,
      'signals': null,
      'tier': null,
      'trafficQuality': null
    },
    'platforms': [],
    'sampleIris': [],
    'sourceRows': [],
    'updatedAt': 0
  };
}

// ── Tests ─────────────────────────────────────────────────────────────────────

describe('TrafficQuality.composite — insufficient-data guard', () => {

  it('tiers uncertain when no positive signal has any weight (all null/disabled)', () => {
    const result = TrafficQuality.composite({
      'signals': {
        'cadence': null,
        'contamination': 0,
        'delayedValue': null,
        'monetization': null,
        'platformTruth': null,
        'suppression': 0,
        'validity': null
      },
      'signalsConfig': ConfigEntity.CONFIG_DEFAULTS.signals
    });

    assert.equal(result.tier, 'uncertain', 'no positive-axis evidence must not default to poison');
    assert.equal(result.score, 0, 'score reports 0 for the no-evidence case (not a scored poison value)');
  });

  it('still computes a real composite when at least one positive signal is available', () => {
    const result = TrafficQuality.composite({
      'signals': {
        'cadence': null,
        'contamination': 0,
        'delayedValue': null,
        'monetization': 0.9,
        'platformTruth': null,
        'suppression': 0,
        'validity': null
      },
      'signalsConfig': ConfigEntity.CONFIG_DEFAULTS.signals
    });

    assert.equal(result.tier, 'scale', 'a single strong positive signal drives a real score, not the uncertain bypass');
    assert.ok(result.score > 0.75, `expected scale-range score, got ${String(result.score)}`);
  });

  it('a well-sampled bucket with genuinely bad signals still poisons', () => {
    const result = TrafficQuality.composite({
      'signals': {
        'cadence': 0,
        'contamination': 0.8,
        'delayedValue': null,
        'monetization': 0.005,
        'platformTruth': null,
        'suppression': 0.5,
        'validity': 0.005
      },
      'signalsConfig': ConfigEntity.CONFIG_DEFAULTS.signals
    });

    assert.equal(result.tier, 'poison', 'genuine bad signals must still classify as poison (no overcorrection)');
  });

});

describe('BucketScore.derive — F-S-11 end-to-end tiering', () => {

  it('a pocket with a nonzero record count but no real quality signal tiers uncertain, not poison', () => {
    // 2 click_fact records folded, no leads/spend/postback/reported-conversions.
    // clickSeries has fewer than MIN_CV_OBSERVATIONS(3) non-zero entries, so
    // cadence is null; leadCount=0 keeps validity null; spend=0 with an empty
    // cplSeries keeps monetization null; postbackCount=0 keeps platformTruth
    // null. contamination/suppression trivially resolve to 0 (their only
    // requirement is totalCount > 0), which is exactly the shape that used
    // to fall through to a phantom poison score.
    const bucket = mkBucket({
      'clickSeries': [1, 1],
      'counters': mkCounters({ 'clickCount': 2, 'totalCount': 2 })
    });

    const metrics = BucketScore.derive(bucket, SCORING_CONFIG);

    assert.equal(metrics.tier, 'uncertain', `expected uncertain for a no-signal pocket, got ${String(metrics.tier)}`);
  });

  it('re-derivation via BucketScore.derive is identical whether called at ingest or re-tune time', () => {
    // The CRITICAL invariant: the same bucket + same config slice must derive
    // the same tier every time it's called, since ingest and the worker's
    // config re-tune path both route through BucketScore.derive.
    const bucket = mkBucket({
      'clickSeries': [1, 1],
      'counters': mkCounters({ 'clickCount': 2, 'totalCount': 2 })
    });

    const first = BucketScore.derive(bucket, SCORING_CONFIG);
    const second = BucketScore.derive(bucket, SCORING_CONFIG);

    assert.equal(first.tier, second.tier, 'tier must be stable across repeated derivations');
    assert.equal(first.trafficQuality, second.trafficQuality, 'composite score must be stable across repeated derivations');
    assert.equal(first.tier, 'uncertain');
  });

  it('a sparse pocket with genuinely good partial signal data is not silently forced to poison', () => {
    // Only 3 lead_fact records ever folded (well below minBaselineSamples=5),
    // but every one is a valid, approved contact — the signal genuinely says
    // "good," so sparsity alone must not push the tier toward poison.
    const bucket = mkBucket({
      'counters': mkCounters({
        'approvedCount': 3,
        'leadCount': 3,
        'totalCount': 3,
        'validContactCount': 3
      })
    });

    const metrics = BucketScore.derive(bucket, SCORING_CONFIG);

    assert.notEqual(metrics.tier, 'poison', `sparse-but-good data must not poison, got ${String(metrics.tier)}`);
  });

  it('a sparse pocket with genuinely bad partial signal data still poisons', () => {
    // Only 1 spend_fact record ever folded, but its ROAS is catastrophic —
    // the signal genuinely says "bad," so the fix must not overcorrect
    // sparse buckets into a blanket uncertain classification either.
    const bucket = mkBucket({
      'counters': mkCounters({ 'revenue': 1, 'spend': 100, 'totalCount': 1 })
    });

    const metrics = BucketScore.derive(bucket, SCORING_CONFIG);

    assert.equal(metrics.tier, 'poison', `genuinely bad sparse signal must still poison, got ${String(metrics.tier)}`);
  });

  it('a well-sampled pocket with bad signals across the board still poisons (no regression)', () => {
    const bucket = mkBucket({
      'clickSeries': [10, 10, 10],
      'counters': mkCounters({
        'approvedCount': 5,
        'clickCount': 100,
        'complaintCount': 0,
        'leadCount': 100,
        'rejectedCount': 80,
        'revenue': 10,
        'spend': 1000,
        'totalCount': 100,
        'unsubscribeCount': 50,
        'validContactCount': 10
      })
    });

    const metrics = BucketScore.derive(bucket, SCORING_CONFIG);

    assert.equal(metrics.tier, 'poison', `well-sampled genuinely poison pocket must remain poison, got ${String(metrics.tier)}`);
  });

});
