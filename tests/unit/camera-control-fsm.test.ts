/**
 * camera-control-fsm.test.ts — FSM plumbing tests for Myrm-driven camera control
 * (CAMERA_CONTROL, FOCUS_POCKET) and their Myrm capability handlers.
 *
 * Drives the real AppMachine and MyrmActions (no mocks).
 *
 * Run: npx tsx --test tests/unit/camera-control-fsm.test.ts
 */

import assert from 'node:assert/strict';
import { test } from 'node:test';

import { AppMachine } from '../../src/app/machine/AppMachine.js';
import { MyrmActions } from '../../src/myrm/MyrmActions.js';

// ── Helpers ───────────────────────────────────────────────────────────────────

const noopLookup = (_pocketId: string): { 'lat': number; 'lng': number } | null => {return null;};
const makeId = (): string => {return 'q-1';};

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
