/**
 * pluralize.test.ts — Pluralize.word/Pluralize.of grammar agreement.
 *
 * Run: npx tsx --test tests/unit/pluralize.test.ts
 */

import assert from 'node:assert/strict';
import { test } from 'node:test';

import { Pluralize } from '../../src/app/lib/Pluralize.js';

test('Pluralize.word: count of 1 returns the singular form', () => {
  assert.equal(Pluralize.word(1, 'lead'), 'lead');
});

test('Pluralize.word: count of 0 or >1 returns the default "+s" plural', () => {
  assert.equal(Pluralize.word(0, 'lead'), 'leads');
  assert.equal(Pluralize.word(2, 'lead'), 'leads');
  assert.equal(Pluralize.word(1000, 'lead'), 'leads');
});

test('Pluralize.word: an explicit irregular plural is used instead of the default "+s"', () => {
  assert.equal(Pluralize.word(1, 'anomaly', 'anomalies'), 'anomaly');
  assert.equal(Pluralize.word(3, 'anomaly', 'anomalies'), 'anomalies');
});

test('Pluralize.of: joins the raw count and the grammatically agreeing word', () => {
  assert.equal(Pluralize.of(1, 'record'), '1 record');
  assert.equal(Pluralize.of(2, 'record'), '2 records');
  assert.equal(Pluralize.of(1, 'anomaly', 'anomalies'), '1 anomaly');
  assert.equal(Pluralize.of(5, 'anomaly', 'anomalies'), '5 anomalies');
});
