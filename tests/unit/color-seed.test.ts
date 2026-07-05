/**
 * color-seed.test.ts — pure-logic tests for the hex-grid theme picker's
 * domain object: default seed set, candidate grid layout, hex validation,
 * set-toggle selection with FIFO eviction (1-12 seeds), and
 * persisted-preference migration (`topUp`).
 *
 * Run: npx tsx --test tests/unit/color-seed.test.ts
 */

import assert from 'node:assert/strict';
import { test } from 'node:test';

import { ColorSeed } from '../../src/app/theme/ColorSeed.js';

// ── DEFAULT_SEEDS ────────────────────────────────────────────────────────────

test('DEFAULT_SEEDS has exactly 6 entries, each a well-formed hex color', () => {
  assert.equal(ColorSeed.DEFAULT_SEEDS.length, 6);
  for (const seed of ColorSeed.DEFAULT_SEEDS) {
    assert.ok(ColorSeed.isValidHex(seed), `${seed} should be a valid hex color`);
  }
});

test('DEFAULT_SEEDS entries are unique', () => {
  assert.equal(new Set(ColorSeed.DEFAULT_SEEDS).size, ColorSeed.DEFAULT_SEEDS.length);
});

test('DEFAULT_SEEDS excludes the CANDIDATE_GRID center dot', () => {
  assert.ok(!ColorSeed.DEFAULT_SEEDS.includes('#7FE7D8'));
});

test('every DEFAULT_SEEDS entry exists in CANDIDATE_GRID', () => {
  for (const seed of ColorSeed.DEFAULT_SEEDS) {
    assert.ok(ColorSeed.isCandidate(seed), `${seed} should be a candidate grid dot`);
  }
});

test('DEFAULT_SEEDS equals the CANDIDATE_GRID inner ring (hex-distance 1) exactly', () => {
  const innerRing = ColorSeed.CANDIDATE_GRID.filter((slot) => {
    const s = -slot.q - slot.r;
    const hexDistance = (Math.abs(slot.q) + Math.abs(slot.r) + Math.abs(s)) / 2;
    return hexDistance === 1;
  }).map((slot) => { return slot.hex; });
  assert.equal(innerRing.length, 6);
  assert.deepEqual(new Set(innerRing.map((h) => { return h.toLowerCase(); })), new Set(ColorSeed.DEFAULT_SEEDS.map((h) => { return h.toLowerCase(); })));
});

// ── CANDIDATE_GRID ───────────────────────────────────────────────────────────

test('CANDIDATE_GRID has exactly 19 entries (1 center + 6 inner ring + 12 outer ring)', () => {
  assert.equal(ColorSeed.CANDIDATE_GRID.length, 19);
});

test('CANDIDATE_GRID entries are unique, well-formed hex colors', () => {
  const hexes = ColorSeed.CANDIDATE_GRID.map((slot) => { return slot.hex; });
  assert.equal(new Set(hexes.map((hex) => { return hex.toLowerCase(); })).size, hexes.length);
  for (const hex of hexes) {
    assert.ok(ColorSeed.isValidHex(hex), `${hex} should be a valid hex color`);
  }
});

test('CANDIDATE_GRID has exactly one dot at the center (0, 0), excluded from DEFAULT_SEEDS', () => {
  const center = ColorSeed.CANDIDATE_GRID.filter((slot) => { return slot.q === 0 && slot.r === 0; });
  assert.equal(center.length, 1);
  assert.ok(!ColorSeed.DEFAULT_SEEDS.includes(center[0]?.hex ?? ''));
});

