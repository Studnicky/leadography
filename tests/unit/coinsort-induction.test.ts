/**
 * coinsort-induction.test.ts — behavioral tests for the three W1-C modules:
 * ShapeObservationAccumulator, SchemaInducer, PropertyFingerprint.
 *
 * Run: npx tsx --test tests/unit/coinsort-induction.test.ts
 */

import assert from 'node:assert/strict';
import { test } from 'node:test';

import { PropertyFingerprint } from '../../src/coinsort/induction/PropertyFingerprint.js';
import { SchemaInducer } from '../../src/coinsort/induction/SchemaInducer.js';
import { ShapeObservationAccumulator } from '../../src/coinsort/induction/ShapeObservationAccumulator.js';

// ── Fixtures ──────────────────────────────────────────────────────────────────

const TOTAL_ROWS = 20;

function makeRows(): { row: Record<string, string> }[] {
  const rows = [];
  for (let i = 0; i < TOTAL_ROWS; i += 1) {
    rows.push({
      'row': {
        'amount': String(100 + i),
        'campaign': 'summer-sale',
        'id': String(i + 1),
        'status': 'approved'
      }
    });
  }
  return rows;
}

// ── ShapeObservationAccumulator ───────────────────────────────────────────────

test('create() returns an accumulator without throwing', () => {
  const acc = ShapeObservationAccumulator.create();
  assert.ok(acc !== null);
});

test('summary() on empty accumulator returns empty map', () => {
  const acc = ShapeObservationAccumulator.create();
  const summary = acc.summary();
  assert.equal(summary.size, 0);
});

test('observe does not throw on empty row', () => {
  const acc = ShapeObservationAccumulator.create();
  acc.observe({ 'row': {} });
  const summary = acc.summary();
  assert.equal(summary.size, 0);
});

test('observe accumulates present counts correctly over 20 rows', () => {
  const acc = ShapeObservationAccumulator.create();
  const rows = makeRows();
  rows.forEach((opts) => { acc.observe(opts); });
  const summary = acc.summary();

  const id = summary.get('id');
  assert.ok(id !== undefined, 'id field exists in summary');
  assert.equal(id.present, TOTAL_ROWS);
  assert.equal(id.nonEmpty, TOTAL_ROWS);
});

test('observe infers number type for numeric fields', () => {
  const acc = ShapeObservationAccumulator.create();
  const rows = makeRows();
  rows.forEach((opts) => { acc.observe(opts); });
  const summary = acc.summary();

  const amount = summary.get('amount');
  assert.ok(amount !== undefined, 'amount field exists in summary');
  assert.deepEqual(amount.types, ['number']);
});

test('observe infers string type for text fields', () => {
  const acc = ShapeObservationAccumulator.create();
  const rows = makeRows();
  rows.forEach((opts) => { acc.observe(opts); });
  const summary = acc.summary();

  const campaign = summary.get('campaign');
  assert.ok(campaign !== undefined, 'campaign field exists in summary');
  assert.deepEqual(campaign.types, ['string']);
});

test('observe infers boolean type for boolean-valued fields', () => {
  const acc = ShapeObservationAccumulator.create();
  acc.observe({ 'row': { 'active': 'true' } });
  acc.observe({ 'row': { 'active': 'false' } });
  const summary = acc.summary();

  const active = summary.get('active');
  assert.ok(active !== undefined, 'active field exists');
  assert.deepEqual(active.types, ['boolean']);
});

test('observe infers date type for ISO date fields', () => {
  const acc = ShapeObservationAccumulator.create();
  acc.observe({ 'row': { 'created_at': '2024-01-15' } });
  acc.observe({ 'row': { 'created_at': '2024-02-20T08:30:00Z' } });
  const summary = acc.summary();

  const created = summary.get('created_at');
  assert.ok(created !== undefined, 'created_at field exists');
  assert.deepEqual(created.types, ['date']);
});

test('summary() returns a stable snapshot independent of further observations', () => {
  const acc = ShapeObservationAccumulator.create();
  acc.observe({ 'row': { 'x': '1' } });
  const snap1 = acc.summary();
  acc.observe({ 'row': { 'x': '2' } });
  const snap2 = acc.summary();

  const x1 = snap1.get('x');
  const x2 = snap2.get('x');
  assert.ok(x1 !== undefined);
  assert.ok(x2 !== undefined);
  assert.equal(x1.present, 1);
  assert.equal(x2.present, 2);
});

// ── SchemaInducer ─────────────────────────────────────────────────────────────

test('induce on empty summary returns schema with empty required', () => {
  const acc = ShapeObservationAccumulator.create();
  const schema = SchemaInducer.induce({ 'summary': acc.summary(), 'totalRows': 0 });
  assert.deepEqual(schema.required, []);
});

