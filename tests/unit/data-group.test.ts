/**
 * data-group.test.ts — the pure `DataGroup.by`/`flatten` utilities (F-U-...
 * shared filter/group/sort core).
 *
 * Run: npx tsx --test tests/unit/data-group.test.ts
 */

import assert from 'node:assert/strict';
import { test } from 'node:test';

import { DataGroup } from '../../src/app/lib/DataGroup.js';

type RowType = { 'id': string; 'source': string };

const ROWS: RowType[] = [
  { 'id': 'a', 'source': 'facebook' },
  { 'id': 'b', 'source': 'google' },
  { 'id': 'c', 'source': 'facebook' }
];

test('groups rows by key, preserving row order within each group', () => {
  const groups = DataGroup.by(ROWS, (r) => { return r.source; });
  assert.deepEqual(groups.get('facebook')?.map((r) => { return r.id; }), ['a', 'c']);
  assert.deepEqual(groups.get('google')?.map((r) => { return r.id; }), ['b']);
});

test('flatten renders groups in first-seen key order as {key, rows} sections', () => {
  const groups = DataGroup.by(ROWS, (r) => { return r.source; });
  const sections = DataGroup.flatten(groups);
  assert.deepEqual(sections.map((s) => { return s.key; }), ['facebook', 'google']);
  assert.deepEqual(sections[0]?.rows.map((r) => { return r.id; }), ['a', 'c']);
});

test('an empty row list groups to an empty map', () => {
  const groups = DataGroup.by([], (r: RowType) => { return r.source; });
  assert.equal(groups.size, 0);
  assert.deepEqual(DataGroup.flatten(groups), []);
});