test('CANDIDATE_GRID axial coordinates are unique and every dot is within hex-distance 2 of the center', () => {
  const seen = new Set<string>();
  for (const slot of ColorSeed.CANDIDATE_GRID) {
    const key = `${slot.q},${slot.r}`;
    assert.ok(!seen.has(key), `axial coordinate ${key} should be unique`);
    seen.add(key);
    const s = -slot.q - slot.r;
    const hexDistance = (Math.abs(slot.q) + Math.abs(slot.r) + Math.abs(s)) / 2;
    assert.ok(hexDistance <= 2, `(${slot.q}, ${slot.r}) should be within hex-distance 2`);
  }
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

// ── isCandidate ──────────────────────────────────────────────────────────────

test('isCandidate is true for a grid color, case-insensitively', () => {
  assert.equal(ColorSeed.isCandidate(ColorSeed.CANDIDATE_GRID[0]?.hex ?? ''), true);
  assert.equal(ColorSeed.isCandidate('#7fe7d8'), true, 'lowercase should still match');
});

test('isCandidate is false for a color not in the grid', () => {
  assert.equal(ColorSeed.isCandidate('#123abc'), false);
});

// ── isSelected ───────────────────────────────────────────────────────────────

test('isSelected is true when hex is present in seeds, case-insensitively', () => {
  assert.equal(ColorSeed.isSelected(['#7FE7D8', '#9B6FE0'], '#7fe7d8'), true);
  assert.equal(ColorSeed.isSelected(['#7FE7D8'], '#000000'), false);
});

// ── toggled — selecting ──────────────────────────────────────────────────────

test('toggled appends an unselected color when below MAX_SEEDS', () => {
  const seeds = ['#7FE7D8'];
  const next = ColorSeed.toggled(seeds, '#9B6FE0');
  assert.deepEqual(next, ['#7FE7D8', '#9B6FE0']);
});

test('toggled evicts the oldest (index 0) FIFO-style when selecting a 13th color at MAX_SEEDS', () => {
  const twelve = ColorSeed.CANDIDATE_GRID.slice(0, 12).map((slot) => { return slot.hex; });
  const thirteenth = ColorSeed.CANDIDATE_GRID[12]?.hex ?? '';
  const next = ColorSeed.toggled(twelve, thirteenth);
  assert.equal(next.length, ColorSeed.MAX_SEEDS);
  assert.ok(!next.includes(twelve[0] ?? ''), 'the oldest (first) selection should be evicted');
  assert.deepEqual(next, [...twelve.slice(1), thirteenth]);
});

test('toggled selection is order-agnostic as a set: selecting the same colors in a different order yields the same membership', () => {
  const a = ColorSeed.toggled(ColorSeed.toggled([], '#111111'), '#222222');
  const b = ColorSeed.toggled(ColorSeed.toggled([], '#222222'), '#111111');
  assert.deepEqual(new Set(a), new Set(b));
});

// ── toggled — deselecting ────────────────────────────────────────────────────

test('toggled removes a selected color when more than one is selected', () => {
  const seeds = ['#7FE7D8', '#9B6FE0', '#E0B04A'];
  const next = ColorSeed.toggled(seeds, '#9B6FE0');
  assert.deepEqual(next, ['#7FE7D8', '#E0B04A']);
});

test('toggled is a no-op (returns the same array by reference) when deselecting the last remaining seed', () => {
  const seeds = ['#7FE7D8'];
  const next = ColorSeed.toggled(seeds, '#7FE7D8');
  assert.strictEqual(next, seeds);
});

test('toggled deselect is case-insensitive', () => {
  const seeds = ['#7FE7D8', '#9B6FE0'];
  const next = ColorSeed.toggled(seeds, '#9b6fe0');
  assert.deepEqual(next, ['#7FE7D8']);
});

// ── topUp ────────────────────────────────────────────────────────────────────

test('topUp leaves any non-empty seeds array untouched (minimum is 1)', () => {
  assert.deepEqual(ColorSeed.topUp(['#123456']), ['#123456']);
  assert.deepEqual(ColorSeed.topUp(['#123456', '#654321']), ['#123456', '#654321']);
});

test('topUp fills an empty seeds array with a single default seed', () => {
  const result = ColorSeed.topUp([]);
  assert.deepEqual(result, [ColorSeed.DEFAULT_SEEDS[0]]);
});

// ── custom-seed absorption (picker contract) ─────────────────────────────────

test('a stored seed absent from CANDIDATE_GRID is absorbed as a custom color, not dropped, and remains toggleable', () => {
  const custom = '#123abc';
  assert.equal(ColorSeed.isCandidate(custom), false);
  const seeds = [ColorSeed.DEFAULT_SEEDS[0], custom];
  assert.ok(ColorSeed.isSelected(seeds, custom));
  const next = ColorSeed.toggled(seeds, custom);
  assert.deepEqual(next, [ColorSeed.DEFAULT_SEEDS[0]]);
});
