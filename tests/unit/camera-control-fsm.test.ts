/**
 * camera-control-fsm.test.ts — FSM plumbing tests for Myrm-driven camera control
 * (CAMERA_CONTROL, FOCUS_POCKET), LLM backend selection (SET_LLM_BACKEND,
 * RECHECK_LLM_BACKENDS), and their Myrm capability handlers.
 *
 * Drives the real AppMachine and MyrmActions (no mocks).
 *
 * Run: npx tsx --test tests/unit/camera-control-fsm.test.ts
 */

import assert from 'node:assert/strict';
import { test } from 'node:test';

import { AppMachine } from '../../src/app/machine/AppMachine.js';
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

// ── CAMERA_CONTROL reducer ───────────────────────────────────────────────────

test('CAMERA_CONTROL sets state.cameraCommand with nonce=1 on first dispatch', () => {
  const machine = new AppMachine();
  const initial = machine.getInitialState();
  assert.equal(initial.cameraCommand, null);

  const { state } = machine.reduce(initial, { 'action': 'pan-up', 'type': 'CAMERA_CONTROL' });

  assert.deepEqual(state.cameraCommand, { 'action': 'pan-up', 'nonce': 1 });
});

test('CAMERA_CONTROL nonce increments on repeated same-action dispatch', () => {
  const machine = new AppMachine();
  const initial = machine.getInitialState();

  const first = machine.reduce(initial, { 'action': 'zoom-in', 'type': 'CAMERA_CONTROL' });
  const second = machine.reduce(first.state, { 'action': 'zoom-in', 'type': 'CAMERA_CONTROL' });
  const third = machine.reduce(second.state, { 'action': 'zoom-in', 'type': 'CAMERA_CONTROL' });

  assert.equal(first.state.cameraCommand?.nonce, 1);
  assert.equal(second.state.cameraCommand?.nonce, 2);
  assert.equal(third.state.cameraCommand?.nonce, 3);
  assert.equal(third.state.cameraCommand?.action, 'zoom-in');
});

test('CAMERA_CONTROL nonce increments across different actions too', () => {
  const machine = new AppMachine();
  const initial = machine.getInitialState();

  const first = machine.reduce(initial, { 'action': 'pan-left', 'type': 'CAMERA_CONTROL' });
  const second = machine.reduce(first.state, { 'action': 'fit', 'type': 'CAMERA_CONTROL' });

  assert.equal(first.state.cameraCommand?.nonce, 1);
  assert.equal(second.state.cameraCommand?.nonce, 2);
  assert.equal(second.state.cameraCommand?.action, 'fit');
});

// ── FOCUS_POCKET reducer ─────────────────────────────────────────────────────

test('FOCUS_POCKET sets state.graphFocusRequest with incrementing nonce', () => {
  const machine = new AppMachine();
  const initial = machine.getInitialState();
  assert.equal(initial.graphFocusRequest, null);

  const first = machine.reduce(initial, { 'pocketId': 'geo:us:tx:dallas', 'type': 'FOCUS_POCKET' });
  assert.deepEqual(first.state.graphFocusRequest, { 'nonce': 1, 'pocketId': 'geo:us:tx:dallas' });

  const second = machine.reduce(first.state, { 'pocketId': 'geo:us:ca:la', 'type': 'FOCUS_POCKET' });
  assert.deepEqual(second.state.graphFocusRequest, { 'nonce': 2, 'pocketId': 'geo:us:ca:la' });
});

// ── RECHECK_LLM_BACKENDS reducer ─────────────────────────────────────────────

test('RECHECK_LLM_BACKENDS sets state.llmBackendCommand with nonce=1 on first dispatch', () => {
  const machine = new AppMachine();
  const initial = machine.getInitialState();
  assert.equal(initial.llmBackendCommand, null);

  const { state } = machine.reduce(initial, { 'type': 'RECHECK_LLM_BACKENDS' });

  assert.deepEqual(state.llmBackendCommand, { 'kind': 'recheck', 'nonce': 1 });
});

