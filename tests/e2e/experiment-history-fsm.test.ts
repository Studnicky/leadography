/**
 * experiment-history-fsm.test.ts — FSM plumbing tests for F-PERF-11's
 * experimentHistory field (append/cap/evict on EXPERIMENT_RESULT) and the
 * F-S-2-step-2 deep-link preselect seam (SET_BOTTOM_TAB's optional
 * preselectPocketId → experimentPreselectPocketId).
 *
 * Drives the real AppMachine (no mocks).
 *
 * Run: npx tsx --test tests/e2e/experiment-history-fsm.test.ts
 */

import assert from 'node:assert/strict';
import { test } from 'node:test';

import type { AppStateType } from '../../src/app/machine/AppStateType.js';
import type { Protocol } from '../../src/app/worker/protocol.js';

import { AppMachine } from '../../src/app/machine/AppMachine.js';

function experimentResult(analysis: Protocol.ExperimentAnalysisType, rowCount: number): {
  'analysis': Protocol.ExperimentAnalysisType;
  'queryId': string;
  'rows': Protocol.ExperimentRowType[];
  'type': 'EXPERIMENT_RESULT';
} {
  const rows: Protocol.ExperimentRowType[] = Array.from({ 'length': rowCount }, (_, i) => {
    return { 'pocketId': `geo:test:${String(i)}` };
  });
  return { 'analysis': analysis, 'queryId': 'q1', 'rows': rows, 'type': 'EXPERIMENT_RESULT' };
}

function makeReadyState(machine: AppMachine): AppStateType {
  const initial = machine.getInitialState();
  return {
    ...initial,
    'recordCount': 1,
    'stage': { ...initial.stage, 'phase': 'ready' },
    'variant': 'ready'
  };
}

// ── EXPERIMENT_RESULT — experimentHistory append ───────────────────────────────

test('EXPERIMENT_RESULT appends a new entry to the front of an initially-empty experimentHistory', () => {
  const machine = new AppMachine();
  const initial = makeReadyState(machine);
  assert.deepEqual(initial.experimentHistory, []);

  // F-U-8: EXPERIMENT_RESULT's staleness guard only accepts a result while
  // experimentStatus is 'loading' with a matching queryId — RUN_EXPERIMENT
  // puts it there, same as the live app would before a worker reply lands.
  const { 'state': pending } = machine.reduce(initial, { 'analysis': 'holdout', 'params': {}, 'queryId': 'q1', 'type': 'RUN_EXPERIMENT' });
  const { state } = machine.reduce(pending, experimentResult('holdout', 3));

  assert.equal(state.experimentHistory.length, 1);
  assert.equal(state.experimentHistory[0]?.analysis, 'holdout');
  assert.equal(state.experimentHistory[0]?.rows.length, 3);
  assert.equal(typeof state.experimentHistory[0]?.id, 'string');
  assert.ok(state.experimentHistory[0]!.id.length > 0);
  assert.equal(typeof state.experimentHistory[0]?.ranAt, 'number');
});

test('EXPERIMENT_RESULT keeps existing entries, newest run first', () => {
  const machine = new AppMachine();
  let state = makeReadyState(machine);

  // Each run must go through RUN_EXPERIMENT first (F-U-8 staleness guard).
  ({ state } = machine.reduce(state, { 'analysis': 'holdout', 'params': {}, 'queryId': 'q1', 'type': 'RUN_EXPERIMENT' }));
  ({ state } = machine.reduce(state, experimentResult('holdout', 1)));
  ({ state } = machine.reduce(state, { 'analysis': 'creative', 'params': {}, 'queryId': 'q1', 'type': 'RUN_EXPERIMENT' }));
  ({ state } = machine.reduce(state, experimentResult('creative', 2)));
  ({ state } = machine.reduce(state, { 'analysis': 'landing', 'params': {}, 'queryId': 'q1', 'type': 'RUN_EXPERIMENT' }));
  ({ state } = machine.reduce(state, experimentResult('landing', 3)));

  assert.equal(state.experimentHistory.length, 3);
  assert.deepEqual(state.experimentHistory.map(e => e.analysis), ['landing', 'creative', 'holdout']);
});

test('EXPERIMENT_RESULT still sets the single-latest experimentResult and clears experimentPending, unchanged from before', () => {
  const machine = new AppMachine();
  let state = makeReadyState(machine);
  ({ state } = machine.reduce(state, { 'analysis': 'holdout', 'params': {}, 'queryId': 'q1', 'type': 'RUN_EXPERIMENT' }));
  assert.equal(state.experimentPending, 'holdout');

  ({ state } = machine.reduce(state, experimentResult('holdout', 2)));

  assert.equal(state.experimentPending, null);
  assert.deepEqual(state.experimentResult, { 'analysis': 'holdout', 'rows': [{ 'pocketId': 'geo:test:0' }, { 'pocketId': 'geo:test:1' }] });
});

