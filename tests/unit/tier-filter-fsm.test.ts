/**
 * tier-filter-fsm.test.ts — F-M-2 legend tier click-to-filter.
 *
 * Covers the SET_TIER_FILTER reducer (per-tier set semantics, idempotence,
 * RETUNE-preserve, CLEARED-reset-to-all-true), the TierFilter pure filter
 * function LeadoMap feeds into LeadoLayerFactory, and the set-tier-filter
 * Myrm capability handler.
 *
 * Drives the real AppMachine (no mocks).
 *
 * Run: npx tsx --test tests/unit/tier-filter-fsm.test.ts
 */

import assert from 'node:assert/strict';
import { test } from 'node:test';

import type { Protocol } from '../../src/app/worker/protocol.js';

import { AppMachine } from '../../src/app/machine/AppMachine.js';
import { TierFilter } from '../../src/app/map/TierFilter.js';
import { MyrmActions } from '../../src/myrm/MyrmActions.js';

// ── Helpers ───────────────────────────────────────────────────────────────────

const noopLookup = (_pocketId: string): { 'lat': number; 'lng': number } | null => {return null;};
const makeId = (): string => {return 'q-1';};

function pocket(pocketId: string, tier: Protocol.LeadTierType): Protocol.GeoSegmentMetricsType {
  return {
    'count': 10,
    'daypart': null,
    'device': null,
    'geoType': 'exact',
    'h3Cell': 'h3-1',
    'lat': 40,
    'lng': -100,
    'offer': null,
    'page': null,
    'pocketId': pocketId,
    'sampleIris': [],
    'score': 0.5,
    'source': null,
    'tier': tier
  };
}

// ── SET_TIER_FILTER reducer ──────────────────────────────────────────────────

test('initial state has all four tiers enabled', () => {
  const machine = new AppMachine();
  const initial = machine.getInitialState();
  assert.deepEqual(initial.tierFilter, { 'poison': true, 'scale': true, 'uncertain': true, 'watchlist': true });
});

test('SET_TIER_FILTER sets exactly the named tier, leaving the other three untouched', () => {
  const machine = new AppMachine();
  const initial = machine.getInitialState();

  const { state } = machine.reduce(initial, { 'enabled': false, 'tier': 'poison', 'type': 'SET_TIER_FILTER' });

  assert.deepEqual(state.tierFilter, { 'poison': false, 'scale': true, 'uncertain': true, 'watchlist': true });
});

test('SET_TIER_FILTER is a set, not a toggle — repeating the same event is idempotent', () => {
  const machine = new AppMachine();
  const initial = machine.getInitialState();

  const first = machine.reduce(initial, { 'enabled': false, 'tier': 'scale', 'type': 'SET_TIER_FILTER' });
  const second = machine.reduce(first.state, { 'enabled': false, 'tier': 'scale', 'type': 'SET_TIER_FILTER' });

  assert.deepEqual(first.state.tierFilter, second.state.tierFilter);
  assert.equal(second.state.tierFilter.scale, false);
});

test('SET_TIER_FILTER can re-enable a disabled tier', () => {
  const machine = new AppMachine();
  const initial = machine.getInitialState();

  const off = machine.reduce(initial, { 'enabled': false, 'tier': 'watchlist', 'type': 'SET_TIER_FILTER' });
  const on = machine.reduce(off.state, { 'enabled': true, 'tier': 'watchlist', 'type': 'SET_TIER_FILTER' });

  assert.equal(off.state.tierFilter.watchlist, false);
  assert.deepEqual(on.state.tierFilter, initial.tierFilter);
});

test('SET_TIER_FILTER produces no side-effect messages', () => {
  const machine = new AppMachine();
  const initial = machine.getInitialState();

  const { effects } = machine.reduce(initial, { 'enabled': false, 'tier': 'uncertain', 'type': 'SET_TIER_FILTER' });

  assert.deepEqual(effects, []);
});

