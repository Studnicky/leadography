/**
 * scoring-metrics.test.ts — behavioral tests for the public scoring API.
 *
 * Covers: Metrics (all eight functions), TrafficQuality.composite, and
 * SourceEvaluator.evaluate. Tests happy paths, divide-by-zero → null,
 * null-signal handling in composite, and clean vs. poisoned ranking.
 *
 * Run: npx tsx --test tests/unit/scoring-metrics.test.ts
 */

import assert from 'node:assert/strict';
import { test } from 'node:test';

import { ConfigEntity } from '../../src/schemas/config/ConfigEntity.js';
import { Metrics } from '../../src/scoring/Metrics.js';
import { SourceEvaluator } from '../../src/scoring/SourceEvaluator.js';
import { TrafficQuality } from '../../src/scoring/TrafficQuality.js';

// ── Shared signal config ───────────────────────────────────────────────────────

const DEFAULT_SIGNALS = ConfigEntity.CONFIG_DEFAULTS.signals;

/** Null signal values baseline (override individual signals per test). */
const NULL_SIGNALS: TrafficQuality.SignalValuesType = {
  'cadence': null,
  'contamination': null,
  'delayedValue': null,
  'monetization': null,
  'platformTruth': null,
  'suppression': null,
  'validity': null
};

// ── Metrics.cpl ───────────────────────────────────────────────────────────────

test('Metrics.cpl divides spend by leads', () => {
  assert.strictEqual(Metrics.cpl({ 'leads': 5, 'spend': 100 }), 20);
});

test('Metrics.cpl returns null when leads is 0', () => {
  assert.strictEqual(Metrics.cpl({ 'leads': 0, 'spend': 500 }), null);
});

// ── Metrics.rpc ───────────────────────────────────────────────────────────────

test('Metrics.rpc divides revenue by clicks', () => {
  assert.strictEqual(Metrics.rpc({ 'clicks': 4, 'revenue': 20 }), 5);
});

test('Metrics.rpc returns null when clicks is 0', () => {
  assert.strictEqual(Metrics.rpc({ 'clicks': 0, 'revenue': 40 }), null);
});

// ── Metrics.revenuePerLead ────────────────────────────────────────────────────

test('Metrics.revenuePerLead divides revenue by leads', () => {
  assert.strictEqual(Metrics.revenuePerLead({ 'leads': 4, 'revenue': 100 }), 25);
});

test('Metrics.revenuePerLead returns null when leads is 0', () => {
  assert.strictEqual(Metrics.revenuePerLead({ 'leads': 0, 'revenue': 100 }), null);
});

// ── Metrics.approvedLeadRate ──────────────────────────────────────────────────

test('Metrics.approvedLeadRate divides approved by total', () => {
  assert.strictEqual(Metrics.approvedLeadRate({ 'approved': 75, 'total': 100 }), 0.75);
});

test('Metrics.approvedLeadRate returns null when total is 0', () => {
  assert.strictEqual(Metrics.approvedLeadRate({ 'approved': 0, 'total': 0 }), null);
});

// ── Metrics.validContactRate ──────────────────────────────────────────────────

test('Metrics.validContactRate divides valid by total', () => {
  assert.strictEqual(Metrics.validContactRate({ 'total': 200, 'valid': 150 }), 0.75);
});

test('Metrics.validContactRate returns null when total is 0', () => {
  assert.strictEqual(Metrics.validContactRate({ 'total': 0, 'valid': 0 }), null);
});

// ── Metrics.unsubscribeRate ───────────────────────────────────────────────────

test('Metrics.unsubscribeRate divides unsubscribed by total', () => {
  assert.strictEqual(Metrics.unsubscribeRate({ 'total': 400, 'unsubscribed': 100 }), 0.25);
});

test('Metrics.unsubscribeRate returns null when total is 0', () => {
  assert.strictEqual(Metrics.unsubscribeRate({ 'total': 0, 'unsubscribed': 0 }), null);
});

// ── Metrics.margin ────────────────────────────────────────────────────────────

test('Metrics.margin subtracts payout from revenue', () => {
  assert.strictEqual(Metrics.margin({ 'payout': 14.5, 'revenue': 32 }), 17.5);
});

test('Metrics.margin returns a negative value when payout exceeds revenue', () => {
  assert.strictEqual(Metrics.margin({ 'payout': 50, 'revenue': 30 }), -20);
});

test('Metrics.margin returns zero when revenue equals payout', () => {
  assert.strictEqual(Metrics.margin({ 'payout': 25, 'revenue': 25 }), 0);
});

