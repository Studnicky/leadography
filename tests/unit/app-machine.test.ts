/**
 * app-machine.test.ts — behavioural tests for the AppMachine reducer.
 *
 * Pure FSM tests: no React, no DOM. Each test exercises one event type against
 * the initial state and asserts on state + effects.
 *
 * Run: npx tsx --test tests/unit/app-machine.test.ts
 */

import assert from 'node:assert/strict';
import { test } from 'node:test';

import { AppMachine } from '../../src/app/machine/AppMachine.js';
import type { Protocol } from '../../src/app/worker/protocol.js';

const m = new AppMachine();

const pocket: Protocol.GeoSegmentMetricsType = {
  'count': 42,
  'daypart': null,
  'device': null,
  'geoKind': 'derived',
  'h3Cell': '8a2a',
  'lat': 39.5,
  'lng': -98.3,
  'offer': null,
  'page': null,
  'pocketId': 'pk1',
  'sampleIris': [],
  'score': 0.9,
  'source': null,
  'tier': 'scale'
};

test('determinism: same input yields identical state and effects', () => {
  const init = m.getInitialState();
  const event = { 'pocketId': 'p1', 'queryId': 'q1', 'type': 'SELECT_POCKET' as const };
  const r1 = m.reduce(init, event);
  const r2 = m.reduce(init, event);
  assert.deepEqual(r1.effects, r2.effects);
  assert.equal(r1.state.selectedPocketId, r2.state.selectedPocketId);
});

test('SELECT_POCKET: sets selectedPocketId and emits evidence query effect', () => {
  const init = m.getInitialState();
  const result = m.reduce(init, { 'pocketId': 'p1', 'queryId': 'q1', 'type': 'SELECT_POCKET' });
  assert.equal(result.state.selectedPocketId, 'p1');
  assert.equal(result.effects.length, 1);
  const effect = result.effects[0];
  if (effect === undefined) { assert.fail('no effect'); }
  assert.equal(effect.variant, 'sendWorker');
  if (effect.variant !== 'sendWorker') { assert.fail('expected sendWorker'); }
  const msg = effect.message;
  if (msg.kind !== 'query') { assert.fail('expected query kind'); }
  assert.equal(msg.type, 'evidence');
  assert.equal(msg.pocketId, 'p1');
});

test('GENERATE_DOWNLOAD: emits streamDownload effect', () => {
  const init = m.getInitialState();
  const result = m.reduce(init, { 'type': 'GENERATE_DOWNLOAD' });
  assert.equal(result.effects.length, 1);
  const effect = result.effects[0];
  if (effect === undefined) { assert.fail('no effect'); }
  assert.equal(effect.variant, 'streamDownload');
});

test('AGGREGATE_DELTA: upserts pockets, updates recordCount, flips variant to ready', () => {
  const init = m.getInitialState();
  const result = m.reduce(init, { 'pockets': [pocket], 'type': 'AGGREGATE_DELTA' });
  assert.ok(result.state.pockets.get('pk1') !== undefined);
  assert.equal(result.state.recordCount, 42);
  assert.equal(result.state.variant, 'ready');
});

test('CLEAR: emits sendWorker clear effect', () => {
  const init = m.getInitialState();
  const result = m.reduce(init, { 'type': 'CLEAR' });
  assert.equal(result.effects.length, 1);
  const effect = result.effects[0];
  if (effect === undefined) { assert.fail('no effect'); }
  assert.equal(effect.variant, 'sendWorker');
  if (effect.variant !== 'sendWorker') { assert.fail('expected sendWorker'); }
  assert.equal(effect.message.kind, 'clear');
});

test('CLEARED: resets pockets and rejects, preserves cap and thresholds', () => {
  const init = m.getInitialState();
  const afterAggregate = m.reduce(init, { 'pockets': [pocket], 'type': 'AGGREGATE_DELTA' });
  const result = m.reduce(afterAggregate.state, { 'type': 'CLEARED' });
  assert.equal(result.state.pockets.size, 0);
  assert.equal(result.state.rejects.length, 0);
  assert.equal(result.state.cap, init.cap);
  assert.deepEqual(result.state.thresholds, init.thresholds);
  assert.deepEqual(result.state.weights, init.weights);
});

test('SET_CAP: updates cap and emits set-cap worker message', () => {
  const init = m.getInitialState();
  const result = m.reduce(init, { 'cap': 25000, 'type': 'SET_CAP' });
  assert.equal(result.state.cap, 25000);
  assert.equal(result.effects.length, 1);
  const effect = result.effects[0];
  if (effect === undefined) { assert.fail('no effect'); }
  assert.equal(effect.variant, 'sendWorker');
  if (effect.variant !== 'sendWorker') { assert.fail('expected sendWorker'); }
  const msg = effect.message;
  if (msg.kind !== 'set-cap') { assert.fail('expected set-cap kind'); }
  assert.equal(msg.cap, 25000);
});

test('SET_THRESHOLDS: updates thresholds in state, no effects', () => {
  const init = m.getInitialState();
  const result = m.reduce(init, { 'thresholds': { 'poisonFloor': 0.1, 'scaleFloor': 0.9, 'watchFloor': 0.6 }, 'type': 'SET_THRESHOLDS' });
  assert.equal(result.effects.length, 0);
  assert.equal(result.state.thresholds.scaleFloor, 0.9);
  assert.equal(result.state.thresholds.poisonFloor, 0.1);
});

test('SET_WEIGHTS: updates weights in state, no effects', () => {
  const init = m.getInitialState();
  const result = m.reduce(init, { 'type': 'SET_WEIGHTS', 'weights': { 'device': 0.2, 'geo': 0.4, 'offer': 0.1, 'page': 0.1, 'source': 0.1, 'time': 0.1 } });
  assert.equal(result.effects.length, 0);
  assert.equal(result.state.weights.geo, 0.4);
});

test('RETUNE: emits retune worker message with current thresholds and weights', () => {
  const init = m.getInitialState();
  const result = m.reduce(init, { 'type': 'RETUNE' });
  assert.equal(result.effects.length, 1);
  const effect = result.effects[0];
  if (effect === undefined) { assert.fail('no effect'); }
  assert.equal(effect.variant, 'sendWorker');
  if (effect.variant !== 'sendWorker') { assert.fail('expected sendWorker'); }
  const msg = effect.message;
  if (msg.kind !== 'retune') { assert.fail('expected retune kind'); }
  assert.deepEqual(msg.thresholds, init.thresholds);
  assert.deepEqual(msg.weights, init.weights);
});