// ── Reset semantics: CLEARED resets, RETUNE preserves ────────────────────────

test('CLEARED resets tierFilter to all-enabled, even if tiers were filtered before the clear', () => {
  const machine = new AppMachine();
  const initial = machine.getInitialState();

  const filtered = machine.reduce(initial, { 'enabled': false, 'tier': 'poison', 'type': 'SET_TIER_FILTER' });
  const cleared = machine.reduce(filtered.state, { 'type': 'CLEARED' });

  assert.deepEqual(cleared.state.tierFilter, { 'poison': true, 'scale': true, 'uncertain': true, 'watchlist': true });
});

test('RETUNE preserves the tier filter — a re-band under new thresholds does not reset the user\'s filter intent', () => {
  const machine = new AppMachine();
  const initial = machine.getInitialState();

  const filtered = machine.reduce(initial, { 'enabled': false, 'tier': 'poison', 'type': 'SET_TIER_FILTER' });
  const retuned = machine.reduce(filtered.state, { 'type': 'RETUNE' });

  assert.deepEqual(retuned.state.tierFilter, filtered.state.tierFilter);
  assert.equal(retuned.state.tierFilter.poison, false);
});

// ── TierFilter pure function ─────────────────────────────────────────────────

test('TierFilter.filter keeps only pockets whose tier is enabled', () => {
  const pockets = [
    pocket('p-scale', 'scale'),
    pocket('p-poison', 'poison'),
    pocket('p-watch', 'watchlist'),
    pocket('p-uncertain', 'uncertain')
  ];
  const tierFilter = { 'poison': false, 'scale': true, 'uncertain': true, 'watchlist': true };

  const result = TierFilter.filter(pockets, tierFilter);

  assert.deepEqual(result.map((p) => { return p.pocketId; }), ['p-scale', 'p-watch', 'p-uncertain']);
});

test('TierFilter.filter with all-enabled returns every pocket, order preserved', () => {
  const pockets = [pocket('a', 'poison'), pocket('b', 'scale')];
  const allEnabled = { 'poison': true, 'scale': true, 'uncertain': true, 'watchlist': true };

  const result = TierFilter.filter(pockets, allEnabled);

  assert.deepEqual(result.map((p) => { return p.pocketId; }), ['a', 'b']);
});

test('TierFilter.filter with all-disabled returns an empty list', () => {
  const pockets = [pocket('a', 'poison'), pocket('b', 'scale'), pocket('c', 'uncertain'), pocket('d', 'watchlist')];
  const allDisabled = { 'poison': false, 'scale': false, 'uncertain': false, 'watchlist': false };

  const result = TierFilter.filter(pockets, allDisabled);

  assert.deepEqual(result, []);
});

// ── set-tier-filter Myrm capability handler ──────────────────────────────────

test('set-tier-filter produces a SET_TIER_FILTER event for each valid tier + enabled combination', () => {
  assert.deepEqual(
    MyrmActions.toEvents('set-tier-filter', { 'enabled': false, 'tier': 'poison' }, noopLookup, makeId),
    [{ 'enabled': false, 'tier': 'poison', 'type': 'SET_TIER_FILTER' }]
  );
  assert.deepEqual(
    MyrmActions.toEvents('set-tier-filter', { 'enabled': true, 'tier': 'scale' }, noopLookup, makeId),
    [{ 'enabled': true, 'tier': 'scale', 'type': 'SET_TIER_FILTER' }]
  );
});

test('set-tier-filter with an invalid tier or non-boolean enabled produces []', () => {
  assert.deepEqual(MyrmActions.toEvents('set-tier-filter', { 'enabled': false, 'tier': 'nonsense' }, noopLookup, makeId), []);
  assert.deepEqual(MyrmActions.toEvents('set-tier-filter', { 'enabled': 'no', 'tier': 'poison' }, noopLookup, makeId), []);
  assert.deepEqual(MyrmActions.toEvents('set-tier-filter', {}, noopLookup, makeId), []);
});