test('induce marks all fields as required when all rows contain them', () => {
  const acc = ShapeObservationAccumulator.create();
  const rows = makeRows();
  rows.forEach((opts) => { acc.observe(opts); });
  const schema = SchemaInducer.induce({ 'summary': acc.summary(), 'totalRows': TOTAL_ROWS });

  const required = schema.required ?? [];
  assert.ok(required.includes('id'), 'id is required');
  assert.ok(required.includes('amount'), 'amount is required');
  assert.ok(required.includes('campaign'), 'campaign is required');
});

test('induce assigns number type to numeric fields', () => {
  const acc = ShapeObservationAccumulator.create();
  const rows = makeRows();
  rows.forEach((opts) => { acc.observe(opts); });
  const schema = SchemaInducer.induce({ 'summary': acc.summary(), 'totalRows': TOTAL_ROWS });

  const properties = schema.properties ?? {};
  const amountProp = properties['amount'];
  assert.ok(amountProp !== undefined, 'amount property exists');
  assert.equal(amountProp['type'], 'number');
});

test('induce omits sparse fields from required when below threshold', () => {
  const acc = ShapeObservationAccumulator.create();
  // 'rare' appears in only 2 of 20 rows (10% < 50% default threshold)
  for (let i = 0; i < TOTAL_ROWS; i += 1) {
    const row: Record<string, string> = { 'id': String(i) };
    if (i < 2) {
      row['rare'] = 'value';
    }
    acc.observe({ 'row': row });
  }
  const schema = SchemaInducer.induce({ 'summary': acc.summary(), 'totalRows': TOTAL_ROWS });
  const required = schema.required ?? [];
  assert.ok(!required.includes('rare'), 'rare should not be in required');
  assert.ok(required.includes('id'), 'id should be required');
});

test('induce respects explicit threshold', () => {
  const acc = ShapeObservationAccumulator.create();
  // 'partial' appears in 15 of 20 rows (75%) — above 0.7 threshold but below 0.9
  for (let i = 0; i < TOTAL_ROWS; i += 1) {
    const row: Record<string, string> = { 'id': String(i) };
    if (i < 15) {
      row['partial'] = 'x';
    }
    acc.observe({ 'row': row });
  }
  const above = SchemaInducer.induce({ 'summary': acc.summary(), 'threshold': 0.7, 'totalRows': TOTAL_ROWS });
  const below = SchemaInducer.induce({ 'summary': acc.summary(), 'threshold': 0.9, 'totalRows': TOTAL_ROWS });

  const requiredAbove = above.required ?? [];
  const requiredBelow = below.required ?? [];
  assert.ok(requiredAbove.includes('partial'), 'partial required at 0.7 threshold');
  assert.ok(!requiredBelow.includes('partial'), 'partial not required at 0.9 threshold');
});

// ── PropertyFingerprint ───────────────────────────────────────────────────────

test('score returns 0 for disjoint sets', () => {
  const result = PropertyFingerprint.score({ 'keysA': ['a', 'b'], 'keysB': ['c', 'd'] });
  assert.equal(result, 0);
});

test('score returns 1 for identical sets', () => {
  const result = PropertyFingerprint.score({ 'keysA': ['a', 'b', 'c'], 'keysB': ['a', 'b', 'c'] });
  assert.equal(result, 1);
});

test('score returns 0 for two empty sets', () => {
  const result = PropertyFingerprint.score({ 'keysA': [], 'keysB': [] });
  assert.equal(result, 0);
});

test('score computes correct Jaccard for partial overlap', () => {
  // intersection = {b, c} = 2; union = {a, b, c, d} = 4; Jaccard = 0.5
  const result = PropertyFingerprint.score({ 'keysA': ['a', 'b', 'c'], 'keysB': ['b', 'c', 'd'] });
  assert.equal(result, 0.5);
});

test('rank returns entries sorted highest score first', () => {
  const observed = ['campaign_id', 'click_id', 'conversion_value', 'offer_id', 'source'];
  const candidates = new Map([
    ['everflow', ['campaign_id', 'click_id', 'conversion_value', 'offer_id', 'source', 'transaction_id']],
    ['meta', ['ad_id', 'campaign_name', 'form_id', 'full_name', 'lead_id']],
    ['tune', ['advertiser_id', 'conversion_id', 'offer_name', 'payout', 'publisher_id']]
  ]);

  const ranked = PropertyFingerprint.rank({ 'candidates': candidates, 'keys': observed });

  assert.equal(ranked.length, 3);
  const first = ranked[0];
  assert.ok(first !== undefined, 'at least one result');
  assert.equal(first.id, 'everflow', 'everflow should rank highest');
  assert.ok(first.score > 0, 'top score is positive');

  // scores are non-increasing
  for (let i = 0; i < ranked.length - 1; i += 1) {
    const current = ranked[i];
    const next = ranked[i + 1];
    assert.ok(current !== undefined && next !== undefined);
    assert.ok(current.score >= next.score, 'scores are sorted descending');
  }
});

test('rank with empty candidates returns empty array', () => {
  const result = PropertyFingerprint.rank({
    'candidates': new Map(),
    'keys': ['a', 'b']
  });
  assert.equal(result.length, 0);
});
