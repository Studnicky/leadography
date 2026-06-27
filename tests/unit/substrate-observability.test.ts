/** @module */

import assert from 'node:assert/strict';
import { test } from 'node:test';

import { Logger, MemoryTransport } from '@studnicky/logger';

import type { AppEffectType } from '../../src/app/machine/AppEffect.js';
import type { AppEventType } from '../../src/app/machine/AppEvent.js';
import type { AppStateType } from '../../src/app/machine/AppState.js';
import type { Protocol } from '../../src/app/worker/protocol.js';

import { AppMachine } from '../../src/app/machine/AppMachine.js';
import { LoggingEventBus } from '../../src/app/runtime/LoggingEventBus.js';
import { LoggingInterpreter } from '../../src/app/runtime/LoggingInterpreter.js';
import { ServiceContainer } from '../../src/orchestration/ServiceContainer.js';

// ── Test 1: ServiceContainer.prepareReify threads the logger to TieredGraphStore ─

test('ServiceContainer.prepareReify threads the logger to TieredGraphStore', async () => {
  const memory = MemoryTransport.create();
  const logger = Logger.create({ 'level': 'debug', 'transports': [memory] });
  const container = new ServiceContainer({ 'logger': logger });
  await container.prepareLoad();
  await container.prepareReify();

  const health = await container.services().graphStore.healthCheck();
  assert.equal(health.success, true, 'graphStore.healthCheck() should succeed after prepareReify()');

  const messages = memory.records().map((r) => { return r.data.message; });
  assert.ok(
    messages.some((m) => { return m.includes('prepare-reify'); }),
    `expected prepare-reify log; got: ${messages.slice(0, 5).join(', ')}`
  );

  await container.disposeAll();
});

// ── Test 2: LoggingInterpreter logs fsm transitions via MemoryTransport ──────────

test('LoggingInterpreter logs fsm transitions via MemoryTransport', async () => {
  const memory = MemoryTransport.create();
  const logger = Logger.create({ 'level': 'debug', 'transports': [memory] });

  const pocket: Protocol.GeoSegmentMetricsType = {
    'count': 1,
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

  const machine = new AppMachine();
  const interpreter = LoggingInterpreter.loggingBuilder<AppStateType, AppEventType, AppEffectType>(logger)
    .withMachine(machine)
    .build();

  interpreter.start();
  await interpreter.send({ 'pockets': [pocket], 'type': 'AGGREGATE_DELTA' });
  interpreter.stop();

  const messages = memory.records().map((r) => { return r.data.message; });

  assert.ok(
    messages.some((m) => { return m.includes('fsm start'); }),
    `expected fsm start log; got: ${messages.join(', ')}`
  );
  assert.ok(
    messages.some((m) => { return m.includes('fsm transition'); }),
    `expected fsm transition log; got: ${messages.join(', ')}`
  );
  assert.ok(
    messages.some((m) => { return m.includes('fsm stop'); }),
    `expected fsm stop log; got: ${messages.join(', ')}`
  );
});

// ── Test 3: LoggingEventBus logs publish via MemoryTransport at trace level ──────

test('LoggingEventBus logs bus publish via MemoryTransport (trace level)', async () => {
  const memory = MemoryTransport.create();
  const logger = Logger.create({ 'level': 'trace', 'transports': [memory] });

  type TestMapType = { 'ping': string };
  const bus = new LoggingEventBus<TestMapType>(logger);
  bus.subscribe('ping', (_payload: string) => { /* no-op */ });
  await bus.publish('ping', 'hello');

  const messages = memory.records().map((r) => { return r.data.message; });
  assert.ok(
    messages.some((m) => { return m.includes('bus publish') && m.includes('ping'); }),
    `expected bus publish log; got: ${messages.join(', ')}`
  );
});
