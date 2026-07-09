/**
 * worker-runtime-migration-batch1-e2e.test.ts — Migration Batch 1 proof:
 * myrm:save-turn, myrm:load-context, myrm:clear-context, set-cap,
 * set-llm-config now dispatch through `WorkerMachine`/`WorkerRuntime`
 * instead of worker.ts's if-chain calling their old handlers directly.
 *
 * Three layers, matching this repo's E2E-only, no-mock style:
 *   1. `WorkerMachine.reduce` — pure reducer output for each of the 5 event
 *      types (effect shape/payload only, no I/O).
 *   2. A standalone `WorkerRuntime` with fake bridge dependencies (capturing
 *      calls) — proves each effect handler calls the right injected
 *      dependency with the right argument.
 *   3. The REAL worker.ts dispatcher, driven through
 *      `tests/support/inProcessWorker.ts`'s in-process transport — proves
 *      the actual live-wire swap in worker.ts (the `workerRuntime.dispatch(msg)`
 *      calls replacing the old direct handler calls) works end to end
 *      against the real `myrmGraph`/`activeLlmConfig`/`SetCap.handle`.
 *
 * Run: npx tsx --test tests/e2e/worker-runtime-migration-batch1-e2e.test.ts
 */

import assert from 'node:assert/strict';
import { test } from 'node:test';

import type { Protocol } from '../../src/app/worker/protocol.js';
import type { WorkerInitialState as WorkerInitialStateType } from '../../src/orchestration/machine/WorkerInitialState.js';
import type { WorkerMachine as WorkerMachineType } from '../../src/orchestration/machine/WorkerMachine.js';
import type { WorkerRuntime as WorkerRuntimeType } from '../../src/orchestration/runtime/WorkerRuntime.js';
import type { WorkerTransportInterface } from '../../src/app/runtime/WorkerTransport.js';

import { bootWorker, buildInProcessTransport, ingestBundleWithPockets, sendClear } from '../support/inProcessWorker.js';
import { makePostedCapture, makeWorkerRuntimeDependencies } from '../support/workerRuntimeTestFakes.js';

await bootWorker();
const { WorkerInitialState }: { 'WorkerInitialState': typeof WorkerInitialStateType } =
  await import('../../src/orchestration/machine/WorkerInitialState.js');
const { WorkerMachine }: { 'WorkerMachine': typeof WorkerMachineType } =
  await import('../../src/orchestration/machine/WorkerMachine.js');
const { WorkerRuntime }: { 'WorkerRuntime': typeof WorkerRuntimeType } =
  await import('../../src/orchestration/runtime/WorkerRuntime.js');

// ── Layer 1: pure reducer output ────────────────────────────────────────────

test('WorkerMachine.reduce: myrm:save-turn emits myrmSaveTurn effect carrying the turn, state unchanged', () => {
  const machine = new WorkerMachine();
  const state = WorkerInitialState.make();
  const turn = { 'role': 'user' as const, 'text': 'hello', 'ts': 111 };
  const step = machine.reduce(state, { 'turn': turn, 'type': 'myrm:save-turn' });

  assert.equal(step.state, state);
  assert.equal(step.effects.length, 1);
  assert.deepEqual(step.effects[0], { 'turn': turn, 'variant': 'myrmSaveTurn' });
});

test('WorkerMachine.reduce: myrm:load-context emits a bare myrmLoadContext effect, state unchanged', () => {
  const machine = new WorkerMachine();
  const state = WorkerInitialState.make();
  const step = machine.reduce(state, { 'type': 'myrm:load-context' });

  assert.equal(step.state, state);
  assert.deepEqual(step.effects, [{ 'variant': 'myrmLoadContext' }]);
});

test('WorkerMachine.reduce: myrm:clear-context emits a bare myrmClearContext effect, state unchanged', () => {
  const machine = new WorkerMachine();
  const state = WorkerInitialState.make();
  const step = machine.reduce(state, { 'type': 'myrm:clear-context' });

  assert.equal(step.state, state);
  assert.deepEqual(step.effects, [{ 'variant': 'myrmClearContext' }]);
});

