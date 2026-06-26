/**
 * scoring-metrics.test.ts — behavioral tests for the public scoring API.
 *
 * Covers: Metrics (all eight functions), TrafficQuality.composite, and
 * SourceEvaluator.evaluate. Tests happy paths, divide-by-zero → null,
 * null-dimension handling in composite, and clean vs. poisoned ranking.
 *
 * Run: npx tsx --test tests/unit/scoring-metrics.test.ts
 */

import assert from 'node:assert/strict';
import { test } from 'node:test';

import { Metrics } from '../../src/scoring/Metrics.js';
import { SourceEvaluator } from '../../src/scoring/SourceEvaluator.js';
import { TrafficQuality } from '../../src/scoring/TrafficQuality.js';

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
  const clean = TrafficQuality.composite({
    'approvedLeadRate': 0.92,
    'authenticityScore': 0.80,
    'contaminationScore': 0.02,
    'cplDeviation': 0.1,
    'validContactRate': 0.95
  });

  const poisoned = TrafficQuality.composite({
    'approvedLeadRate': 0.08,
    'authenticityScore': 0.15,
    'contaminationScore': 0.75,
    'cplDeviation': 2.5,
    'validContactRate': 0.12
  });

  assert.ok(clean.score > poisoned.score, `clean.score (${String(clean.score)}) must exceed poisoned.score (${String(poisoned.score)})`);
});

test('TrafficQuality.composite tier for a poisoned source is poison', () => {
  const result = TrafficQuality.composite({
    'approvedLeadRate': 0.08,
    'authenticityScore': 0.15,
    'contaminationScore': 0.75,
    'cplDeviation': 2.5,
    'validContactRate': 0.12
  });

  assert.strictEqual(result.tier, 'poison');
});

test('TrafficQuality.composite tier for a clean source is scale', () => {
  const result = TrafficQuality.composite({
    'approvedLeadRate': 0.92,
    'authenticityScore': 0.80,
    'contaminationScore': 0.02,
    'cplDeviation': 0.1,
    'validContactRate': 0.95
  });

  assert.strictEqual(result.tier, 'scale');
});

test('TrafficQuality.composite score is in [0, 1] for all-null dimensions', () => {
  const result = TrafficQuality.composite({
    'approvedLeadRate': null,
    'authenticityScore': null,
    'contaminationScore': null,
    'cplDeviation': null,
    'validContactRate': null
  });

  assert.strictEqual(result.score, 0);
  assert.strictEqual(result.tier, 'poison');
});

test('TrafficQuality.composite renormalizes when some dimensions are null', () => {
  const withNulls = TrafficQuality.composite({
    'approvedLeadRate': 1,
    'authenticityScore': null,
    'contaminationScore': null,
    'cplDeviation': null,
    'validContactRate': 1
  });

  // validityTerm (1×1=1) contributes with weight wValidity=0.45; renormalized score = 1.0.
  assert.strictEqual(withNulls.score, 1);
});

test('TrafficQuality.composite contamination penalty reduces score', () => {
  // Base: validity signals present, zero contamination
  const noContamination = TrafficQuality.composite({
    'approvedLeadRate': 0.80,
    'authenticityScore': null,
    'contaminationScore': 0,
    'cplDeviation': null,
    'validContactRate': 0.90
  });

  // Same validity signals, heavy contamination penalty
  const withContamination = TrafficQuality.composite({
    'approvedLeadRate': 0.80,
    'authenticityScore': null,
    'contaminationScore': 0.80,
    'cplDeviation': null,
    'validContactRate': 0.90
  });

  assert.ok(
    noContamination.score > withContamination.score,
    `no contamination (${String(noContamination.score)}) must exceed high contamination (${String(withContamination.score)})`
  );
});

// ── NEW: TRD formula verification ────────────────────────────────────────────

test('TrafficQuality.composite uses product validity term (validContactRate × approvedLeadRate)', () => {
  // Product: 0.5 × 0.5 = 0.25; additive average would be (0.5 + 0.5) / 2 = 0.5.
  // The result must reflect the product, not the additive average.
  const result = TrafficQuality.composite({
    'approvedLeadRate': 0.5,
    'authenticityScore': null,
    'contaminationScore': null,
    'cplDeviation': null,
    'validContactRate': 0.5
  });
  // Only validityTerm (0.25) contributes; renormalized → score = 0.25.
  assert.strictEqual(result.score, 0.25, 'validity product 0.5×0.5=0.25, not additive 0.5');
  assert.ok(result.score < 0.5, 'product must be below additive average');
});

test('TrafficQuality.composite high cplDeviation lowers monetization score', () => {
  const lowDev = TrafficQuality.composite({
    'approvedLeadRate': null,
    'authenticityScore': null,
    'contaminationScore': null,
    'cplDeviation': 0.1,
    'validContactRate': null
  });
  const highDev = TrafficQuality.composite({
    'approvedLeadRate': null,
    'authenticityScore': null,
    'contaminationScore': null,
    'cplDeviation': 2.0,
    'validContactRate': null
  });
  assert.ok(
    lowDev.score > highDev.score,
    `low cplDeviation (${String(lowDev.score)}) must score higher than high cplDeviation (${String(highDev.score)})`
  );
  assert.strictEqual(highDev.score, 0, 'cplDeviation ≥ 1 drives monetization term to 0');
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
