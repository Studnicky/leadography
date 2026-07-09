/**
 * worker-runtime-migration-batch4-e2e.test.ts — Migration Batch 4 proof:
 * retune, set-config, remap now dispatch through
 * `WorkerMachine`/`WorkerRuntime` instead of worker.ts's if-chain calling
 * their old handlers directly.
 *
 * `retune`/`set-config` are *bridge* migrations (see `WorkerEffectType.ts`'s
 * module doc): each reducer only decides the effect runs; the effect
 * handler delegates to the exact same unmodified `Retune.handle`/
 * `SetConfig.handle`, which both call the still-real `Recalc.fromConfig`.
 *
 * `remap` is different — its old handler (`Remap.handle`) was already a
 * genuine terminal no-op (a full re-ingest needs the original `File`, which
 * the worker never retains), so its reducer reproduces that behavior
 * directly rather than bridging to a class that would have done nothing.
 * `Remap` is deleted as dead code.
 *
 * Three layers, matching this repo's E2E-only, no-mock style and the prior
 * batch test files' pattern:
 *   1. `WorkerMachine.reduce` — pure reducer output for all 3 event types.
 *   2. A standalone `WorkerRuntime` with fake bridge dependencies — proves
 *      `retune`/`set-config` call the right injected dependency with the
 *      exact original message, and proves `remap` calls NO dependency at
 *      all (every dependency is a throwing stub).
 *   3. The REAL worker.ts dispatcher, driven through
 *      `tests/support/inProcessWorker.ts`'s in-process transport — proves
 *      the actual live-wire swap works end to end, including a real-ingest
 *      proof for `retune` (untested elsewhere; `set-config`'s equivalent
 *      real-ingest recalc path is already covered by the existing, untouched
 *      `tests/e2e/recalc-repost-e2e.test.ts`, re-run here for confirmation
 *      rather than duplicated).
 *
 * Run: npx tsx --test tests/e2e/worker-runtime-migration-batch4-e2e.test.ts
 */

import assert from 'node:assert/strict';
import { test } from 'node:test';

import type { Protocol } from '../../src/app/worker/protocol.js';
import type { WorkerInitialState as WorkerInitialStateType } from '../../src/orchestration/machine/WorkerInitialState.js';
import type { WorkerMachine as WorkerMachineType } from '../../src/orchestration/machine/WorkerMachine.js';
import type { WorkerRuntime as WorkerRuntimeType } from '../../src/orchestration/runtime/WorkerRuntime.js';
import type { WorkerTransportInterface } from '../../src/app/runtime/WorkerTransport.js';

import { bootWorker, buildInProcessTransport, ingestBundle, sendClear } from '../support/inProcessWorker.js';
import { makeWorkerRuntimeDependencies } from '../support/workerRuntimeTestFakes.js';

await bootWorker();
const { WorkerInitialState }: { 'WorkerInitialState': typeof WorkerInitialStateType } =
  await import('../../src/orchestration/machine/WorkerInitialState.js');
const { WorkerMachine }: { 'WorkerMachine': typeof WorkerMachineType } =
  await import('../../src/orchestration/machine/WorkerMachine.js');
const { WorkerRuntime }: { 'WorkerRuntime': typeof WorkerRuntimeType } =
  await import('../../src/orchestration/runtime/WorkerRuntime.js');
const { ConfigEntity } = await import('../../src/schemas/config/ConfigEntity.js');

// ── Layer 1: pure reducer output ────────────────────────────────────────────

test('WorkerMachine.reduce: retune emits retune effect carrying the exact original message, state unchanged', () => {
  const machine = new WorkerMachine();
  const state = WorkerInitialState.make();
  const event: Protocol.RetuneMsgType = {
    'signals': ConfigEntity.CONFIG_DEFAULTS.signals,
    'thresholds': ConfigEntity.CONFIG_DEFAULTS.tierThresholds,
    'type': 'retune'
  };
  const step = machine.reduce(state, event);

  assert.equal(step.state, state);
  assert.deepEqual(step.effects, [{ 'message': event, 'variant': 'retune' }]);
});

test('WorkerMachine.reduce: set-config emits setConfig effect carrying the exact original message, state unchanged', () => {
  const machine = new WorkerMachine();
  const state = WorkerInitialState.make();
  const event: Protocol.SetConfigMsgType = { 'config': ConfigEntity.CONFIG_DEFAULTS, 'type': 'set-config' };
  const step = machine.reduce(state, event);

  assert.equal(step.state, state);
  assert.deepEqual(step.effects, [{ 'message': event, 'variant': 'setConfig' }]);
});

