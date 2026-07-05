/**
 * shared-data-filter-fsm.test.ts — the SET_SHARED_FILTER reducer (per-dimension
 * set semantics, idempotence, RETUNE-preserve, CLEARED-reset-to-all-null).
 *
 * Drives the real AppMachine (no mocks). Sibling of tier-filter-fsm.test.ts —
 * same reset/preserve contract, applied to the open-cardinality
 * source/country/device/geo dimensions instead of the fixed tier enum.
 *
 * Run: npx tsx --test tests/unit/shared-data-filter-fsm.test.ts
 */

import assert from 'node:assert/strict';
import { test } from 'node:test';

import { DrilldownScope } from '../../src/app/drilldown/DrilldownScope.js';
import { AppMachine } from '../../src/app/machine/AppMachine.js';

test('initial state has an all-open drilldown scope', () => {
  const machine = new AppMachine();
  const initial = machine.getInitialState();
  assert.deepEqual(initial.drilldownScope, DrilldownScope.all());
});

test('SET_SHARED_FILTER sets exactly the named dimension, leaving the other three untouched', () => {
  const machine = new AppMachine();
  const initial = machine.getInitialState();

  const { state } = machine.reduce(initial, {
    'dimension': 'source',
    'queryId': 'q-source',
    'type': 'SET_SHARED_FILTER',
    'values': new Set(['facebook'])
  });

  assert.deepEqual(
    state.drilldownScope,
    DrilldownScope.fromFilterState({
      'country': null,
      'device': null,
      'geo': null,
      'source': new Set(['facebook']),
      'tier': { 'poison': true, 'scale': true, 'uncertain': true, 'watchlist': true }
    })
  );
});

test('SET_SHARED_FILTER on the geo dimension sets exactly geo, leaving the other three untouched', () => {
  const machine = new AppMachine();
  const initial = machine.getInitialState();

  const { state } = machine.reduce(initial, {
    'dimension': 'geo',
    'queryId': 'q-geo',
    'type': 'SET_SHARED_FILTER',
    'values': new Set(['unresolved'])
  });

  assert.deepEqual(
    state.drilldownScope,
    DrilldownScope.fromFilterState({
      'country': null,
      'device': null,
      'geo': new Set(['unresolved']),
      'source': null,
      'tier': { 'poison': true, 'scale': true, 'uncertain': true, 'watchlist': true }
    })
  );
});

test('SET_SHARED_FILTER with values: null clears that dimension back to no-filter', () => {
  const machine = new AppMachine();
  const initial = machine.getInitialState();

  const filtered = machine.reduce(initial, {
    'dimension': 'country',
    'queryId': 'q-country',
    'type': 'SET_SHARED_FILTER',
    'values': new Set(['US'])
  });
  const cleared = machine.reduce(filtered.state, { 'dimension': 'country', 'queryId': 'q-country-clear', 'type': 'SET_SHARED_FILTER', 'values': null });

  assert.deepEqual(cleared.state.drilldownScope, DrilldownScope.all());
});

test('SET_SHARED_FILTER is a set, not a toggle — repeating the same event is idempotent', () => {
  const machine = new AppMachine();
  const initial = machine.getInitialState();

  const first = machine.reduce(initial, { 'dimension': 'device', 'queryId': 'q-device-1', 'type': 'SET_SHARED_FILTER', 'values': new Set(['mobile']) });
  const second = machine.reduce(first.state, { 'dimension': 'device', 'queryId': 'q-device-2', 'type': 'SET_SHARED_FILTER', 'values': new Set(['mobile']) });

  assert.deepEqual(first.state.drilldownScope, second.state.drilldownScope);
});

test('SET_SHARED_FILTER produces no side-effect messages before data is loaded', () => {
  const machine = new AppMachine();
  const initial = machine.getInitialState();

  const { effects } = machine.reduce(initial, { 'dimension': 'source', 'queryId': 'q-source', 'type': 'SET_SHARED_FILTER', 'values': new Set(['google']) });

  assert.deepEqual(effects, []);
});

test('SET_SHARED_FILTER queries drilldown when data is loaded', () => {
  const machine = new AppMachine();
  const initial = { ...machine.getInitialState(), 'recordCount': 1 };

  const { effects, state } = machine.reduce(initial, { 'dimension': 'source', 'queryId': 'q-source-loaded', 'type': 'SET_SHARED_FILTER', 'values': new Set(['google']) });

  assert.equal(state.drilldownStatus.status, 'loading');
  assert.equal(state.drilldownPendingQueryId, 'q-source-loaded');
  assert.equal(effects.length, 1);
  assert.deepEqual(effects[0], {
    'message': {
      'drilldownConfig': state.drilldownConfig,
      'queryId': 'q-source-loaded',
      'queryVariant': 'drilldown',
      'scope': state.drilldownScope,
      'type': 'query'
    },
    'variant': 'sendWorker'
  });
});

test('CLEARED resets sharedDataFilter to all-null, even if dimensions were filtered before the clear', () => {
  const machine = new AppMachine();
  const initial = machine.getInitialState();

  const filtered = machine.reduce(initial, { 'dimension': 'source', 'queryId': 'q-source', 'type': 'SET_SHARED_FILTER', 'values': new Set(['facebook']) });
  const cleared = machine.reduce(filtered.state, { 'type': 'CLEARED' });

  assert.deepEqual(cleared.state.drilldownScope, DrilldownScope.all());
});

test('RETUNE preserves the shared filter — a re-band under new thresholds does not reset the user\'s filter intent', () => {
  const machine = new AppMachine();
  const initial = machine.getInitialState();

  const filtered = machine.reduce(initial, { 'dimension': 'source', 'queryId': 'q-source', 'type': 'SET_SHARED_FILTER', 'values': new Set(['facebook']) });
  const retuned = machine.reduce(filtered.state, { 'type': 'RETUNE' });

  assert.deepEqual(retuned.state.drilldownScope, filtered.state.drilldownScope);
});
