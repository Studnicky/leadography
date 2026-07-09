/**
 * pole-wrap.test.ts — pure-function coverage for the 2D map's vertical
 * infinite scroll (PoleWrap): the pinned-at-ceiling detection and the
 * pole-crossing flip (mirrored latitude, opposite meridian).
 *
 * Run: npx tsx --test tests/e2e/pole-wrap.test.ts
 */

import assert from 'node:assert/strict';
import { test } from 'node:test';

import { CoordinateGeometry } from '../../src/interfaces/CoordinateGeometry.js';
import { PoleWrap } from '../../src/app/map/PoleWrap.js';

// ── isPinned ─────────────────────────────────────────────────────────────────

test('isPinned: false well inside the renderable range', () => {
  assert.equal(PoleWrap.isPinned(0), false);
  assert.equal(PoleWrap.isPinned(60), false);
  assert.equal(PoleWrap.isPinned(-60), false);
});

test('isPinned: true at the northern renderable ceiling', () => {
  assert.equal(PoleWrap.isPinned(PoleWrap.LAT_LIMIT), true);
});

test('isPinned: true at the southern renderable floor', () => {
  assert.equal(PoleWrap.isPinned(-PoleWrap.LAT_LIMIT), true);
});

test('isPinned: respects a widened epsilon', () => {
  const nearCeiling = PoleWrap.LAT_LIMIT - 0.2;
  assert.equal(PoleWrap.isPinned(nearCeiling, 0.01), false);
  assert.equal(PoleWrap.isPinned(nearCeiling, 0.5), true);
});

// ── flip ─────────────────────────────────────────────────────────────────────

test('flip: mirrors latitude back inside the ceiling on the SAME hemisphere', () => {
  const { lat } = PoleWrap.flip(PoleWrap.LAT_LIMIT, 10, 0.05);
  assert.ok(lat > 0, 'stays in the northern hemisphere');
  assert.ok(Math.abs(lat - (PoleWrap.LAT_LIMIT - 0.05)) < 1e-9);
});

test('flip: mirrors latitude back inside the floor on the SAME (southern) hemisphere', () => {
  const { lat } = PoleWrap.flip(-PoleWrap.LAT_LIMIT, 10, 0.05);
  assert.ok(lat < 0, 'stays in the southern hemisphere');
  assert.ok(Math.abs(lat - -(PoleWrap.LAT_LIMIT - 0.05)) < 1e-9);
});

test('flip: rotates longitude 180 degrees onto the opposite meridian', () => {
  const { lng } = PoleWrap.flip(PoleWrap.LAT_LIMIT, 10, 0.05);
  assert.ok(Math.abs(lng - -170) < 1e-9);
});

test('flip: normalizes the flipped longitude back into [-180, 180)', () => {
  const { lng } = PoleWrap.flip(PoleWrap.LAT_LIMIT, -170, 0.05);
  assert.ok(Math.abs(lng - 10) < 1e-9);
});

test('flip: a larger nudge lands further from the ceiling', () => {
  const near = PoleWrap.flip(PoleWrap.LAT_LIMIT, 0, 0.05);
  const far = PoleWrap.flip(PoleWrap.LAT_LIMIT, 0, 1);
  assert.ok(far.lat < near.lat);
});

// ── normalizeLng (shared CoordinateGeometry — PoleWrap.flip delegates to it) ──

test('normalizeLng: identity within [-180, 180)', () => {
  assert.equal(CoordinateGeometry.normalizeLng(0), 0);
  assert.equal(CoordinateGeometry.normalizeLng(-179.9), -179.9);
});

test('normalizeLng: wraps values at or above 180', () => {
  assert.ok(Math.abs(CoordinateGeometry.normalizeLng(200) - -160) < 1e-9);
  assert.ok(Math.abs(CoordinateGeometry.normalizeLng(180) - -180) < 1e-9);
});

test('normalizeLng: wraps values below -180', () => {
  assert.ok(Math.abs(CoordinateGeometry.normalizeLng(-200) - 160) < 1e-9);
});
