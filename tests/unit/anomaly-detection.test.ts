/**
 * anomaly-detection.test.ts — behavioural tests for the alerts module.
 *
 * Covers:
 *   AnomalyDetector
 *     - Returns empty array when population is below minPopulationSize.
 *     - Detects a contamination-signal outlier pocket (poison spike).
 *     - Detects a composite-quality outlier pocket.
 *     - Does NOT flag pockets from a homogeneous normal population.
 *     - Assigns correct severity: critical / high / medium by |z|.
 *     - Respects custom zScoreThreshold.
 *     - Handles null signals gracefully (excludes from population stats).
 *
 *   Anomaly schema
 *     - `validate` accepts a well-formed anomaly.
 *     - `validate` rejects a record missing required fields.
 *
 * Run: npx tsx --test tests/unit/anomaly-detection.test.ts
 */

import assert from 'node:assert/strict';
import { test } from 'node:test';

import { Anomaly } from '../../src/alerts/Anomaly.js';
import { AnomalyDetector } from '../../src/alerts/AnomalyDetector.js';
import type { GeoSegmentMetrics } from '../../src/dags/state/GeoSegmentMetrics.js';

// ── Fixtures ──────────────────────────────────────────────────────────────────

/** Build a minimal MetricsType with uniform quality signals and a given
 *  contamination override. Used to construct a clean-population cohort with
 *  one injected outlier. */
function makeMetrics(
  contamination: number,
  trafficQuality: number,
  tier: GeoSegmentMetrics.MetricsType['tier'] = 'scale'
): GeoSegmentMetrics.MetricsType {
  return {
    approvedLeadRate: 0.8,
    confidence: 0.9,
    cpl: 10,
    margin: 90,
    revenuePerLead: 50,
    signals: {
      cadence: 0.75,
      contamination,
      delayedValue: 0.15,
      monetization: 0.80,
      platformTruth: 0.90,
      suppression: 0.10,
      validity: 0.85
    },
    tier,
    trafficQuality
  };
}

function makePocket(
  pocketId: string,
  contamination: number,
  trafficQuality: number,
  tier?: GeoSegmentMetrics.MetricsType['tier']
): AnomalyDetector.ScoredPocketType {
  return { pocketId, metrics: makeMetrics(contamination, trafficQuality, tier) };
}

/** A cohort of 8 pockets with stable contamination (~0.10–0.12) and quality
 *  (~0.80–0.82). No pocket should be flagged within this population alone. */
const NORMAL_COHORT: AnomalyDetector.ScoredPocketType[] = [
  makePocket('p1', 0.10, 0.80),
  makePocket('p2', 0.11, 0.81),
  makePocket('p3', 0.10, 0.82),
  makePocket('p4', 0.12, 0.80),
  makePocket('p5', 0.11, 0.81),
  makePocket('p6', 0.10, 0.82),
  makePocket('p7', 0.12, 0.80),
  makePocket('p8', 0.11, 0.81)
];

// ── AnomalyDetector tests ─────────────────────────────────────────────────────

test('AnomalyDetector: returns empty array when population is below minPopulationSize', () => {
  const tiny = [makePocket('a', 0.99, 0.10, 'poison'), makePocket('b', 0.10, 0.80)];
  const result = AnomalyDetector.detect(tiny, { minPopulationSize: 3 });
  assert.equal(result.length, 0);
});

test('AnomalyDetector: detects a contamination spike (signal-outlier)', () => {
  // Add one outlier pocket with contamination 0.95 to a clean cohort of 0.10–0.12.
  // z ≈ (0.95 − 0.107) / σ ≫ 2.5 → should be flagged.
  const outlier = makePocket('poison-bucket', 0.95, 0.10, 'poison');
  const pockets = [...NORMAL_COHORT, outlier];

  const anomalies = AnomalyDetector.detect(pockets);

  const contaminationAnomaly = anomalies.find(
    a => a.pocketId === 'poison-bucket' && a.metric === 'contamination'
  );

  assert.ok(contaminationAnomaly !== undefined, 'should flag the contamination spike');
  assert.equal(contaminationAnomaly.category, 'signal-outlier');
  assert.ok(contaminationAnomaly.zScore > 2.5, `z-score should exceed threshold: ${contaminationAnomaly.zScore}`);
  assert.ok(contaminationAnomaly.observedValue > 0.9);
});

