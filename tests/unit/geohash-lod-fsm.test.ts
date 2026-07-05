/**
 * geohash-lod-fsm.test.ts — F-map-geohash-lod legend "Encodings" tab toggle
 * state for the geohash-precision LOD aggregation overlay.
 *
 * Covers the SET_GEOHASH_LOD reducer (per-level set semantics, idempotence,
 * RETUNE-preserve, CLEARED-reset-to-all-false).
 *
 * Drives the real AppMachine (no mocks).
 *
 * Run: npx tsx --test tests/unit/geohash-lod-fsm.test.ts
 */

import assert from 'node:assert/strict';
import { test } from 'node:test';

import { AppMachine } from '../../src/app/machine/AppMachine.js';

// ── Initial state ────────────────────────────────────────────────────────────

test('initial state has both geohash LOD levels disabled', () => {
  const machine = new AppMachine();
  const initial = machine.getInitialState();
  assert.deepEqual(initial.geohashLod, { 'coarse': false, 'fine': false });
});

// ── SET_GEOHASH_LOD reducer ──────────────────────────────────────────────────

test('SET_GEOHASH_LOD with level coarse sets exactly coarse, leaving fine untouched', () => {
  const machine = new AppMachine();
  const initial = machine.getInitialState();

  const { state } = machine.reduce(initial, { 'level': 'coarse', 'type': 'SET_GEOHASH_LOD', 'visible': true });

  assert.deepEqual(state.geohashLod, { 'coarse': true, 'fine': false });
});

test('SET_GEOHASH_LOD with level fine sets exactly fine, leaving coarse untouched', () => {
  const machine = new AppMachine();
  const initial = machine.getInitialState();

  const { state } = machine.reduce(initial, { 'level': 'fine', 'type': 'SET_GEOHASH_LOD', 'visible': true });

  assert.deepEqual(state.geohashLod, { 'coarse': false, 'fine': true });
});

test('SET_GEOHASH_LOD is a set, not a toggle — repeating the same event is idempotent', () => {
  const machine = new AppMachine();
  const initial = machine.getInitialState();

  const first = machine.reduce(initial, { 'level': 'coarse', 'type': 'SET_GEOHASH_LOD', 'visible': true });
  const second = machine.reduce(first.state, { 'level': 'coarse', 'type': 'SET_GEOHASH_LOD', 'visible': true });

  assert.deepEqual(first.state.geohashLod, second.state.geohashLod);
  assert.equal(second.state.geohashLod.coarse, true);
});

test('SET_GEOHASH_LOD can re-enable a disabled level, round-tripping back to the prior value', () => {
  const machine = new AppMachine();
  const initial = machine.getInitialState();

  const on = machine.reduce(initial, { 'level': 'fine', 'type': 'SET_GEOHASH_LOD', 'visible': true });
  const off = machine.reduce(on.state, { 'level': 'fine', 'type': 'SET_GEOHASH_LOD', 'visible': false });
  const backOn = machine.reduce(off.state, { 'level': 'fine', 'type': 'SET_GEOHASH_LOD', 'visible': true });

  assert.equal(off.state.geohashLod.fine, false);
  assert.deepEqual(backOn.state.geohashLod, on.state.geohashLod);
});

test('SET_GEOHASH_LOD produces no side-effect messages', () => {
  const machine = new AppMachine();
  const initial = machine.getInitialState();

  const { effects } = machine.reduce(initial, { 'level': 'coarse', 'type': 'SET_GEOHASH_LOD', 'visible': true });

  assert.deepEqual(effects, []);
});

// ── Reset semantics: CLEARED resets, RETUNE preserves ────────────────────────

test('CLEARED resets geohashLod to all-disabled, even if both levels were enabled before the clear', () => {
  const machine = new AppMachine();
  const initial = machine.getInitialState();

  const coarseOn = machine.reduce(initial, { 'level': 'coarse', 'type': 'SET_GEOHASH_LOD', 'visible': true });
  const bothOn = machine.reduce(coarseOn.state, { 'level': 'fine', 'type': 'SET_GEOHASH_LOD', 'visible': true });
  const cleared = machine.reduce(bothOn.state, { 'type': 'CLEARED' });

  assert.deepEqual(cleared.state.geohashLod, { 'coarse': false, 'fine': false });
});

test('RETUNE preserves geohashLod — a re-band under new thresholds does not reset the user\'s LOD toggle intent', () => {
  const machine = new AppMachine();
  const initial = machine.getInitialState();

  const coarseOn = machine.reduce(initial, { 'level': 'coarse', 'type': 'SET_GEOHASH_LOD', 'visible': true });
  const retuned = machine.reduce(coarseOn.state, { 'type': 'RETUNE' });

  assert.deepEqual(retuned.state.geohashLod, coarseOn.state.geohashLod);
  assert.equal(retuned.state.geohashLod.coarse, true);
});
