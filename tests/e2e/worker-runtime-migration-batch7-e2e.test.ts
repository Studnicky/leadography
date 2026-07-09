/**
 * worker-runtime-migration-batch7-e2e.test.ts — Migration Batch 7 (final)
 * proof: `upload` — `Upload.handle` plus `IngestAndPost#runLoad`/
 * `#runFinalize`, 882 lines, the biggest single handler in worker.ts — now
 * dispatches through `WorkerMachine`/`WorkerRuntime` instead of worker.ts's
 * if-chain calling `Upload.handle` directly. This is the 30th and last
 * message type; every `WorkerEventType['type']` key now has a real reducer.
 *
 * `Upload.handle` itself is completely untouched — only the `'upload'`
 * message type's dispatch site changed. The injected `runUpload` closure
 * reproduces the old if-branch's own `.catch()` exactly: on a thrown error,
 * logs it and posts a real `ingest:error` (stage `'load'`) instead of
 * leaving the UI's upload progress stuck with no explanation.
 *
 * This batch also fixes a systemic risk discovered while wiring `upload`:
 * `@studnicky/fsm`'s `EffectInterpreter#drain` never resets its internal
 * `#draining` flag if an awaited effect handler throws, which permanently
 * wedges dispatch for every *subsequent* message of *any* type — see
 * `WorkerEffectType.ts`'s and `WorkerRuntime.ts`'s module docs. Every bridge
 * handler now routes through `WorkerRuntime#_runBridge`, which catches and
 * logs instead of letting the throw reach the interpreter. The last test in
 * this file proves the fix directly (not just that it typechecks): a bridge
 * that throws does not stop a subsequent, unrelated dispatch from
 * completing normally.
 *
 * Four layers, matching this repo's E2E-only, no-mock style and the prior
 * batch test files' pattern:
 *   1. `WorkerMachine.reduce` — pure reducer output for `upload`.
 *   2. A standalone `WorkerRuntime` with a fake `runUpload` bridge — proves
 *      the effect handler calls it with the exact original message.
 *   3. The REAL worker.ts dispatcher, driven through
 *      `tests/support/inProcessWorker.ts`'s in-process transport — a real
 *      upload through the swapped path, confirmed by a real `query:result`
 *      against the ingested data. (`ingestBundle`/`ingestBundleWithPockets`,
 *      which every other batch's live-dispatch tests already use, send
 *      every one of their uploads through this exact swapped path — this is
 *      in practice the most heavily-exercised message type in the whole
 *      suite already; `tests/e2e/worker-transport-batching-e2e.test.ts` and
 *      `tests/e2e/behavioral-e2e.test.ts` are re-run alongside this file for
 *      further confirmation rather than duplicated here.)
 *   4. The `_runBridge` deadlock-prevention fix, proven directly: a bridge
 *      dependency that throws does not prevent a later, unrelated dispatch
 *      from completing.
 *
 * Run: npx tsx --test tests/e2e/worker-runtime-migration-batch7-e2e.test.ts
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

test('WorkerMachine.reduce: upload emits an upload effect carrying the exact original message, state unchanged', () => {
  const machine = new WorkerMachine();
  const state = WorkerInitialState.make();
  const file = new File(['a,b\n1,2\n'], 'batch7.csv', { 'type': 'text/csv' });
  const event: Protocol.UploadMsgType = { 'file': file, 'type': 'upload', 'uploadId': 'reduce-upload-1' };

  const step = machine.reduce(state, event);

  assert.equal(step.state, state);
  assert.deepEqual(step.effects, [{ 'message': event, 'variant': 'upload' }]);
});

// ── Layer 2: WorkerRuntime with a fake bridge dependency ────────────────────

test('WorkerRuntime: upload calls the injected runUpload bridge with the exact original message', async () => {
  let received: unknown = null;
  const runtime = new WorkerRuntime(makeWorkerRuntimeDependencies({
    'runUpload': async (message) => { received = message; }
  }));
  runtime.start();

  const file = new File(['a,b\n1,2\n'], 'batch7-bridge.csv', { 'type': 'text/csv' });
  const event: Protocol.UploadMsgType = { 'file': file, 'type': 'upload', 'uploadId': 'bridge-upload-1' };
  await runtime.dispatch(event);

  assert.deepEqual(received, event);

  runtime.stop();
});

// ── Layer 3: the real worker.ts dispatcher, swapped ─────────────────────────

test('live worker.ts: a real upload dispatches through the swapped path and its ingested data answers a real query', async () => {
  const transport: WorkerTransportInterface = await buildInProcessTransport();
  await sendClear(transport);

  const pockets = await ingestBundleWithPockets(transport, { 'count': 40, 'seed': 991122 });
  const pocket = pockets[0];
  assert.ok(pocket !== undefined, 'a real upload through the swapped dispatch path produced at least one pocket');

  const result = await new Promise<Protocol.QueryResultMsgType>((resolve) => {
    const unsubscribe = transport.onMessage((msg) => {
      if (msg.type === 'query:result' && msg.queryId === 'batch7-evidence-1') {
        unsubscribe();
        resolve(msg);
      }
    });
    transport.send({ 'pocketId': pocket.pocketId, 'queryId': 'batch7-evidence-1', 'queryVariant': 'evidence', 'type': 'query' });
  });

  assert.equal(result.queryId, 'batch7-evidence-1');
  assert.ok(result.payload !== null, 'a pocket produced by the swapped upload path has real evidence, not a null payload');
});

// ── Layer 4: the _runBridge deadlock-prevention fix ─────────────────────────

test('WorkerRuntime: a throwing bridge dependency does not wedge the interpreter for subsequent dispatches', async () => {
  const { postMessage, posted } = makePostedCapture();
  const runtime = new WorkerRuntime(makeWorkerRuntimeDependencies({
    'runSetCap': () => { throw new Error('deliberate bridge failure for the deadlock-prevention proof'); },
    'workerContext': { postMessage }
  }));
  runtime.start();

  // This dispatch's bridge throws. Before the `_runBridge` fix, an awaited
  // effect handler throwing left `EffectInterpreter#drain`'s internal
  // `#draining` flag permanently `true`, silently dropping every later
  // `send()` for the rest of the process's lifetime.
  const throwingEvent: Protocol.SetCapMsgType = { 'cap': 500, 'type': 'set-cap' };
  await runtime.dispatch(throwingEvent);

  // A second, unrelated, normally-behaving dispatch on the SAME runtime
  // instance must still complete and still produce its real effect —
  // proving the interpreter was not wedged by the prior throw.
  await runtime.dispatch({ 'queryId': 'post-throw-1', 'type': 'insight:list' });

  assert.equal(posted.length, 1, 'the dispatch after the throwing one must still reach postToUi');
  const posted0 = posted[0] as Protocol.WorkerToUiMsgType;
  assert.equal(posted0.type, 'insight:catalog');
  if (posted0.type !== 'insight:catalog') { throw new Error('unreachable'); }
  assert.equal(posted0.queryId, 'post-throw-1');

  runtime.stop();
});
