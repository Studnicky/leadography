/**
 * tier-filter-fsm.test.ts — F-M-2 legend tier drilldown scope control.
 *
 * Covers the SET_TIER_FILTER reducer (per-tier set semantics, idempotence,
 * RETUNE-preserve, CLEARED-reset-to-all-true), the drilldown-derived pocket
 * layer selector LeadoMap and GraphExplorer feed into their renderers, and
 * the set-tier-filter Myrm capability handler.
 *
 * Drives the real AppMachine (no mocks).
 *
 * Run: npx tsx --test tests/e2e/tier-filter-fsm.test.ts
 */

import assert from 'node:assert/strict';
import { test } from 'node:test';

import type { Protocol } from '../../src/app/worker/protocol.js';

import { DrilldownScope } from '../../src/app/drilldown/DrilldownScope.js';
import { AppMachine } from '../../src/app/machine/AppMachine.js';
import { PocketLayerSelection } from '../../src/app/map/PocketLayerSelection.js';
import { DrillDownConfig } from '../../src/drilldown/schema/DrillDownConfig.js';
import { MyrmActions as RawMyrmActions } from '../../src/myrm/MyrmActions.js';

// ── Helpers ───────────────────────────────────────────────────────────────────

const noopLookup = (_pocketId: string): { 'lat': number; 'lng': number } | null => {return null;};
const makeId = (): string => {return 'q-1';};
const actionContext = { 'drilldownConfig': DrillDownConfig.DEFAULT, 'drilldownScope': null, 'groupBy': [] } as const;
const MyrmActions = {
  'toEvents': (
    capability: string,
    args: Record<string, unknown>,
    lookup: (pocketId: string) => { 'lat': number; 'lng': number } | null,
    makeQueryId: () => string
  ) => { const result = RawMyrmActions.toEvents(capability, args, lookup, makeQueryId, actionContext);
    return result; }
} as const;

function pocket(
  pocketId: string,
  tier: Protocol.LeadTierType,
  overrides: Partial<Protocol.GeoSegmentMetricsType> = {}
): Protocol.GeoSegmentMetricsType {
  return {
    'campaignIds': [],
    'count': 10,
    'country': 'US',
    'daypart': null,
    'device': null,
    'geoType': 'provided',
    'geohashCell': 'h3-1',
    'lat': 40,
    'lng': -100,
    'offer': null,
    'page': null,
    'pocketId': pocketId,
    'sampleIris': [],
    'score': 0.5,
    'source': null,
    'sourceRows': [],
    'tier': tier,
    ...overrides
  };
}

// ── SET_TIER_FILTER reducer ──────────────────────────────────────────────────

test('initial state has all four tiers enabled', () => {
  const machine = new AppMachine();
  const initial = machine.getInitialState();
  assert.deepEqual(initial.drilldownScope, DrilldownScope.all());
});

test('SET_TIER_FILTER sets exactly the named tier, leaving the other three untouched', () => {
  const machine = new AppMachine();
  const initial = machine.getInitialState();

  const { state } = machine.reduce(initial, { 'enabled': false, 'queryId': 'q-poison', 'tier': 'poison', 'type': 'SET_TIER_FILTER' });

  assert.deepEqual(
    state.drilldownScope,
    DrilldownScope.fromFilterState({
      'country': null,
      'device': null,
      'geo': null,
      'source': null,
      'tier': { 'poison': false, 'scale': true, 'uncertain': true, 'watchlist': true }
    })
  );
});

test('SET_TIER_FILTER is a set, not a toggle — repeating the same event is idempotent', () => {
  const machine = new AppMachine();
  const initial = machine.getInitialState();

  const first = machine.reduce(initial, { 'enabled': false, 'queryId': 'q-scale-1', 'tier': 'scale', 'type': 'SET_TIER_FILTER' });
  const second = machine.reduce(first.state, { 'enabled': false, 'queryId': 'q-scale-2', 'tier': 'scale', 'type': 'SET_TIER_FILTER' });

  assert.deepEqual(first.state.drilldownScope, second.state.drilldownScope);
  assert.deepEqual(
    second.state.drilldownScope,
    DrilldownScope.fromFilterState({
      'country': null,
      'device': null,
      'geo': null,
      'source': null,
      'tier': { 'poison': true, 'scale': false, 'uncertain': true, 'watchlist': true }
    })
  );
});