test('AnomalyDetector: detects a composite quality outlier (composite-outlier)', () => {
  // Add one pocket with trafficQuality 0.05 — far below the cohort mean of ~0.81.
  const outlier = makePocket('low-quality-bucket', 0.12, 0.05, 'poison');
  const pockets = [...NORMAL_COHORT, outlier];

  const anomalies = AnomalyDetector.detect(pockets);

  const compositeAnomaly = anomalies.find(
    a => a.pocketId === 'low-quality-bucket' && a.metric === 'trafficQuality'
  );

  assert.ok(compositeAnomaly !== undefined, 'should flag the composite quality outlier');
  assert.equal(compositeAnomaly.category, 'composite-outlier');
  assert.ok(compositeAnomaly.zScore < -2.5, `z-score should be strongly negative: ${compositeAnomaly.zScore}`);
});

test('AnomalyDetector: does NOT flag pockets from a homogeneous normal population', () => {
  const anomalies = AnomalyDetector.detect(NORMAL_COHORT);
  assert.equal(anomalies.length, 0, `Expected 0 anomalies, got ${anomalies.length}`);
});

test('AnomalyDetector: assigns severity critical when |z| >= 3.5', () => {
  // Use 20 uniform pockets at contamination=0.10 so the outlier (0.99) barely
  // moves the population mean, producing |z| ≈ 4.36 which exceeds the
  // 'critical' threshold of 3.5.
  const baseline: AnomalyDetector.ScoredPocketType[] = Array.from(
    { length: 20 },
    (_, i) => makePocket(`base-${i}`, 0.10, 0.80)
  );
  const extremeOutlier = makePocket('extreme', 0.99, 0.05, 'poison');
  const pockets = [...baseline, extremeOutlier];

  const anomalies = AnomalyDetector.detect(pockets);
  const critical = anomalies.find(
    a => a.pocketId === 'extreme' && a.metric === 'contamination'
  );

  assert.ok(critical !== undefined, 'should detect extreme outlier');
  assert.equal(critical.severity, 'critical', `expected critical, got ${critical?.severity} (z=${critical?.zScore})`);
});

test('AnomalyDetector: respects custom zScoreThreshold', () => {
  // Use a very high threshold — the contamination spike that would normally
  // be flagged at 2.5 is not flagged at threshold 20.
  const outlier = makePocket('poison-bucket', 0.95, 0.10, 'poison');
  const pockets = [...NORMAL_COHORT, outlier];

  const anomalies = AnomalyDetector.detect(pockets, { zScoreThreshold: 20 });
  assert.equal(anomalies.length, 0, 'Nothing should be flagged with an impossibly high threshold');
});

test('AnomalyDetector: handles null signals gracefully (excludes from population)', () => {
  // Pockets with null contamination should be excluded from that signal's
  // population stats without throwing.
  const nullSignalPocket: AnomalyDetector.ScoredPocketType = {
    pocketId: 'null-signals',
    metrics: {
      approvedLeadRate: 0.8,
      confidence: 0.9,
      cpl: 10,
      margin: 90,
      revenuePerLead: 50,
      signals: null,
      tier: 'uncertain',
      trafficQuality: null
    }
  };

  const pockets = [...NORMAL_COHORT, nullSignalPocket];

  // Should not throw and should produce the same result as NORMAL_COHORT alone.
  const anomalies = AnomalyDetector.detect(pockets);
  assert.equal(anomalies.length, 0);
});

test('AnomalyDetector: reason string includes metric name, observed value, and direction', () => {
  const outlier = makePocket('poison-bucket', 0.95, 0.10, 'poison');
  const pockets = [...NORMAL_COHORT, outlier];

  const anomalies = AnomalyDetector.detect(pockets);
  const a = anomalies.find(x => x.pocketId === 'poison-bucket' && x.metric === 'contamination');

  assert.ok(a !== undefined);
  assert.ok(a.reason.includes('contamination'), 'reason should name the metric');
  assert.ok(a.reason.includes('above'), 'reason should state direction');
});

