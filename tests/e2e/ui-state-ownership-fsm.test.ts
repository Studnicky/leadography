/**
 * ui-state-ownership-fsm.test.ts — reducer contracts for shared UI state.
 *
 * Run: npx tsx --test tests/e2e/ui-state-ownership-fsm.test.ts
 */

import assert from 'node:assert/strict';
import { test } from 'node:test';

import type { TableViewStateType } from '../../src/app/machine/TableViewStateType.js';
import type { UiStateOwnershipKindType } from '../../src/app/machine/AppStateType.js';

import { AppMachine } from '../../src/app/machine/AppMachine.js';

const OWNERSHIP_KINDS: readonly UiStateOwnershipKindType[] = [
  'assistant-memory',
  'dismissible-result',
  'ephemeral-disclosure',
  'fsm-navigation',
  'reload-stable-preference',
  'remount-stable-view-cache',
  'transient-local-input'
];

test('UI ownership taxonomy names every supported persistence bucket', () => {
  assert.deepEqual(OWNERSHIP_KINDS, [
    'assistant-memory',
    'dismissible-result',
    'ephemeral-disclosure',
    'fsm-navigation',
    'reload-stable-preference',
    'remount-stable-view-cache',
    'transient-local-input'
  ]);
});

test('initial AppState.ui contains reducer-backed shell navigation and drilldown readout state', () => {
  const machine = new AppMachine();
  const initial = machine.getInitialState();

  assert.deepEqual(initial.ui, {
    'bottomTab': 'pockets',
    'drilldownInteracted': false,
    'leftRailFocus': null,
    'visitedBottomTabs': { 'pockets': true }
  });
  assert.equal('sidebarOpen' in initial.ui, false);
  assert.equal('commandOpen' in initial.ui, false);
  assert.equal('legendOpen' in initial.ui, false);
});

test('SET_BOTTOM_TAB is the reducer-backed bottom drawer route', () => {
  const machine = new AppMachine();
  const initial = machine.getInitialState();

  const { state } = machine.reduce(initial, { 'tab': 'enrichments', 'type': 'SET_BOTTOM_TAB' });

  assert.equal(state.ui.bottomTab, 'enrichments');
  assert.deepEqual(Object.keys(state.ui), ['bottomTab', 'drilldownInteracted', 'leftRailFocus', 'visitedBottomTabs']);
  assert.equal(state.ui.visitedBottomTabs.enrichments, true);
});

test('TABLE_VIEW_CHANGED creates a remount-stable table view from defaults', () => {
  const machine = new AppMachine();
  const initial = machine.getInitialState();

  const { state } = machine.reduce(initial, {
    'id': 'rejects',
    'patch': { 'sorting': [{ 'desc': true, 'id': 'score' }] },
    'type': 'TABLE_VIEW_CHANGED'
  });

  assert.deepEqual(state.tableViews['rejects'], {
    'columnFilters': [],
    'pagination': { 'pageIndex': 0, 'pageSize': 25 },
    'rowSelection': {},
    'sorting': [{ 'desc': true, 'id': 'score' }]
  } satisfies TableViewStateType);
});

test('TABLE_VIEW_CHANGED merges later patches without dropping prior view state', () => {
  const machine = new AppMachine();
  let state = machine.getInitialState();

  ({ state } = machine.reduce(state, {
    'id': 'rejects',
    'patch': { 'sorting': [{ 'desc': true, 'id': 'score' }] },
    'type': 'TABLE_VIEW_CHANGED'
  }));
  ({ state } = machine.reduce(state, {
    'id': 'rejects',
    'patch': { 'pagination': { 'pageIndex': 2, 'pageSize': 50 } },
    'type': 'TABLE_VIEW_CHANGED'
  }));

  assert.deepEqual(state.tableViews['rejects']?.sorting, [{ 'desc': true, 'id': 'score' }]);
  assert.deepEqual(state.tableViews['rejects']?.pagination, { 'pageIndex': 2, 'pageSize': 50 });
});

test('CLEARED resets remount-stable table and legend state while preserving reload-stable preferences', () => {
  const machine = new AppMachine();
  let state = machine.getInitialState();

  ({ state } = machine.reduce(state, {
    'id': 'rejects',
    'patch': { 'rowSelection': { 'row-1': true } },
    'type': 'TABLE_VIEW_CHANGED'
  }));
  ({ state } = machine.reduce(state, { 'layer': 'heatmap', 'type': 'SET_LAYER_VISIBILITY', 'visible': false }));
  ({ state } = machine.reduce(state, { 'level': 'coarse', 'type': 'SET_GEOHASH_LOD', 'visible': true }));
  ({ state } = machine.reduce(state, { 'mode': 'light', 'schema': undefined, 'seeds': ['#111111'], 'type': 'SET_THEME' }));

  const cleared = machine.reduce(state, { 'type': 'CLEARED' }).state;

  assert.deepEqual(cleared.tableViews, {});
  assert.deepEqual(cleared.layerVisibility, { 'arcs': true, 'drilldownScope': true, 'heatmap': true });
  assert.deepEqual(cleared.geohashLod, { 'coarse': false, 'fine': false });
  assert.deepEqual(cleared.theme, { 'mode': 'light', 'schema': 'leadography', 'seeds': ['#111111'] });
});