test('SET_TIER_FILTER can re-enable a disabled tier', () => {
  const machine = new AppMachine();
  const initial = machine.getInitialState();

  const off = machine.reduce(initial, { 'enabled': false, 'queryId': 'q-watch-off', 'tier': 'watchlist', 'type': 'SET_TIER_FILTER' });
  const on = machine.reduce(off.state, { 'enabled': true, 'queryId': 'q-watch-on', 'tier': 'watchlist', 'type': 'SET_TIER_FILTER' });

  assert.deepEqual(
    off.state.drilldownScope,
    DrilldownScope.fromFilterState({
      'country': null,
      'device': null,
      'geo': null,
      'source': null,
      'tier': { 'poison': true, 'scale': true, 'uncertain': true, 'watchlist': false }
    })
  );
  assert.deepEqual(on.state.drilldownScope, initial.drilldownScope);
});

test('SET_TIER_FILTER produces no side-effect messages before data is loaded', () => {
  const machine = new AppMachine();
  const initial = machine.getInitialState();

  const { effects } = machine.reduce(initial, { 'enabled': false, 'queryId': 'q-uncertain', 'tier': 'uncertain', 'type': 'SET_TIER_FILTER' });

  assert.deepEqual(effects, []);
});

test('SET_TIER_FILTER queries drilldown when data is loaded', () => {
  const machine = new AppMachine();
  const initial = { ...machine.getInitialState(), 'recordCount': 1 };

  const { effects, state } = machine.reduce(initial, { 'enabled': false, 'queryId': 'q-tier-loaded', 'tier': 'uncertain', 'type': 'SET_TIER_FILTER' });

  assert.equal(state.drilldownStatus.status, 'loading');
  assert.equal(state.drilldownPendingQueryId, 'q-tier-loaded');
  assert.equal(effects.length, 1);
  assert.deepEqual(effects[0], {
    'message': {
      'drilldownConfig': state.drilldownConfig,
      'queryId': 'q-tier-loaded',
      'queryVariant': 'drilldown',
      'scope': state.drilldownScope,
      'type': 'query'
    },
    'variant': 'sendWorker'
  });
});

// ── Reset semantics: CLEARED resets, RETUNE preserves ────────────────────────

test('CLEARED resets tier selection to all-enabled, even if tiers were scoped before the clear', () => {
  const machine = new AppMachine();
  const initial = machine.getInitialState();

  const filtered = machine.reduce(initial, { 'enabled': false, 'queryId': 'q-poison', 'tier': 'poison', 'type': 'SET_TIER_FILTER' });
  const cleared = machine.reduce(filtered.state, { 'type': 'CLEARED' });

  assert.deepEqual(cleared.state.drilldownScope, DrilldownScope.all());
});

test('RETUNE preserves tier selection — a re-band under new thresholds does not reset the user\'s scope intent', () => {
  const machine = new AppMachine();
  const initial = machine.getInitialState();

  const filtered = machine.reduce(initial, { 'enabled': false, 'queryId': 'q-poison', 'tier': 'poison', 'type': 'SET_TIER_FILTER' });
  const retuned = machine.reduce(filtered.state, { 'type': 'RETUNE' });

  assert.deepEqual(retuned.state.drilldownScope, filtered.state.drilldownScope);
});

// ── Pocket layer drilldown selector ──────────────────────────────────────────

