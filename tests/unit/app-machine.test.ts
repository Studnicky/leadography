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
import type { Anomaly } from '../../src/alerts/Anomaly.js';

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

test('RETUNE: emits retune worker message with current signals and thresholds', () => {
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
  assert.deepEqual(msg.signals, init.config.signals);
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
  assert.deepEqual(result.state.config.signals, ConfigEntity.CONFIG_DEFAULTS.signals);
  assert.deepEqual(result.state.config.identity, ConfigEntity.CONFIG_DEFAULTS.identity);

  // Convenience sub-view kept in sync
  assert.equal(result.state.thresholds.scaleFloor, 0.8);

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

test('SET_CONFIG: patching signals.validity weight updates config.signals', () => {
  const init = m.getInitialState();
  const newSignals = {
    ...ConfigEntity.CONFIG_DEFAULTS.signals,
    'validity': { 'enabled': true, 'weight': 0.5 }
  };
  const result = m.reduce(init, {
    'config': { 'signals': newSignals },
    'type': 'SET_CONFIG'
  });

  assert.equal(result.state.config.signals.validity.weight, 0.5);
  // Other signal dimensions preserved
  assert.equal(result.state.config.signals.monetization.weight, ConfigEntity.CONFIG_DEFAULTS.signals.monetization.weight);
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
  assert.deepEqual(result.state.config.signals, ConfigEntity.CONFIG_DEFAULTS.signals);
});

test('FLY_TO: sets cameraTarget to the given lat/lng/zoom', () => {
  const init = m.getInitialState();
  const result = m.reduce(init, { 'lat': 37.77, 'lng': -122.41, 'type': 'FLY_TO', 'zoom': 10 });
  assert.equal(result.effects.length, 0);
  assert.ok(result.state.cameraTarget !== null);
  if (result.state.cameraTarget === null) { assert.fail('cameraTarget should not be null'); }
  assert.equal(result.state.cameraTarget.lat, 37.77);
  assert.equal(result.state.cameraTarget.lng, -122.41);
  assert.equal(result.state.cameraTarget.zoom, 10);
});

test('CLEARED: resets cameraTarget to null', () => {
  const init = m.getInitialState();
  const afterFlyTo = m.reduce(init, { 'lat': 37.77, 'lng': -122.41, 'type': 'FLY_TO', 'zoom': 10 });
  const result = m.reduce(afterFlyTo.state, { 'type': 'CLEARED' });
  assert.equal(result.state.cameraTarget, null);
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

test('REQUEST_TRIPS: sets tripsPending true, tripsVisible true, emits trips:query effect', () => {
  const init = m.getInitialState();
  const result = m.reduce(init, { 'queryId': 'tq1', 'type': 'REQUEST_TRIPS' });
  assert.equal(result.state.tripsPending, true);
  assert.equal(result.state.tripsVisible, true);
  assert.equal(result.effects.length, 1);
  const effect = result.effects[0];
  assert.ok(effect !== undefined && effect.variant === 'sendWorker');
  if (effect !== undefined && effect.variant === 'sendWorker') {
    assert.equal(effect.message.type, 'trips:query');
  }
});

test('TRIPS_RESULT: stores trips, clears tripsPending', () => {
  const init = m.getInitialState();
  const withPending = m.reduce(init, { 'queryId': 'tq1', 'type': 'REQUEST_TRIPS' }).state;
  const trip: Protocol.TripPathType = {
    'endMs': 2000,
    'fromLat': 33.4,
    'fromLng': -112.0,
    'startMs': 1000,
    'toLat': 34.0,
    'toLng': -111.0
  };
  const result = m.reduce(withPending, { 'degenerateCount': 0, 'queryId': 'tq1', 'trips': [trip], 'type': 'TRIPS_RESULT' });
  assert.equal(result.state.trips.length, 1);
  assert.equal(result.state.tripsPending, false);
  assert.equal(result.state.tripsVisible, true);
});

test('SET_TRIPS_VISIBLE false: hides trips, keeps trip data', () => {
  const init = m.getInitialState();
  const withTrips = { ...init, 'trips': [{ 'endMs': 2000, 'fromLat': 33.4, 'fromLng': -112.0, 'startMs': 1000, 'toLat': 34.0, 'toLng': -111.0 }], 'tripsVisible': true };
  const result = m.reduce(withTrips, { 'type': 'SET_TRIPS_VISIBLE', 'visible': false });
  assert.equal(result.state.tripsVisible, false);
  assert.equal(result.state.trips.length, 1);
});

test('CLEARED: resets trips and tripsVisible', () => {
  const init = m.getInitialState();
  const withTrips = { ...init, 'trips': [{ 'endMs': 2000, 'fromLat': 33.4, 'fromLng': -112.0, 'startMs': 1000, 'toLat': 34.0, 'toLng': -111.0 }], 'tripsVisible': true };
  const result = m.reduce(withTrips, { 'type': 'CLEARED' });
  assert.equal(result.state.trips.length, 0);
  assert.equal(result.state.tripsVisible, false);
  assert.equal(result.state.tripsPending, false);
});

// ── Timeline & playback reducer tests ─────────────────────────────────────

const timelineRange = { 'maxMs': 1_000_000, 'minMs': 0 };
const sampleBuckets: Protocol.TimelineBucketType[] = [
  { 'centroids': [{ 'lat': 10, 'lng': 20, 'magnitude': 3, 'pocketId': 'gh4x', 'tier': 'scale' }], 'tMs': 500_000 }
];

test('REQUEST_TIMELINE: emits timeline:query sendWorker effect', () => {
  const init = m.getInitialState();
  const result = m.reduce(init, { 'queryId': 'tl1', 'type': 'REQUEST_TIMELINE' });
  assert.equal(result.effects.length, 1);
  const effect = result.effects[0];
  assert.ok(effect !== undefined && effect.variant === 'sendWorker');
  if (effect !== undefined && effect.variant === 'sendWorker') {
    assert.equal(effect.message.type, 'timeline:query');
  }
});

test('TIMELINE_RESULT: stores timeline, sets playCursorMs to range.minMs, playState paused', () => {
  const init = m.getInitialState();
  const result = m.reduce(init, { 'buckets': sampleBuckets, 'queryId': 'tl1', 'range': timelineRange, 'type': 'TIMELINE_RESULT' });
  assert.ok(result.state.timeline !== null);
  if (result.state.timeline === null) { assert.fail('timeline should not be null'); }
  assert.equal(result.state.timeline.range.minMs, 0);
  assert.equal(result.state.timeline.range.maxMs, 1_000_000);
  assert.equal(result.state.timeline.buckets.length, 1);
  assert.equal(result.state.playCursorMs, 0);
  assert.equal(result.state.playState, 'paused');
});

test('PLAY: sets playState to playing', () => {
  const init = m.getInitialState();
  const afterTimeline = m.reduce(init, { 'buckets': sampleBuckets, 'queryId': 'tl1', 'range': timelineRange, 'type': 'TIMELINE_RESULT' });
  const result = m.reduce(afterTimeline.state, { 'type': 'PLAY' });
  assert.equal(result.state.playState, 'playing');
  assert.equal(result.effects.length, 0);
});

test('PAUSE: sets playState to paused', () => {
  const init = m.getInitialState();
  const afterTimeline = m.reduce(init, { 'buckets': sampleBuckets, 'queryId': 'tl1', 'range': timelineRange, 'type': 'TIMELINE_RESULT' });
  const afterPlay = m.reduce(afterTimeline.state, { 'type': 'PLAY' });
  const result = m.reduce(afterPlay.state, { 'type': 'PAUSE' });
  assert.equal(result.state.playState, 'paused');
  assert.equal(result.effects.length, 0);
});

test('SEEK: sets playCursorMs', () => {
  const init = m.getInitialState();
  const result = m.reduce(init, { 'cursorMs': 42000, 'type': 'SEEK' });
  assert.equal(result.state.playCursorMs, 42_000);
  assert.equal(result.effects.length, 0);
});

test('STOP_PLAYBACK: sets playState idle, cursor to range.minMs', () => {
  const init = m.getInitialState();
  const afterTimeline = m.reduce(init, { 'buckets': sampleBuckets, 'queryId': 'tl1', 'range': timelineRange, 'type': 'TIMELINE_RESULT' });
  const afterPlay = m.reduce(afterTimeline.state, { 'type': 'PLAY' });
  const afterSeek = m.reduce(afterPlay.state, { 'cursorMs': 500_000, 'type': 'SEEK' });
  const result = m.reduce(afterSeek.state, { 'type': 'STOP_PLAYBACK' });
  assert.equal(result.state.playState, 'idle');
  assert.equal(result.state.playCursorMs, 0);
  assert.equal(result.effects.length, 0);
});

test('DRILLDOWN_MAP_RESULT: sets drilldownMapScope', () => {
  const init = m.getInitialState();
  const points: Protocol.MapPointType[] = [{ 'lat': 40.7, 'lng': -74.0, 'magnitude': undefined, 'tier': undefined }];
  const result = m.reduce(init, { 'points': points, 'queryId': 'q1', 'type': 'DRILLDOWN_MAP_RESULT' });
  assert.ok(result.state.drilldownMapScope !== null);
  if (result.state.drilldownMapScope === null) { assert.fail('drilldownMapScope should not be null'); }
  assert.equal(result.state.drilldownMapScope.points.length, 1);
  assert.equal(result.state.drilldownMapScope.points[0]?.lat, 40.7);
});

test('CLOSE_DRILLDOWN: nulls drilldownMapScope, pocketId, tree', () => {
  const init = m.getInitialState();
  const withScope = m.reduce(init, { 'points': [{ 'lat': 1, 'lng': 2, 'magnitude': undefined, 'tier': undefined }], 'queryId': 'q1', 'type': 'DRILLDOWN_MAP_RESULT' });
  const result = m.reduce(withScope.state, { 'type': 'CLOSE_DRILLDOWN' });
  assert.equal(result.state.drilldownMapScope, null);
  assert.equal(result.state.drilldownPocketId, null);
  assert.equal(result.state.drilldownTree, null);
  assert.equal(result.effects.length, 0);
});

test('CLEARED: resets timeline, playState, playCursorMs, drilldownMapScope', () => {
  const init = m.getInitialState();
  const afterTimeline = m.reduce(init, { 'buckets': sampleBuckets, 'queryId': 'tl1', 'range': timelineRange, 'type': 'TIMELINE_RESULT' });
  const afterPlay = m.reduce(afterTimeline.state, { 'type': 'PLAY' });
  const afterScope = m.reduce(afterPlay.state, { 'points': [{ 'lat': 1, 'lng': 2, 'magnitude': undefined, 'tier': undefined }], 'queryId': 'q1', 'type': 'DRILLDOWN_MAP_RESULT' });
  const result = m.reduce(afterScope.state, { 'type': 'CLEARED' });
  assert.equal(result.state.timeline, null);
  assert.equal(result.state.playState, 'idle');
  assert.equal(result.state.playCursorMs, 0);
  assert.equal(result.state.drilldownMapScope, null);
});

// ── Anomaly + experiment wiring ───────────────────────────────────────────────

const sampleAnomaly: Anomaly.Type = {
  'category': 'signal-outlier',
  'metric': 'contamination',
  'observedValue': 0.95,
  'pocketId': 'pk-outlier',
  'populationMean': 0.11,
  'populationStdDev': 0.01,
  'reason': 'contamination value 0.9500 is 8.40σ above cohort mean 0.1100 (σ=0.0100)',
  'severity': 'critical',
  'zScore': 8.4
};

test('ANOMALIES_DETECTED: stores anomalies on state, no effects', () => {
  const init = m.getInitialState();
  assert.deepEqual(init.anomalies, []);
  const result = m.reduce(init, { 'anomalies': [sampleAnomaly], 'type': 'ANOMALIES_DETECTED' });
  assert.equal(result.state.anomalies.length, 1);
  assert.equal(result.state.anomalies[0]?.pocketId, 'pk-outlier');
  assert.equal(result.effects.length, 0);
});

test('CLEARED: resets anomalies, experimentPending, experimentResult', () => {
  const init = m.getInitialState();
  const withAnomalies = m.reduce(init, { 'anomalies': [sampleAnomaly], 'type': 'ANOMALIES_DETECTED' });
  const withPending = m.reduce(withAnomalies.state, { 'analysis': 'holdout', 'params': {}, 'queryId': 'e1', 'type': 'RUN_EXPERIMENT' });
  const withResult = m.reduce(withPending.state, { 'analysis': 'holdout', 'queryId': 'e1', 'rows': [{ 'pocketId': 'pk1' }], 'type': 'EXPERIMENT_RESULT' });
  assert.equal(withResult.state.anomalies.length, 1);
  assert.ok(withResult.state.experimentResult !== null);
  const result = m.reduce(withResult.state, { 'type': 'CLEARED' });
  assert.deepEqual(result.state.anomalies, []);
  assert.equal(result.state.experimentPending, null);
  assert.equal(result.state.experimentResult, null);
});

for (const analysis of ['holdout', 'creative', 'landing'] as const) {
  test(`RUN_EXPERIMENT(${analysis}): emits sendWorker experiment:query and sets experimentPending`, () => {
    const init = m.getInitialState();
    const result = m.reduce(init, { 'analysis': analysis, 'params': {}, 'queryId': `q-${analysis}`, 'type': 'RUN_EXPERIMENT' });
    assert.equal(result.state.experimentPending, analysis);
    assert.equal(result.effects.length, 1);
    const effect = result.effects[0];
    if (effect === undefined || effect.variant !== 'sendWorker') { assert.fail('expected sendWorker effect'); }
    const msg = effect.message;
    if (msg.type !== 'experiment:query') { assert.fail('expected experiment:query message'); }
    assert.equal(msg.analysis, analysis);
    assert.equal(msg.queryId, `q-${analysis}`);
  });
}

test('EXPERIMENT_RESULT: stores rows + analysis and clears experimentPending', () => {
  const init = m.getInitialState();
  const pending = m.reduce(init, { 'analysis': 'creative', 'params': {}, 'queryId': 'c1', 'type': 'RUN_EXPERIMENT' });
  assert.equal(pending.state.experimentPending, 'creative');
  const rows: Protocol.ExperimentRowType[] = [{ 'dimension': 'facebook', 'lift': 0.42 }];
  const result = m.reduce(pending.state, { 'analysis': 'creative', 'queryId': 'c1', 'rows': rows, 'type': 'EXPERIMENT_RESULT' });
  assert.equal(result.state.experimentPending, null);
  assert.ok(result.state.experimentResult !== null);
  if (result.state.experimentResult === null) { assert.fail('experimentResult should not be null'); }
  assert.equal(result.state.experimentResult.analysis, 'creative');
  assert.equal(result.state.experimentResult.rows.length, 1);
  assert.equal(result.state.experimentResult.rows[0]?.['dimension'], 'facebook');
  assert.equal(result.effects.length, 0);
});

const evidencePayload: Protocol.EvidencePayloadType = {
  'confidence': 0.8,
  'inputs': { 'validity': 0.7 },
  'lat': 39.5,
  'lng': -98.3,
  'pocketId': 'pk1',
  'sampleSize': 120,
  'thresholdCrossed': 'scale',
  'tier': 'scale'
};

test('EVIDENCE_RESULT (loaded): emits composeNarrative effect carrying the evidence', () => {
  const init = m.getInitialState();
  const result = m.reduce(init, { 'payload': evidencePayload, 'queryId': 'q1', 'type': 'EVIDENCE_RESULT' });
  assert.equal(result.state.evidence.status, 'loaded');
  const effect = result.effects.find((e) => {return e.variant === 'composeNarrative';});
  assert.ok(effect !== undefined, 'composeNarrative effect emitted on evidence load');
});

test('EVIDENCE_RESULT (null payload): no composeNarrative effect, narrative cleared', () => {
  const init = m.getInitialState();
  const result = m.reduce(init, { 'payload': null, 'queryId': 'q1', 'type': 'EVIDENCE_RESULT' });
  assert.equal(result.state.narrative, null);
  assert.equal(result.effects.find((e) => {return e.variant === 'composeNarrative';}), undefined);
});

test('NARRATIVE_RESULT: stores the composed narrative', () => {
  const init = m.getInitialState();
  const result = m.reduce(init, { 'narrative': 'Scale pocket: strong validity.', 'type': 'NARRATIVE_RESULT' });
  assert.equal(result.state.narrative, 'Scale pocket: strong validity.');
  assert.equal(result.effects.length, 0);
});

const anomaly = (pocketId: string, severity: Anomaly.Type['severity']): Anomaly.Type => {return {
  'category': 'composite-outlier',
  'metric': 'trafficQuality',
  'observedValue': 0.9,
  'pocketId': pocketId,
  'populationMean': 0.4,
  'populationStdDev': 0.1,
  'reason': 'outlier',
  'severity': severity,
  'zScore': 4.0
};};

test('ANOMALIES_DETECTED: severe anomalies push a toast (no external delivery)', () => {
  const init = m.getInitialState();
  const result = m.reduce(init, { 'anomalies': [anomaly('p1', 'critical'), anomaly('p2', 'high')], 'type': 'ANOMALIES_DETECTED' });
  assert.equal(result.state.anomalies.length, 2);
  assert.equal(result.state.toasts.length, 1);
  assert.equal(result.state.toasts[0]?.severity, 'critical');
  assert.ok(result.state.toasts[0]?.message.includes('1 critical'));
  assert.equal(result.state.toastSeq, 1);
});

test('ANOMALIES_DETECTED: only-medium anomalies produce no toast', () => {
  const init = m.getInitialState();
  const result = m.reduce(init, { 'anomalies': [anomaly('p1', 'medium')], 'type': 'ANOMALIES_DETECTED' });
  assert.equal(result.state.anomalies.length, 1);
  assert.equal(result.state.toasts.length, 0);
});

test('DISMISS_TOAST: removes the toast by id', () => {
  const init = m.getInitialState();
  const withToast = m.reduce(init, { 'anomalies': [anomaly('p1', 'critical')], 'type': 'ANOMALIES_DETECTED' }).state;
  const id = withToast.toasts[0]?.id ?? -1;
  const result = m.reduce(withToast, { 'id': id, 'type': 'DISMISS_TOAST' });
  assert.equal(result.state.toasts.length, 0);
});

// ── RUN_DRILLDOWN drilldownConfig threading ────────────────────────────────────

test('RUN_DRILLDOWN → effect carries the required drilldownConfig verbatim (one way, no groupBy shorthand)', () => {
  const init = m.getInitialState();
  const config: Protocol.DrilldownQueryMsgType['drilldownConfig'] = {
    'maxDepth': 2,
    'minGroupSize': 5,
    'propertyPriority': ['platform', 'offerId']
  };
  const result = m.reduce(init, {
    'drilldownConfig': config,
    'pocketId': 'pk1',
    'queryId': 'qd2',
    'type': 'RUN_DRILLDOWN'
  });
  assert.equal(result.effects.length, 1);
  const effect = result.effects[0];
  if (effect === undefined) { assert.fail('no effect'); }
  assert.equal(effect.variant, 'sendWorker');
  if (effect.variant !== 'sendWorker') { assert.fail('expected sendWorker'); }
  const msg = effect.message;
  if (msg.type !== 'query') { assert.fail('expected query type'); }
  if (msg.queryVariant !== 'drilldown') { assert.fail('expected drilldown variant'); }
  assert.equal(msg.pocketId, 'pk1');
  assert.deepEqual(msg.drilldownConfig, config);
});