test('WorkerMachine.reduce: set-llm-config emits setLlmConfig effect carrying the config, state unchanged', () => {
  const machine = new WorkerMachine();
  const state = WorkerInitialState.make();
  const config: Protocol.SetLlmConfigMsgType['config'] = { 'apiKeys': {}, 'providerId': 'ollama' };
  const step = machine.reduce(state, { 'config': config, 'type': 'set-llm-config' });

  assert.equal(step.state, state);
  assert.deepEqual(step.effects, [{ 'config': config, 'variant': 'setLlmConfig' }]);
});

test('WorkerMachine.reduce: set-cap emits setCap effect carrying the exact original message, state unchanged', () => {
  const machine = new WorkerMachine();
  const state = WorkerInitialState.make();
  const event: Protocol.SetCapMsgType = { 'cap': 42, 'type': 'set-cap' };
  const step = machine.reduce(state, event);

  assert.equal(step.state, state);
  assert.deepEqual(step.effects, [{ 'message': event, 'variant': 'setCap' }]);
});

// ── Layer 2: WorkerRuntime with fake bridge dependencies ───────────────────

test('WorkerRuntime: myrm:save-turn/load-context/clear-context call the injected myrmGraph bridge', async () => {
  const saved: unknown[] = [];
  let cleared = false;
  const turns = [{ 'role': 'assistant' as const, 'text': 'hi', 'ts': 1 }];
  const { postMessage, posted } = makePostedCapture();
  const runtime = new WorkerRuntime(makeWorkerRuntimeDependencies({
    'myrmGraph': {
      'clear': () => { cleared = true; },
      'loadContext': () => turns,
      'saveTurn': (turn) => { saved.push(turn); }
    },
    'workerContext': { postMessage }
  }));
  runtime.start();

  const turn = { 'role': 'user' as const, 'text': 'hello', 'ts': 2 };
  await runtime.dispatch({ 'turn': turn, 'type': 'myrm:save-turn' });
  assert.deepEqual(saved, [turn]);
  assert.equal(posted.length, 0, 'myrm:save-turn posts nothing back to the UI');

  await runtime.dispatch({ 'type': 'myrm:load-context' });
  assert.equal(posted.length, 1);
  assert.deepEqual(posted[0], { 'turns': turns, 'type': 'myrm:context' });

  await runtime.dispatch({ 'type': 'myrm:clear-context' });
  assert.equal(cleared, true);
  assert.equal(posted.length, 1, 'myrm:clear-context posts nothing back to the UI');

  runtime.stop();
});

test('WorkerRuntime: set-llm-config calls the injected setActiveLlmConfig bridge with the config', async () => {
  let received: unknown = null;
  const runtime = new WorkerRuntime(makeWorkerRuntimeDependencies({
    'setActiveLlmConfig': (config) => { received = config; }
  }));
  runtime.start();

  const config: Protocol.SetLlmConfigMsgType['config'] = { 'apiKeys': {}, 'model': 'llama3', 'providerId': 'ollama' };
  await runtime.dispatch({ 'config': config, 'type': 'set-llm-config' });

  assert.deepEqual(received, config);
  runtime.stop();
});

test('WorkerRuntime: set-cap calls the injected runSetCap bridge with the exact original message', async () => {
  let received: unknown = null;
  const runtime = new WorkerRuntime(makeWorkerRuntimeDependencies({
    'runSetCap': async (message) => { received = message; }
  }));
  runtime.start();

  const event: Protocol.SetCapMsgType = { 'cap': 7, 'type': 'set-cap' };
  await runtime.dispatch(event);

  assert.deepEqual(received, event);
  runtime.stop();
});

// ── Layer 3: the real worker.ts dispatcher, swapped ─────────────────────────