test('WorkerMachine.reduce: remap is a genuine no-op — no effects, state unchanged (matches the deleted Remap.handle exactly)', () => {
  const machine = new WorkerMachine();
  const state = WorkerInitialState.make();
  const event: Protocol.RemapMsgType = { 'mapping': { 'col_a': 'urn:leadography:predicate:example' }, 'type': 'remap', 'uploadId': 'upload-1' };
  const step = machine.reduce(state, event);

  assert.equal(step.state, state);
  assert.deepEqual(step.effects, []);
});

// ── Layer 2: WorkerRuntime with fake bridge dependencies ───────────────────

test('WorkerRuntime: retune and set-config call their injected bridges with the exact original message', async () => {
  let receivedRetune: unknown = null;
  let receivedSetConfig: unknown = null;
  const runtime = new WorkerRuntime(makeWorkerRuntimeDependencies({
    'runRetune': async (message) => { receivedRetune = message; },
    'runSetConfig': async (message) => { receivedSetConfig = message; }
  }));
  runtime.start();

  const retuneEvent: Protocol.RetuneMsgType = {
    'signals': ConfigEntity.CONFIG_DEFAULTS.signals,
    'thresholds': ConfigEntity.CONFIG_DEFAULTS.tierThresholds,
    'type': 'retune'
  };
  await runtime.dispatch(retuneEvent);
  assert.deepEqual(receivedRetune, retuneEvent);

  const setConfigEvent: Protocol.SetConfigMsgType = { 'config': ConfigEntity.CONFIG_DEFAULTS, 'type': 'set-config' };
  await runtime.dispatch(setConfigEvent);
  assert.deepEqual(receivedSetConfig, setConfigEvent);

  runtime.stop();
});

test('WorkerRuntime: remap dispatch calls none of the injected dependencies (every dependency is a throwing stub)', async () => {
  const runtime = new WorkerRuntime(makeWorkerRuntimeDependencies());
  runtime.start();

  // makeWorkerRuntimeDependencies() gives every bridge a throwing stub — if
  // the remap reducer accidentally emitted any effect, dispatch would reject.
  await runtime.dispatch({ 'mapping': {}, 'type': 'remap', 'uploadId': 'upload-2' });

  runtime.stop();
});

// ── Layer 3: the real worker.ts dispatcher, swapped ─────────────────────────

test('live worker.ts: remap dispatches through the swapped path without throwing, worker stays responsive', async () => {
  const transport: WorkerTransportInterface = await buildInProcessTransport();
  await sendClear(transport);

  transport.send({ 'mapping': { 'col_a': 'urn:leadography:predicate:example' }, 'type': 'remap', 'uploadId': 'live-remap-1' });

  // Prove the worker is still alive and processing messages after remap —
  // a real, existing message type gets a real response.
  const catalog = await new Promise<Protocol.InsightCatalogMsgType>((resolve) => {
    const unsubscribe = transport.onMessage((msg) => {
      if (msg.type === 'insight:catalog') { unsubscribe(); resolve(msg); }
    });
    transport.send({ 'queryId': 'batch4-liveness', 'type': 'insight:list' });
  });
  assert.ok(catalog.presets.length > 0);
});

test('live worker.ts: retune against a real ingested dataset actually re-runs Retune.handle -> Recalc.fromConfig through the swapped dispatch', async () => {
  const transport: WorkerTransportInterface = await buildInProcessTransport();
  await sendClear(transport);

  await ingestBundle(transport, { 'count': 40, 'seed': 112233 });

  const delta = await new Promise<Protocol.AggregateDeltaMsgType>((resolve) => {
    const unsubscribe = transport.onMessage((msg) => {
      if (msg.type === 'aggregate:delta') { unsubscribe(); resolve(msg); }
    });
    transport.send({
      'signals': ConfigEntity.CONFIG_DEFAULTS.signals,
      'thresholds': ConfigEntity.CONFIG_DEFAULTS.tierThresholds,
      'type': 'retune'
    });
  });

  assert.ok(delta.pockets.length > 0, 'retune -> Recalc.fromConfig recomputes and posts a fresh aggregate:delta through the new dispatch path');
});