test('RECHECK_LLM_BACKENDS nonce increments on repeated dispatch, keeping kind recheck', () => {
  const machine = new AppMachine();
  const initial = machine.getInitialState();

  const first = machine.reduce(initial, { 'type': 'RECHECK_LLM_BACKENDS' });
  const second = machine.reduce(first.state, { 'type': 'RECHECK_LLM_BACKENDS' });

  assert.deepEqual(first.state.llmBackendCommand, { 'kind': 'recheck', 'nonce': 1 });
  assert.deepEqual(second.state.llmBackendCommand, { 'kind': 'recheck', 'nonce': 2 });
});

// ── SET_LLM_BACKEND reducer ───────────────────────────────────────────────────

test('SET_LLM_BACKEND sets state.llmBackendCommand with nonce=1 on first dispatch', () => {
  const machine = new AppMachine();
  const initial = machine.getInitialState();

  const { state } = machine.reduce(initial, { 'backend': 'ollama', 'type': 'SET_LLM_BACKEND' });

  assert.deepEqual(state.llmBackendCommand, { 'backend': 'ollama', 'kind': 'set', 'nonce': 1 });
});

test('SET_LLM_BACKEND nonce increments and backend updates on repeated dispatch', () => {
  const machine = new AppMachine();
  const initial = machine.getInitialState();

  const first = machine.reduce(initial, { 'backend': 'ollama', 'type': 'SET_LLM_BACKEND' });
  const second = machine.reduce(first.state, { 'backend': 'anthropic', 'type': 'SET_LLM_BACKEND' });

  assert.deepEqual(first.state.llmBackendCommand, { 'backend': 'ollama', 'kind': 'set', 'nonce': 1 });
  assert.deepEqual(second.state.llmBackendCommand, { 'backend': 'anthropic', 'kind': 'set', 'nonce': 2 });
});

test('SET_LLM_BACKEND and RECHECK_LLM_BACKENDS share the same nonce counter', () => {
  const machine = new AppMachine();
  const initial = machine.getInitialState();

  const first = machine.reduce(initial, { 'backend': 'ollama', 'type': 'SET_LLM_BACKEND' });
  const second = machine.reduce(first.state, { 'type': 'RECHECK_LLM_BACKENDS' });
  const third = machine.reduce(second.state, { 'backend': 'anthropic', 'type': 'SET_LLM_BACKEND' });

  assert.equal(first.state.llmBackendCommand?.nonce, 1);
  assert.equal(second.state.llmBackendCommand?.nonce, 2);
  assert.equal(third.state.llmBackendCommand?.nonce, 3);
  assert.deepEqual(second.state.llmBackendCommand, { 'kind': 'recheck', 'nonce': 2 });
  assert.deepEqual(third.state.llmBackendCommand, { 'backend': 'anthropic', 'kind': 'set', 'nonce': 3 });
});

// ── MyrmActions capability handlers ──────────────────────────────────────────

test('pan-view produces the correct CAMERA_CONTROL event per direction', () => {
  assert.deepEqual(
    MyrmActions.toEvents('pan-view', { 'direction': 'up' }, noopLookup, makeId),
    [{ 'action': 'pan-up', 'type': 'CAMERA_CONTROL' }]
  );
  assert.deepEqual(
    MyrmActions.toEvents('pan-view', { 'direction': 'down' }, noopLookup, makeId),
    [{ 'action': 'pan-down', 'type': 'CAMERA_CONTROL' }]
  );
  assert.deepEqual(
    MyrmActions.toEvents('pan-view', { 'direction': 'left' }, noopLookup, makeId),
    [{ 'action': 'pan-left', 'type': 'CAMERA_CONTROL' }]
  );
  assert.deepEqual(
    MyrmActions.toEvents('pan-view', { 'direction': 'right' }, noopLookup, makeId),
    [{ 'action': 'pan-right', 'type': 'CAMERA_CONTROL' }]
  );
});