// ── Metrics.contaminationScore ────────────────────────────────────────────────

test('Metrics.contaminationScore sums rejected and duplicate then divides by total', () => {
  assert.strictEqual(
    Metrics.contaminationScore({ 'duplicate': 10, 'rejected': 15, 'total': 100 }),
    0.25
  );
});

test('Metrics.contaminationScore returns null when total is 0', () => {
  assert.strictEqual(
    Metrics.contaminationScore({ 'duplicate': 0, 'rejected': 0, 'total': 0 }),
    null
  );
});

test('Metrics.contaminationScore is 0 when no duplicates or rejects', () => {
  assert.strictEqual(
    Metrics.contaminationScore({ 'duplicate': 0, 'rejected': 0, 'total': 500 }),
    0
  );
});

// ── TrafficQuality.composite ──────────────────────────────────────────────────

test('TrafficQuality.composite scores a clean source higher than a poisoned source', () => {
  // Clean: validity=0.95×0.92=0.874, monetization=0.9, cadence=0.80, contamination=0.02
  const clean = TrafficQuality.composite({
    'signals': {
      ...NULL_SIGNALS,
      'cadence': 0.80,
      'contamination': 0.02,
      'monetization': 0.90,
      'validity': 0.95 * 0.92
    },
    'signalsConfig': DEFAULT_SIGNALS
  });

  // Poisoned: validity=0.12×0.08, monetization=0, cadence=0.15, contamination=0.75
  const poisoned = TrafficQuality.composite({
    'signals': {
      ...NULL_SIGNALS,
      'cadence': 0.15,
      'contamination': 0.75,
      'monetization': 0,
      'validity': 0.12 * 0.08
    },
    'signalsConfig': DEFAULT_SIGNALS
  });

  assert.ok(clean.score > poisoned.score, `clean.score (${String(clean.score)}) must exceed poisoned.score (${String(poisoned.score)})`);
});

test('TrafficQuality.composite tier for a poisoned source is poison', () => {
  const result = TrafficQuality.composite({
    'signals': {
      ...NULL_SIGNALS,
      'cadence': 0.15,
      'contamination': 0.75,
      'monetization': 0,
      'validity': 0.12 * 0.08
    },
    'signalsConfig': DEFAULT_SIGNALS
  });

  assert.strictEqual(result.tier, 'poison');
});

test('TrafficQuality.composite tier for a clean source is scale', () => {
  const result = TrafficQuality.composite({
    'signals': {
      ...NULL_SIGNALS,
      'cadence': 0.80,
      'contamination': 0.02,
      'monetization': 0.90,
      'validity': 0.95 * 0.92
    },
    'signalsConfig': DEFAULT_SIGNALS
  });

  assert.strictEqual(result.tier, 'scale');
});

test('TrafficQuality.composite score is in [0, 1] for all-null signals', () => {
  const result = TrafficQuality.composite({
    'signals': NULL_SIGNALS,
    'signalsConfig': DEFAULT_SIGNALS
  });

  assert.strictEqual(result.score, 0);
  assert.strictEqual(result.tier, 'poison');
});

test('TrafficQuality.composite renormalizes when some signals are null', () => {
  // Only validity signal present: validity = 1×1 = 1 → base = 1.0
  const withNulls = TrafficQuality.composite({
    'signals': {
      ...NULL_SIGNALS,
      'validity': 1.0
    },
    'signalsConfig': DEFAULT_SIGNALS
  });

  assert.strictEqual(withNulls.score, 1);
});

test('TrafficQuality.composite contamination penalty reduces score', () => {
  // Base: validity=0.90×0.80=0.72, zero contamination
  const noContamination = TrafficQuality.composite({
    'signals': {
      ...NULL_SIGNALS,
      'contamination': 0,
      'validity': 0.90 * 0.80
    },
    'signalsConfig': DEFAULT_SIGNALS
  });

  // Same validity signal, heavy contamination penalty
  const withContamination = TrafficQuality.composite({
    'signals': {
      ...NULL_SIGNALS,
      'contamination': 0.80,
      'validity': 0.90 * 0.80
    },
    'signalsConfig': DEFAULT_SIGNALS
  });

  assert.ok(
    noContamination.score > withContamination.score,
    `no contamination (${String(noContamination.score)}) must exceed high contamination (${String(withContamination.score)})`
  );
});

// ── Signal formula verification ───────────────────────────────────────────────

