/**
 * drilldown-metrics.test.ts — pure metric-derivation (DrilldownMetrics)
 * logic behind F-X-40's execution panel and F-S-10's non-determinism fix.
 *
 * Covers: a zero-record pocket never produces NaN/Infinity/a bogus non-zero
 * margin (the F-S-10 divide-by-zero symptom); repeated calls with identical
 * input are byte-for-byte deterministic (the F-S-10 non-determinism
 * symptom, isolated to the pure-function layer); F-U-11's retained-vs-total
 * honesty check and banner copy (the panel-facing half of the retention-cap
 * fix — see drilldown-cap-eviction-e2e.test.ts for the worker/graph-level
 * half that produces the retained count itself).
 *
 * Run: npx tsx --test tests/unit/drilldown-metrics.test.ts
 */

import assert from 'node:assert/strict';
import { test } from 'node:test';

import { DrilldownMetrics } from '../../src/app/panels/DrilldownMetrics.js';
import type { Protocol } from '../../src/app/worker/protocol.js';

function counters(overrides: Partial<Protocol.DrilldownCountersType>): Protocol.DrilldownCountersType {
  return {
    'approvedCount': 0,
    'clickCount': 0,
    'leadCount': 0,
    'postbackCount': 0,
    'rejectedCount': 0,
    'revenue': 0,
    'spend': 0,
    'totalCount': 0,
    ...overrides
  };
}

const ZERO_RECORD_POCKET = counters({});

test('DrilldownMetrics.cpl: zero leads returns null, never NaN/Infinity', () => {
  const result = DrilldownMetrics.cpl(ZERO_RECORD_POCKET);
  assert.equal(result, null);
});

test('DrilldownMetrics.approvedRate: zero leads returns null, never NaN/Infinity', () => {
  const result = DrilldownMetrics.approvedRate(ZERO_RECORD_POCKET);
  assert.equal(result, null);
});

test('DrilldownMetrics.margin: zero revenue returns null (not a bogus 100%), matching F-S-10\'s fix', () => {
  const result = DrilldownMetrics.margin(ZERO_RECORD_POCKET);
  assert.equal(result, null);
});

test('DrilldownMetrics.margin: zero revenue with non-zero spend still returns null, not a negative/Infinity artifact', () => {
  const result = DrilldownMetrics.margin(counters({ 'spend': 500 }));
  assert.equal(result, null);
});

test('DrilldownMetrics.margin: a genuinely bad-performing pocket (revenue < spend) still computes a real negative margin, not null', () => {
  const result = DrilldownMetrics.margin(counters({ 'revenue': 100, 'spend': 500 }));
  assert.ok(result !== null);
  assert.ok(Number.isFinite(result));
  assert.ok(result < 0);
});

test('DrilldownMetrics.cpl/approvedRate/margin: repeated calls on identical input are deterministic (F-S-10 idempotency)', () => {
  const input = counters({ 'approvedCount': 42, 'leadCount': 100, 'revenue': 4000, 'spend': 1500 });
  const runs = Array.from({ 'length': 5 }, () => {return {
    'approvedRate': DrilldownMetrics.approvedRate(input),
    'cpl': DrilldownMetrics.cpl(input),
    'margin': DrilldownMetrics.margin(input)
  };});
  for (const run of runs.slice(1)) {
    assert.deepEqual(run, runs[0], 'repeated navigation to the same data must produce identical metrics every time');
  }
});

// ── F-U-11: over-cap honesty (retained vs total) ─────────────────────────────

test('DrilldownMetrics.isPartiallyRetained: false when nothing was evicted (retained === total)', () => {
  assert.equal(DrilldownMetrics.isPartiallyRetained(30, 30), false);
});

test('DrilldownMetrics.isPartiallyRetained: false when total is 0 (a genuinely empty pocket, not eviction)', () => {
  assert.equal(DrilldownMetrics.isPartiallyRetained(0, 0), false);
});

test('DrilldownMetrics.isPartiallyRetained: true when some but not all records were evicted', () => {
  assert.equal(DrilldownMetrics.isPartiallyRetained(12, 30), true);
});

test('DrilldownMetrics.isPartiallyRetained: true when every record in the pocket was evicted (zero retained, total > 0)', () => {
  assert.equal(DrilldownMetrics.isPartiallyRetained(0, 30), true);
});

test('DrilldownMetrics.isPartiallyRetained: false before any drilldown result has landed (retained is null)', () => {
  assert.equal(DrilldownMetrics.isPartiallyRetained(null, 30), false);
});

test('DrilldownMetrics.retentionCapBannerText: states the exact retained/total counts and the Tuning path', () => {
  const text = DrilldownMetrics.retentionCapBannerText(12, 30);
  assert.match(text, /Showing 12 of 30 records/);
  assert.match(text, /retention cap/);
  assert.match(text, /Tuning → Performance/);
});

test('DrilldownMetrics.retentionCapBannerText: zero-retained case still names the true total, not zero-of-zero', () => {
  const text = DrilldownMetrics.retentionCapBannerText(0, 30);
  assert.match(text, /Showing 0 of 30 records/);
});

test('DrilldownMetrics.retentionCapBannerText: large counts are thousands-separated for readability', () => {
  const text = DrilldownMetrics.retentionCapBannerText(10000, 16012);
  assert.match(text, /Showing 10,000 of 16,012 records/);
});