test('pan-view with invalid direction produces []', () => {
  assert.deepEqual(MyrmActions.toEvents('pan-view', { 'direction': 'sideways' }, noopLookup, makeId), []);
  assert.deepEqual(MyrmActions.toEvents('pan-view', {}, noopLookup, makeId), []);
});

test('zoom-view produces the correct CAMERA_CONTROL event per direction', () => {
  assert.deepEqual(
    MyrmActions.toEvents('zoom-view', { 'direction': 'in' }, noopLookup, makeId),
    [{ 'action': 'zoom-in', 'type': 'CAMERA_CONTROL' }]
  );
  assert.deepEqual(
    MyrmActions.toEvents('zoom-view', { 'direction': 'out' }, noopLookup, makeId),
    [{ 'action': 'zoom-out', 'type': 'CAMERA_CONTROL' }]
  );
});

test('zoom-view with invalid direction produces []', () => {
  assert.deepEqual(MyrmActions.toEvents('zoom-view', { 'direction': 'north' }, noopLookup, makeId), []);
});

test('fit-view produces a CAMERA_CONTROL fit event unconditionally', () => {
  assert.deepEqual(MyrmActions.toEvents('fit-view', {}, noopLookup, makeId), [{ 'action': 'fit', 'type': 'CAMERA_CONTROL' }]);
});

test('focus-pocket produces a FOCUS_POCKET event with the given pocketId', () => {
  assert.deepEqual(
    MyrmActions.toEvents('focus-pocket', { 'pocketId': 'geo:us:tx:dallas' }, noopLookup, makeId),
    [{ 'pocketId': 'geo:us:tx:dallas', 'type': 'FOCUS_POCKET' }]
  );
});

test('focus-pocket with invalid or missing args produces []', () => {
  assert.deepEqual(MyrmActions.toEvents('focus-pocket', {}, noopLookup, makeId), []);
  assert.deepEqual(MyrmActions.toEvents('focus-pocket', { 'pocketId': 42 }, noopLookup, makeId), []);
  assert.deepEqual(MyrmActions.toEvents('focus-pocket', { 'pocketId': '' }, noopLookup, makeId), []);
});

// ── set-llm-backend / recheck-llm-backends capability handlers ──────────────

test('set-llm-backend produces a SET_LLM_BACKEND event for each valid backend id', () => {
  assert.deepEqual(
    MyrmActions.toEvents('set-llm-backend', { 'backend': 'ollama' }, noopLookup, makeId),
    [{ 'backend': 'ollama', 'type': 'SET_LLM_BACKEND' }]
  );
  assert.deepEqual(
    MyrmActions.toEvents('set-llm-backend', { 'backend': 'anthropic' }, noopLookup, makeId),
    [{ 'backend': 'anthropic', 'type': 'SET_LLM_BACKEND' }]
  );
  assert.deepEqual(
    MyrmActions.toEvents('set-llm-backend', { 'backend': 'none' }, noopLookup, makeId),
    [{ 'backend': 'none', 'type': 'SET_LLM_BACKEND' }]
  );
});

test('set-llm-backend with an invalid or missing backend produces []', () => {
  assert.deepEqual(MyrmActions.toEvents('set-llm-backend', { 'backend': 'chatgpt' }, noopLookup, makeId), []);
  assert.deepEqual(MyrmActions.toEvents('set-llm-backend', {}, noopLookup, makeId), []);
});

test('recheck-llm-backends produces a RECHECK_LLM_BACKENDS event unconditionally', () => {
  assert.deepEqual(MyrmActions.toEvents('recheck-llm-backends', {}, noopLookup, makeId), [{ 'type': 'RECHECK_LLM_BACKENDS' }]);
});