test('TrafficQuality.composite uses product validity (vcr × alr): 0.5×0.5=0.25', () => {
  // With only validity signal, base = validity / 1 = 0.25, not additive 0.5.
  const result = TrafficQuality.composite({
    'signals': {
      ...NULL_SIGNALS,
      'validity': 0.5 * 0.5
    },
    'signalsConfig': DEFAULT_SIGNALS
  });
  assert.strictEqual(result.score, 0.25, 'validity product 0.5×0.5=0.25, not additive 0.5');
  assert.ok(result.score < 0.5, 'product must be below additive average');
});

test('TrafficQuality.composite high monetization signal scores higher than low', () => {
  const lowMonetization = TrafficQuality.composite({
    'signals': { ...NULL_SIGNALS, 'monetization': 0.1 },
    'signalsConfig': DEFAULT_SIGNALS
  });
  const highMonetization = TrafficQuality.composite({
    'signals': { ...NULL_SIGNALS, 'monetization': 0.9 },
    'signalsConfig': DEFAULT_SIGNALS
  });
  assert.ok(
    highMonetization.score > lowMonetization.score,
    `high monetization (${String(highMonetization.score)}) must score higher than low (${String(lowMonetization.score)})`
  );
  assert.ok(Math.abs(lowMonetization.score - 0.1) < 1e-9, `lowMonetization.score ≈ 0.1, got ${String(lowMonetization.score)}`);
  assert.ok(Math.abs(highMonetization.score - 0.9) < 1e-9, `highMonetization.score ≈ 0.9, got ${String(highMonetization.score)}`);
});

// ── SourceEvaluator.evaluate ──────────────────────────────────────────────────

test('SourceEvaluator.evaluate clean source composite exceeds poisoned source', () => {
  const clean = SourceEvaluator.evaluate({
    'approved': 920,
    'authenticityScore': 0.80,
    'cplDeviation': 0.1,
    'duplicates': 10,
    'rejected': 10,
    'spikeContamination': null,
    'total': 1000,
    'unsubscribed': 15,
    'valid': 950
  });

  const poisoned = SourceEvaluator.evaluate({
    'approved': 80,
    'authenticityScore': 0.15,
    'cplDeviation': 2.5,
    'duplicates': 350,
    'rejected': 400,
    'spikeContamination': null,
    'total': 1000,
    'unsubscribed': 200,
    'valid': 120
  });

  assert.ok(
    clean.composite > poisoned.composite,
    `clean (${String(clean.composite)}) must exceed poisoned (${String(poisoned.composite)})`
  );
});

test('SourceEvaluator.evaluate poisoned source tier is poison', () => {
  const result = SourceEvaluator.evaluate({
    'approved': 80,
    'authenticityScore': 0.15,
    'cplDeviation': 2.5,
    'duplicates': 350,
    'rejected': 400,
    'spikeContamination': null,
    'total': 1000,
    'unsubscribed': 200,
    'valid': 120
  });

  assert.strictEqual(result.tier, 'poison');
});

test('SourceEvaluator.evaluate exposes intermediate dimension scores', () => {
  const result = SourceEvaluator.evaluate({
    'approved': 750,
    'authenticityScore': null,
    'cplDeviation': null,
    'duplicates': 0,
    'rejected': 0,
    'spikeContamination': null,
    'total': 1000,
    'unsubscribed': 10,
    'valid': 900
  });

  assert.strictEqual(result.dimensions.approvedLeadRate, 0.75);
  assert.strictEqual(result.dimensions.validContactRate, 0.9);
  assert.strictEqual(result.dimensions.contaminationScore, 0);
  assert.strictEqual(result.dimensions.authenticityScore, null);
  assert.strictEqual(result.dimensions.cplDeviation, null);
});

test('SourceEvaluator.evaluate returns null dimensions when total is 0', () => {
  const result = SourceEvaluator.evaluate({
    'approved': 0,
    'authenticityScore': null,
    'cplDeviation': null,
    'duplicates': 0,
    'rejected': 0,
    'spikeContamination': null,
    'total': 0,
    'unsubscribed': 0,
    'valid': 0
  });

  assert.strictEqual(result.dimensions.approvedLeadRate, null);
  assert.strictEqual(result.dimensions.contaminationScore, null);
  assert.strictEqual(result.dimensions.unsubscribeRate, null);
  assert.strictEqual(result.dimensions.validContactRate, null);
  assert.strictEqual(result.composite, 0);
  assert.strictEqual(result.tier, 'poison');
});