test('PocketLayerSelection.apply keeps only pockets allowed by the active tier scope', () => {
  const pockets = [
    pocket('p-scale', 'scale'),
    pocket('p-poison', 'poison'),
    pocket('p-watch', 'watchlist'),
    pocket('p-uncertain', 'uncertain')
  ];
  const scope = DrilldownScope.fromFilterState({
    'country': null,
    'device': null,
    'geo': null,
    'source': null,
    'tier': { 'poison': false, 'scale': true, 'uncertain': true, 'watchlist': true }
  });

  const result = PocketLayerSelection.apply(pockets, scope);

  assert.deepEqual(result.map((p) => { return p.pocketId; }), ['p-scale', 'p-watch', 'p-uncertain']);
});

test('PocketLayerSelection.apply returns every pocket for the open drilldown scope', () => {
  const pockets = [pocket('a', 'poison'), pocket('b', 'scale')];

  const result = PocketLayerSelection.apply(pockets, DrilldownScope.all());

  assert.deepEqual(result.map((p) => { return p.pocketId; }), ['a', 'b']);
});

test('PocketLayerSelection.apply applies country, device, source, geo, tier, and pocket scopes', () => {
  const pockets = [
    pocket('match', 'scale', { 'country': 'US', 'device': 'mobile', 'lat': 34, 'lng': -118, 'source': 'paid' }),
    pocket('country-miss', 'scale', { 'country': 'CA', 'device': 'mobile', 'lat': 43, 'lng': -79, 'source': 'paid' }),
    pocket('device-miss', 'scale', { 'country': 'US', 'device': 'desktop', 'lat': 34, 'lng': -118, 'source': 'paid' }),
    pocket('source-miss', 'scale', { 'country': 'US', 'device': 'mobile', 'lat': 34, 'lng': -118, 'source': 'organic' }),
    pocket('geo-miss', 'scale', { 'country': 'US', 'device': 'mobile', 'geoType': 'none', 'lat': 0, 'lng': 0, 'source': 'paid' }),
    pocket('tier-miss', 'poison', { 'country': 'US', 'device': 'mobile', 'lat': 34, 'lng': -118, 'source': 'paid' })
  ];
  const scoped = DrilldownScope.fromFilterState({
    'country': new Set(['US']),
    'device': new Set(['mobile']),
    'geo': new Set(['resolved']),
    'source': new Set(['paid']),
    'tier': { 'poison': false, 'scale': true, 'uncertain': false, 'watchlist': false }
  });

  const filtered = PocketLayerSelection.apply(pockets, scoped);
  const pocketOnly = PocketLayerSelection.apply(pockets, { 'kind': 'pocket', 'pocketId': 'source-miss' });

  assert.deepEqual(filtered.map((p) => { return p.pocketId; }), ['match']);
  assert.deepEqual(pocketOnly.map((p) => { return p.pocketId; }), ['source-miss']);
});

// ── set-tier-filter Myrm capability handler ──────────────────────────────────

test('set-tier-filter produces a SET_TIER_FILTER event for each valid tier + enabled combination', () => {
  assert.deepEqual(
    MyrmActions.toEvents('set-tier-filter', { 'enabled': false, 'tier': 'poison' }, noopLookup, makeId),
    [{ 'enabled': false, 'queryId': 'q-1', 'tier': 'poison', 'type': 'SET_TIER_FILTER' }]
  );
  assert.deepEqual(
    MyrmActions.toEvents('set-tier-filter', { 'enabled': true, 'tier': 'scale' }, noopLookup, makeId),
    [{ 'enabled': true, 'queryId': 'q-1', 'tier': 'scale', 'type': 'SET_TIER_FILTER' }]
  );
});

test('set-tier-filter with an invalid tier or non-boolean enabled produces []', () => {
  assert.deepEqual(MyrmActions.toEvents('set-tier-filter', { 'enabled': false, 'tier': 'nonsense' }, noopLookup, makeId), []);
  assert.deepEqual(MyrmActions.toEvents('set-tier-filter', { 'enabled': 'no', 'tier': 'poison' }, noopLookup, makeId), []);
  assert.deepEqual(MyrmActions.toEvents('set-tier-filter', {}, noopLookup, makeId), []);
});