test('EXPERIMENT_RESULT caps experimentHistory at 40 entries, evicting the oldest', () => {
  const machine = new AppMachine();
  let state = makeReadyState(machine);

  for (let i = 0; i < 45; i += 1) {
    ({ state } = machine.reduce(state, { 'analysis': 'holdout', 'params': {}, 'queryId': 'q1', 'type': 'RUN_EXPERIMENT' }));
    ({ state } = machine.reduce(state, experimentResult('holdout', 1)));
  }

  assert.equal(state.experimentHistory.length, 40, 'history must stay capped at 40 entries');
});

test('a 45th EXPERIMENT_RESULT run is retained (newest-first) while the oldest 5 are evicted', () => {
  const machine = new AppMachine();
  let state = makeReadyState(machine);

  const runs: string[] = [];
  for (let i = 0; i < 45; i += 1) {
    const rows: Protocol.ExperimentRowType[] = [{ 'runIndex': i }];
    ({ state } = machine.reduce(state, { 'analysis': 'holdout', 'params': {}, 'queryId': 'q1', 'type': 'RUN_EXPERIMENT' }));
    ({ state } = machine.reduce(state, { 'analysis': 'holdout', 'queryId': 'q1', 'rows': rows, 'type': 'EXPERIMENT_RESULT' }));
    runs.push(String(i));
  }

  const retainedRunIndices = state.experimentHistory.map(e => e.rows[0]?.['runIndex']);
  // Newest-first: the most recent run (44) is first, oldest retained is run 5.
  assert.equal(retainedRunIndices[0], 44);
  assert.equal(retainedRunIndices[39], 5);
});

// ── SET_BOTTOM_TAB — experimentPreselectPocketId seam (F-S-2 step 2) ──────────

test('SET_BOTTOM_TAB with preselectPocketId sets experimentPreselectPocketId', () => {
  const machine = new AppMachine();
  const initial = machine.getInitialState();
  assert.equal(initial.experimentPreselectPocketId, null);

  const { state } = machine.reduce(initial, {
    'preselectPocketId': 'geo:us:tx:dallas',
    'tab': 'enrichments',
    'type': 'SET_BOTTOM_TAB'
  });

  assert.equal(state.experimentPreselectPocketId, 'geo:us:tx:dallas');
  assert.equal(state.ui.bottomTab, 'enrichments');
});

test('SET_BOTTOM_TAB without preselectPocketId clears any previously-set experimentPreselectPocketId', () => {
  const machine = new AppMachine();
  let state = machine.getInitialState();
  ({ state } = machine.reduce(state, {
    'preselectPocketId': 'geo:us:tx:dallas',
    'tab': 'enrichments',
    'type': 'SET_BOTTOM_TAB'
  }));
  assert.equal(state.experimentPreselectPocketId, 'geo:us:tx:dallas');

  ({ state } = machine.reduce(state, { 'tab': 'pockets', 'type': 'SET_BOTTOM_TAB' }));

  assert.equal(state.experimentPreselectPocketId, null, 'navigating away without a preselect must not leak a stale pocket into a later visit');
});

test('Enrichments panel can explicitly clear the preselect by re-dispatching SET_BOTTOM_TAB to enrichments with no preselectPocketId', () => {
  const machine = new AppMachine();
  let state = machine.getInitialState();
  ({ state } = machine.reduce(state, {
    'preselectPocketId': 'geo:us:ca:los-angeles',
    'tab': 'enrichments',
    'type': 'SET_BOTTOM_TAB'
  }));
  assert.equal(state.experimentPreselectPocketId, 'geo:us:ca:los-angeles');

  ({ state } = machine.reduce(state, { 'tab': 'enrichments', 'type': 'SET_BOTTOM_TAB' }));

  assert.equal(state.experimentPreselectPocketId, null);
  assert.equal(state.ui.bottomTab, 'enrichments', 'clearing the preselect must not navigate away from Enrichments');
});

// ── AppStateType shape sanity ───────────────────────────────────────────────────

test('initial state exposes both experimentHistory and experimentPreselectPocketId', () => {
  const machine = new AppMachine();
  const initial: AppStateType = machine.getInitialState();
  assert.deepEqual(initial.experimentHistory, []);
  assert.equal(initial.experimentPreselectPocketId, null);
});
