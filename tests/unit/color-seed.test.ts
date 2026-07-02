/**
 * color-seed.test.ts — pure-logic tests for the multi-seed theme picker's
 * domain object: default seed set, hex validation, add/remove/replace bounds
 * (4-8 seeds), and persisted-preference migration (`topUp`).
 *
 * Run: npx tsx --test tests/unit/color-seed.test.ts
 */

import assert from 'node:assert/strict';
import { test } from 'node:test';

import { ColorSeed } from '../../src/app/theme/ColorSeed.js';

// ── DEFAULT_SEEDS ────────────────────────────────────────────────────────────

test('DEFAULT_SEEDS has exactly 5 entries, each a well-formed hex color', () => {
  assert.equal(ColorSeed.DEFAULT_SEEDS.length, 5);
  for (const seed of ColorSeed.DEFAULT_SEEDS) {
    assert.ok(ColorSeed.isValidHex(seed), `${seed} should be a valid hex color`);
  }
});

test('DEFAULT_SEEDS entries are unique', () => {
  assert.equal(new Set(ColorSeed.DEFAULT_SEEDS).size, ColorSeed.DEFAULT_SEEDS.length);
});

test('DEFAULT_SEEDS first entry is the leadography startup default', () => {
  assert.equal(ColorSeed.DEFAULT_SEEDS[0], '#7FE7D8');
});

// ── isValidHex ───────────────────────────────────────────────────────────────

test('isValidHex accepts a well-formed 6-digit hex color, any case', () => {
  assert.equal(ColorSeed.isValidHex('#7FE7D8'), true);
  assert.equal(ColorSeed.isValidHex('#7fe7d8'), true);
  assert.equal(ColorSeed.isValidHex('#000000'), true);
  assert.equal(ColorSeed.isValidHex('#ffffff'), true);
});

test('isValidHex rejects malformed values', () => {
  assert.equal(ColorSeed.isValidHex('7FE7D8'), false, 'missing #');
  assert.equal(ColorSeed.isValidHex('#7FE7D'), false, '5 digits');
  assert.equal(ColorSeed.isValidHex('#7FE7D88'), false, '7 digits');
  assert.equal(ColorSeed.isValidHex('#GGGGGG'), false, 'non-hex digits');
  assert.equal(ColorSeed.isValidHex(''), false, 'empty string');
  assert.equal(ColorSeed.isValidHex('teal'), false, 'CSS named color, not hex');
});

// ── canAdd / canRemove ───────────────────────────────────────────────────────

test('canAdd is true below MAX_SEEDS and false at MAX_SEEDS', () => {
  const seven = Array.from({ 'length': 7 }, (_, i) => `#00000${i}`);
  const eight = Array.from({ 'length': 8 }, (_, i) => `#00000${i}`);
  assert.equal(ColorSeed.canAdd(seven), true);
  assert.equal(ColorSeed.canAdd(eight), false);
});

test('canRemove is true above MIN_SEEDS and false at MIN_SEEDS', () => {
  const five = Array.from({ 'length': 5 }, (_, i) => `#00000${i}`);
  const four = Array.from({ 'length': 4 }, (_, i) => `#00000${i}`);
  assert.equal(ColorSeed.canRemove(five), true);
  assert.equal(ColorSeed.canRemove(four), false);
});

// ── added ────────────────────────────────────────────────────────────────────

test('added appends the first DEFAULT_SEEDS entry not already present', () => {
  const seeds = [ColorSeed.DEFAULT_SEEDS[0]];
  const next = ColorSeed.added(seeds);
  assert.equal(next.length, 2);
  assert.equal(next[1], ColorSeed.DEFAULT_SEEDS[1]);
});

test('added falls back to DEFAULT_SEEDS[0] when every default is already present', () => {
  const next = ColorSeed.added(ColorSeed.DEFAULT_SEEDS);
  assert.equal(next.length, ColorSeed.DEFAULT_SEEDS.length + 1);
  assert.equal(next[next.length - 1], ColorSeed.DEFAULT_SEEDS[0]);
});

// ── removed ──────────────────────────────────────────────────────────────────

test('removed drops exactly the entry at the given index', () => {
  const seeds = ['#111111', '#222222', '#333333', '#444444'];
  const next = ColorSeed.removed(seeds, 1);
  assert.deepEqual(next, ['#111111', '#333333', '#444444']);
});

// ── replaced ─────────────────────────────────────────────────────────────────

test('replaced swaps the entry at the given index, leaving the rest untouched', () => {
  const seeds = ['#111111', '#222222', '#333333', '#444444'];
  const next = ColorSeed.replaced(seeds, 2, '#abcdef');
  assert.deepEqual(next, ['#111111', '#222222', '#abcdef', '#444444']);
});

// ── topUp ────────────────────────────────────────────────────────────────────

test('topUp leaves a seeds array already at the minimum untouched', () => {
  const seeds = ['#111111', '#222222', '#333333', '#444444'];
  assert.deepEqual(ColorSeed.topUp(seeds), seeds);
});

test('topUp leaves a seeds array above the minimum untouched', () => {
  const seeds = ['#111111', '#222222', '#333333', '#444444', '#555555'];
  assert.deepEqual(ColorSeed.topUp(seeds), seeds);
});

test('topUp fills a single legacy seed up to the minimum, keeping it first', () => {
  const result = ColorSeed.topUp(['#123456']);
  assert.equal(result.length, ColorSeed.MIN_SEEDS);
  assert.equal(result[0], '#123456');
});

test('topUp never duplicates a stored seed that also happens to be a default', () => {
  const result = ColorSeed.topUp([ColorSeed.DEFAULT_SEEDS[0], ColorSeed.DEFAULT_SEEDS[1]]);
  assert.equal(result.length, ColorSeed.MIN_SEEDS);
  assert.equal(new Set(result).size, ColorSeed.MIN_SEEDS, 'topped-up seeds should stay unique');
});

test('topUp handles an empty seeds array by filling entirely from defaults', () => {
  const result = ColorSeed.topUp([]);
  assert.equal(result.length, ColorSeed.MIN_SEEDS);
  for (const seed of result) {
    assert.ok(ColorSeed.isValidHex(seed));
  }
});
