/**
 * data-sort.test.ts — the pure `DataSort.by` utility (F-U-... shared
 * filter/group/sort core).
 *
 * Run: npx tsx --test tests/unit/data-sort.test.ts
 */

import assert from 'node:assert/strict';
import { test } from 'node:test';

import { DataSort } from '../../src/app/lib/DataSort.js';

type RowType = { 'id': string; 'value': number };

const ROWS: RowType[] = [
  { 'id': 'b', 'value': 2 },
  { 'id': 'a', 'value': 3 },
  { 'id': 'c', 'value': 1 }
];

test('sorts ascending by a numeric key', () => {
  const result = DataSort.by(ROWS, (r) => { return r.value; }, 'asc');
  assert.deepEqual(result.map((r) => { return r.id; }), ['c', 'b', 'a']);
});

test('sorts descending by a numeric key', () => {
  const result = DataSort.by(ROWS, (r) => { return r.value; }, 'desc');
  assert.deepEqual(result.map((r) => { return r.id; }), ['a', 'b', 'c']);
});

test('sorts by a string key', () => {
  const result = DataSort.by(ROWS, (r) => { return r.id; }, 'asc');
  assert.deepEqual(result.map((r) => { return r.id; }), ['a', 'b', 'c']);
});

test('does not mutate the input array', () => {
  const original = [...ROWS];
  DataSort.by(ROWS, (r) => { return r.value; }, 'asc');
  assert.deepEqual(ROWS, original);
});

test('nextSort starts a fresh column ascending when nothing is sorted', () => {
  const result = DataSort.nextSort(null, 'value');
  assert.deepEqual(result, { 'direction': 'asc', 'key': 'value' });
});

test('nextSort starts a newly-clicked column ascending, replacing the prior key', () => {
  const result = DataSort.nextSort({ 'direction': 'desc', 'key': 'id' }, 'value');
  assert.deepEqual(result, { 'direction': 'asc', 'key': 'value' });
});

test('nextSort flips direction when the same column is clicked again', () => {
  const toDesc = DataSort.nextSort({ 'direction': 'asc', 'key': 'value' }, 'value');
  assert.deepEqual(toDesc, { 'direction': 'desc', 'key': 'value' });
  const toAsc = DataSort.nextSort({ 'direction': 'desc', 'key': 'value' }, 'value');
  assert.deepEqual(toAsc, { 'direction': 'asc', 'key': 'value' });
});
