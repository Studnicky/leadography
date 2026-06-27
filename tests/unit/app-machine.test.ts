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
import { ConfigEntity } from '../../src/schemas/config/ConfigEntity.js';
import type { Protocol } from '../../src/app/worker/protocol.js';

const m = new AppMachine();

const pocket: Protocol.GeoSegmentMetricsType = {
  'count': 42,
  'daypart': null,
  'device': null,
  'geoType': 'derived',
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
  if (msg.type !== 'query') { assert.fail('expected query type'); }
  assert.equal(msg.queryVariant, 'evidence');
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
  assert.equal(effect.message.type, 'clear');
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
  if (msg.type !== 'set-cap') { assert.fail('expected set-cap type'); }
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
  if (msg.type !== 'retune') { assert.fail('expected retune type'); }
  assert.deepEqual(msg.thresholds, init.thresholds);
  assert.deepEqual(msg.weights, init.weights);
});

test('GENERATE_INGEST: sets stage.phase to loading', () => {
  const init = m.getInitialState();
  const result = m.reduce(init, { 'type': 'GENERATE_INGEST' });
  assert.equal(result.state.stage.phase, 'loading');
  assert.equal(result.state.variant, 'ingesting');
});

test('LOAD_PROGRESS: updates stage.loadProgress with processed and total', () => {
  const init = m.getInitialState();
  const result = m.reduce(init, { 'processed': 5_000, 'total': 12_000, 'type': 'LOAD_PROGRESS' });
  assert.equal(result.effects.length, 0);
  assert.ok(result.state.stage.loadProgress !== null);
  if (result.state.stage.loadProgress === null) { assert.fail('loadProgress should not be null'); }
  assert.equal(result.state.stage.loadProgress.processed, 5_000);
  assert.equal(result.state.stage.loadProgress.total, 12_000);
});

test('LOAD_COMPLETE: advances stage.phase to reifying and clears loadProgress', () => {
  const init = m.getInitialState();
  const afterProgress = m.reduce(init, { 'processed': 12_000, 'total': 12_000, 'type': 'LOAD_PROGRESS' });
  const result = m.reduce(afterProgress.state, { 'recordCount': 11_800, 'sampleCount': 10_000, 'type': 'LOAD_COMPLETE' });
  assert.equal(result.effects.length, 0);
  assert.equal(result.state.stage.phase, 'reifying');
  assert.equal(result.state.stage.loadProgress, null);
});

test('REIFY_PROGRESS: updates stage.reifyProgress', () => {
  const init = m.getInitialState();
  const result = m.reduce(init, { 'processed': 4, 'total': 8, 'type': 'REIFY_PROGRESS' });
  assert.equal(result.effects.length, 0);
  assert.ok(result.state.stage.reifyProgress !== null);
  if (result.state.stage.reifyProgress === null) { assert.fail('reifyProgress should not be null'); }
  assert.equal(result.state.stage.reifyProgress.processed, 4);
  assert.equal(result.state.stage.reifyProgress.total, 8);
});

test('REIFY_COMPLETE: advances stage.phase to embedding and clears reifyProgress', () => {
  const init = m.getInitialState();
  const afterProgress = m.reduce(init, { 'processed': 8, 'total': 8, 'type': 'REIFY_PROGRESS' });
  const result = m.reduce(afterProgress.state, { 'entityCount': 800, 'quadCount': 4_000, 'type': 'REIFY_COMPLETE' });
  assert.equal(result.effects.length, 0);
  assert.equal(result.state.stage.phase, 'embedding');
  assert.equal(result.state.stage.reifyProgress, null);
});

test('EMBED_COMPLETE: advances stage.phase to ready and clears embedProgress', () => {
  const init = m.getInitialState();
  const afterProgress = m.reduce(init, { 'processed': 800, 'total': 800, 'type': 'EMBED_PROGRESS' });
  const result = m.reduce(afterProgress.state, { 'type': 'EMBED_COMPLETE', 'vectorCount': 800 });
  assert.equal(result.effects.length, 0);
  assert.equal(result.state.stage.phase, 'ready');
  assert.equal(result.state.stage.embedProgress, null);
});

test('CLEARED: resets stage to idle', () => {
  const init = m.getInitialState();
  const afterEmbed = m.reduce(init, { 'type': 'EMBED_COMPLETE', 'vectorCount': 100 });
  const result = m.reduce(afterEmbed.state, { 'type': 'CLEARED' });
  assert.equal(result.state.stage.phase, 'idle');
  assert.equal(result.state.stage.loadProgress, null);
  assert.equal(result.state.stage.reifyProgress, null);
  assert.equal(result.state.stage.embedProgress, null);
});

// ── SET_CONFIG tests ────────────────────────────────────────────────────────

test('initial state: config is CONFIG_DEFAULTS', () => {
  const init = m.getInitialState();
  assert.deepEqual(init.config, ConfigEntity.CONFIG_DEFAULTS);
});