test('live worker.ts: myrm:save-turn -> myrm:load-context -> myrm:clear-context round-trips through the swapped dispatch', async () => {
  const transport: WorkerTransportInterface = await buildInProcessTransport();
  await sendClear(transport);

  const turnA = { 'role': 'user' as const, 'text': 'first', 'ts': 1000 };
  const turnB = { 'role': 'assistant' as const, 'text': 'second', 'ts': 2000 };
  transport.send({ 'turn': turnA, 'type': 'myrm:save-turn' });
  transport.send({ 'turn': turnB, 'type': 'myrm:save-turn' });

  const contextMsg = await new Promise<Protocol.MyrmContextMsgType>((resolve) => {
    const unsubscribe = transport.onMessage((msg) => {
      if (msg.type === 'myrm:context') {
        unsubscribe();
        resolve(msg);
      }
    });
    transport.send({ 'type': 'myrm:load-context' });
  });
  assert.deepEqual(contextMsg.turns, [turnA, turnB]);

  transport.send({ 'type': 'myrm:clear-context' });
  // myrm:clear-context has no response message to await (matches the old
  // inline handler, which was equally fire-and-forget). A real browser
  // Worker fully drains the FSM interpreter's microtask-only drain loop
  // between macrotask-queued postMessage deliveries, so the next real
  // message is always processed after this one settles. inProcessWorker's
  // pump calls the listener synchronously/re-entrantly with no macrotask
  // boundary between sends, so a bare macrotask yield here is what actually
  // reproduces that real-Worker ordering guarantee for this test.
  await new Promise((resolve) => { setTimeout(resolve, 0); });

  const emptyContextMsg = await new Promise<Protocol.MyrmContextMsgType>((resolve) => {
    const unsubscribe = transport.onMessage((msg) => {
      if (msg.type === 'myrm:context') {
        unsubscribe();
        resolve(msg);
      }
    });
    transport.send({ 'type': 'myrm:load-context' });
  });
  assert.deepEqual(emptyContextMsg.turns, []);
});

test('live worker.ts: set-llm-config and set-cap dispatch through the swapped path without throwing, worker stays responsive', async () => {
  const transport: WorkerTransportInterface = await buildInProcessTransport();
  await sendClear(transport);

  transport.send({ 'config': { 'apiKeys': {}, 'providerId': 'ollama' }, 'type': 'set-llm-config' });
  transport.send({ 'cap': 5, 'type': 'set-cap' });

  // Prove the worker is still alive and processing messages after both —
  // a real, existing message type gets a real response.
  const catalog = await new Promise<Protocol.InsightCatalogMsgType>((resolve) => {
    const unsubscribe = transport.onMessage((msg) => {
      if (msg.type === 'insight:catalog') {
        unsubscribe();
        resolve(msg);
      }
    });
    transport.send({ 'queryId': 'batch1-liveness', 'type': 'insight:list' });
  });
  assert.ok(catalog.presets.length > 0);
});

test('live worker.ts: set-cap against a real ingested dataset actually re-runs SetCap.handle through the swapped dispatch', async () => {
  // set-cap's real logic (retry loop, ParallelFinalizeDeriver, registry cap,
  // sample-ring truncation) is unchanged by this migration — only how it's
  // invoked changed (workerRuntime.dispatch -> effect -> SetCap.handle,
  // instead of a direct if-chain call). This is not new coverage of
  // SetCap.handle's internal correctness; it proves the new dispatch path
  // actually reaches that unchanged logic with real ingested data, not just
  // an empty registry (see the smoke test above).
  const transport: WorkerTransportInterface = await buildInProcessTransport();
  await sendClear(transport);

  const pockets = await ingestBundleWithPockets(transport, { 'count': 40, 'seed': 90210 });
  assert.ok(pockets.length > 0, 'seeded ingest produced at least one pocket');

  const delta = await new Promise<Protocol.AggregateDeltaMsgType>((resolve) => {
    const unsubscribe = transport.onMessage((msg) => {
      if (msg.type === 'aggregate:delta') {
        unsubscribe();
        resolve(msg);
      }
    });
    transport.send({ 'cap': 1, 'type': 'set-cap' });
  });
  assert.ok(delta.pockets.length > 0, 'set-cap recompute posts a fresh aggregate:delta through the new dispatch path');
});