// ── Anomaly schema validation tests ──────────────────────────────────────────

test('Anomaly.validate: accepts a well-formed anomaly', () => {
  const valid: Anomaly.Type = {
    category: 'signal-outlier',
    metric: 'contamination',
    observedValue: 0.92,
    pocketId: 'pocket-abc',
    populationMean: 0.11,
    populationStdDev: 0.02,
    reason: 'contamination value 0.9200 is 40.50σ above cohort mean 0.1100 (σ=0.0200)',
    severity: 'critical',
    zScore: 40.5
  };

  assert.equal(Anomaly.validate(valid), true);
});

test('Anomaly.validate: rejects a record missing required fields', () => {
  const invalid = { pocketId: 'p', category: 'signal-outlier' };
  assert.equal(Anomaly.validate(invalid), false);
});

test('Anomaly.validate: rejects an invalid category value', () => {
  const invalid = {
    category: 'kind',   // forbidden discriminator name as value
    metric: 'contamination',
    observedValue: 0.9,
    pocketId: 'p',
    populationMean: 0.1,
    populationStdDev: 0.02,
    reason: 'reason',
    severity: 'high',
    zScore: 3.1
  };
  assert.equal(Anomaly.validate(invalid), false);
});

// ── postAnomalies fold-mapping path ───────────────────────────────────────────
//
// The worker's postAnomalies builds ScoredPocketType[] from a fold accumulator
// (Record<dimensionKey, GeoSegmentMetrics.Type>) by pairing each entry's key
// with its bucket.metrics slice. These tests mirror that exact mapping and
// assert that an injected outlier bucket surfaces as an anomaly.

function makeBucket(
  contamination: number,
  trafficQuality: number
): GeoSegmentMetrics.Type {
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
      totalCount: 100,
      unsubscribeCount: 0,
      validContactCount: 0
    },
    cplSeries: [],
    dimensionKey: {
      country: 'US',
      daypart: 12,
      device: null,
      geohash: 'dr5r',
      offerId: null,
      page: null,
      platform: 'meta',
      region: null
    },
    metrics: makeMetrics(contamination, trafficQuality),
    sampleIris: [],
    updatedAt: 0
  };
}

/** Mirror of worker.postAnomalies: fold accumulator → ScoredPocketType[]. */
function mapFoldToPockets(
  fold: GeoSegmentMetrics.FoldAccumulatorType
): AnomalyDetector.ScoredPocketType[] {
  const pockets: AnomalyDetector.ScoredPocketType[] = [];
  for (const [pocketId, bucket] of Object.entries(fold)) {
    pockets.push({ 'metrics': bucket.metrics, 'pocketId': pocketId });
  }
  return pockets;
}

test('postAnomalies mapping: injected outlier bucket in a fold surfaces an anomaly', () => {
  const fold: GeoSegmentMetrics.FoldAccumulatorType = {
    'pk1': makeBucket(0.10, 0.80),
    'pk2': makeBucket(0.11, 0.81),
    'pk3': makeBucket(0.10, 0.82),
    'pk4': makeBucket(0.12, 0.80),
    'pk5': makeBucket(0.11, 0.81),
    'pk6': makeBucket(0.10, 0.82),
    'pk7': makeBucket(0.12, 0.80),
    'pk8': makeBucket(0.11, 0.81),
    'pk-outlier': makeBucket(0.95, 0.10)
  };
  const anomalies = AnomalyDetector.detect(mapFoldToPockets(fold));
  assert.ok(anomalies.length > 0, 'expected at least one anomaly');
  const flagged = anomalies.filter((a) => { return a.pocketId === 'pk-outlier'; });
  assert.ok(flagged.length > 0, 'injected outlier pocket should be flagged');
});

test('postAnomalies mapping: homogeneous fold yields no anomalies', () => {
  const fold: GeoSegmentMetrics.FoldAccumulatorType = {};
  for (let i = 0; i < 8; i += 1) {
    fold[`pk${String(i)}`] = makeBucket(0.10 + (i % 3) * 0.01, 0.80 + (i % 3) * 0.01);
  }
  const anomalies = AnomalyDetector.detect(mapFoldToPockets(fold));
  assert.equal(anomalies.length, 0);
});