test('SET_CONFIG: patches config, keeps unaffected groups unchanged, emits set-config sendWorker effect', () => {
  const init = m.getInitialState();
  const result = m.reduce(init, {
    'config': { 'tierThresholds': { 'scaleFloor': 0.8 } },
    'type': 'SET_CONFIG'
  });

  // tierThresholds.scaleFloor updated, rest of tierThresholds unchanged
  assert.equal(result.state.config.tierThresholds.scaleFloor, 0.8);
  assert.equal(result.state.config.tierThresholds.poisonFloor, ConfigEntity.CONFIG_DEFAULTS.tierThresholds.poisonFloor);
  assert.equal(result.state.config.tierThresholds.watchFloor, ConfigEntity.CONFIG_DEFAULTS.tierThresholds.watchFloor);

  // Unpatched groups are preserved
  assert.deepEqual(result.state.config.scoringWeights, ConfigEntity.CONFIG_DEFAULTS.scoringWeights);
  assert.deepEqual(result.state.config.identity, ConfigEntity.CONFIG_DEFAULTS.identity);

  // Convenience sub-views kept in sync
  assert.equal(result.state.thresholds.scaleFloor, 0.8);
  assert.deepEqual(result.state.weights, ConfigEntity.CONFIG_DEFAULTS.scoringWeights);

  // Effect: one sendWorker effect carrying the full merged config
  assert.equal(result.effects.length, 1);
  const effect = result.effects[0];
  if (effect === undefined) { assert.fail('no effect'); }
  assert.equal(effect.variant, 'sendWorker');
  if (effect.variant !== 'sendWorker') { assert.fail('expected sendWorker'); }
  const msg = effect.message;
  if (msg.type !== 'set-config') { assert.fail(`expected set-config, got ${msg.type}`); }
  assert.equal(msg.config.tierThresholds.scaleFloor, 0.8);
});

test('SET_CONFIG: patching scoringWeights updates config.scoringWeights and weights sub-view', () => {
  const init = m.getInitialState();
  const result = m.reduce(init, {
    'config': { 'scoringWeights': { 'geo': 0.5 } },
    'type': 'SET_CONFIG'
  });

  assert.equal(result.state.config.scoringWeights.geo, 0.5);
  // Other weight dimensions preserved
  assert.equal(result.state.config.scoringWeights.source, ConfigEntity.CONFIG_DEFAULTS.scoringWeights.source);
  // Convenience view in sync
  assert.equal(result.state.weights.geo, 0.5);
});

test('SET_CONFIG: multiple sequential patches accumulate', () => {
  const init = m.getInitialState();
  const after1 = m.reduce(init, {
    'config': { 'tierThresholds': { 'scaleFloor': 0.8 } },
    'type': 'SET_CONFIG'
  });
  const after2 = m.reduce(after1.state, {
    'config': { 'tierThresholds': { 'poisonFloor': 0.2 } },
    'type': 'SET_CONFIG'
  });

  assert.equal(after2.state.config.tierThresholds.scaleFloor, 0.8);
  assert.equal(after2.state.config.tierThresholds.poisonFloor, 0.2);
  assert.equal(after2.state.config.tierThresholds.watchFloor, ConfigEntity.CONFIG_DEFAULTS.tierThresholds.watchFloor);
});

test('SET_CONFIG: empty patch leaves state and config unchanged, still emits effect', () => {
  const init = m.getInitialState();
  const result = m.reduce(init, { 'config': {}, 'type': 'SET_CONFIG' });
  assert.deepEqual(result.state.config, ConfigEntity.CONFIG_DEFAULTS);
  assert.equal(result.effects.length, 1);
});

test('SET_THRESHOLDS: keeps config.tierThresholds in sync', () => {
  const init = m.getInitialState();
  const thresholds = { 'poisonFloor': 0.15, 'scaleFloor': 0.85, 'watchFloor': 0.55 };
  const result = m.reduce(init, { 'thresholds': thresholds, 'type': 'SET_THRESHOLDS' });
  assert.deepEqual(result.state.config.tierThresholds, thresholds);
  // Other config groups untouched
  assert.deepEqual(result.state.config.scoringWeights, ConfigEntity.CONFIG_DEFAULTS.scoringWeights);
});

test('SET_WEIGHTS: keeps config.scoringWeights in sync', () => {
  const init = m.getInitialState();
  const weights: Protocol.DimensionWeightsType = { 'device': 0.2, 'geo': 0.4, 'offer': 0.1, 'page': 0.1, 'source': 0.1, 'time': 0.1 };
  const result = m.reduce(init, { 'type': 'SET_WEIGHTS', 'weights': weights });
  assert.deepEqual(result.state.config.scoringWeights, weights);
  // Other config groups untouched
  assert.deepEqual(result.state.config.tierThresholds, ConfigEntity.CONFIG_DEFAULTS.tierThresholds);
});

test('CLEARED: preserves config across clear', () => {
  const init = m.getInitialState();
  const afterConfig = m.reduce(init, {
    'config': { 'tierThresholds': { 'scaleFloor': 0.9 } },
    'type': 'SET_CONFIG'
  });
  const result = m.reduce(afterConfig.state, { 'type': 'CLEARED' });
  assert.equal(result.state.config.tierThresholds.scaleFloor, 0.9);
  assert.equal(result.state.pockets.size, 0);
});
