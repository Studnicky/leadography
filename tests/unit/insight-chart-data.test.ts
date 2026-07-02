/**
 * insight-chart-data.test.ts — F-U-7's mandated Insights chart column:
 * pure column-selection tests for InsightChartData.from(), covering
 * heterogeneous row shapes (strings/numbers/nulls), the top-15 row cap, and
 * the "genuinely nothing chartable" collapse cases.
 *
 * Run: npx tsx --test tests/unit/insight-chart-data.test.ts
 */

import assert from 'node:assert/strict';
import { test } from 'node:test';

import type { Protocol } from '../../src/app/worker/protocol.js';

import { InsightChartData } from '../../src/app/panels/InsightChartData.js';

function row(values: Record<string, null | number | string>): Protocol.InsightRowType {
  return values;
}

test('picks the first non-numeric column as the label key and every numeric column as a series', () => {
  const columns = ['platform', 'leadCount', 'cpl'];
  const rows = [
    row({ 'cpl': 4.5, 'leadCount': 10, 'platform': 'meta' }),
    row({ 'cpl': 3.2, 'leadCount': 20, 'platform': 'google' })
  ];

  const result = InsightChartData.from(columns, rows);

  assert.notEqual(result, null);
  assert.deepEqual(result?.seriesKeys, ['leadCount', 'cpl']);
  assert.deepEqual(result?.data, [
    { 'cpl': 4.5, 'label': 'meta', 'leadCount': 10 },
    { 'cpl': 3.2, 'label': 'google', 'leadCount': 20 }
  ]);
});

test('a column that is ever a string anywhere is never treated as numeric, even if numeric elsewhere', () => {
  const columns = ['id', 'mixed'];
  const rows = [
    row({ 'id': 'a', 'mixed': 5 }),
    row({ 'id': 'b', 'mixed': 'n/a' })
  ];

  const result = InsightChartData.from(columns, rows);

  // 'mixed' is disqualified (it's a string in row b), 'id' is the only
  // remaining column and it's non-numeric too — nothing left to chart.
  assert.equal(result, null);
});

test('null values in an otherwise-numeric column do not disqualify it', () => {
  const columns = ['id', 'score'];
  const rows = [
    row({ 'id': 'a', 'score': 5 }),
    row({ 'id': 'b', 'score': null }),
    row({ 'id': 'c', 'score': 2 })
  ];

  const result = InsightChartData.from(columns, rows);

  assert.notEqual(result, null);
  assert.deepEqual(result?.seriesKeys, ['score']);
  assert.deepEqual(result?.data, [
    { 'label': 'a', 'score': 5 },
    { 'label': 'b', 'score': 0 },
    { 'label': 'c', 'score': 2 }
  ]);
});

test('a column that is all-null is not counted as numeric (never actually saw a number)', () => {
  const columns = ['id', 'allNull'];
  const rows = [
    row({ 'allNull': null, 'id': 'a' }),
    row({ 'allNull': null, 'id': 'b' })
  ];

  const result = InsightChartData.from(columns, rows);

  assert.equal(result, null);
});

test('fewer than 2 rows is never chartable — nothing to compare', () => {
  const columns = ['platform', 'cpl'];
  assert.equal(InsightChartData.from(columns, []), null);
  assert.equal(InsightChartData.from(columns, [row({ 'cpl': 4, 'platform': 'meta' })]), null);
});

test('no numeric column at all is never chartable', () => {
  const columns = ['platform', 'device'];
  const rows = [
    row({ 'device': 'mobile', 'platform': 'meta' }),
    row({ 'device': 'desktop', 'platform': 'google' })
  ];

  assert.equal(InsightChartData.from(columns, rows), null);
});

test('rows beyond the top-15 are dropped, in the given (already-ranked) order, and reported honestly', () => {
  const columns = ['id', 'score'];
  const rows = Array.from({ 'length': 20 }, (_, i) => { return row({ 'id': `p-${String(i)}`, 'score': 20 - i }); });

  const result = InsightChartData.from(columns, rows);

  assert.notEqual(result, null);
  assert.equal(result?.shownCount, 15);
  assert.equal(result?.totalCount, 20);
  assert.equal(result?.data.length, 15);
  assert.equal(result?.data[0]?.['label'], 'p-0');
  assert.equal(result?.data[14]?.['label'], 'p-14');
});

test('exactly 15 rows shows all of them with no "showing top N of M" implied (shownCount === totalCount)', () => {
  const columns = ['id', 'score'];
  const rows = Array.from({ 'length': 15 }, (_, i) => { return row({ 'id': `p-${String(i)}`, 'score': i }); });

  const result = InsightChartData.from(columns, rows);

  assert.equal(result?.shownCount, 15);
  assert.equal(result?.totalCount, 15);
});
