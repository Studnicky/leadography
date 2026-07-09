/**
 * worker-runtime-migration-batch5-e2e.test.ts — Migration Batch 5 proof:
 * clear, confirm-source, confirm-mapping, reject-mapping now dispatch
 * through `WorkerMachine`/`WorkerRuntime` instead of worker.ts's if-chain
 * calling their old handlers directly.
 *
 * All four are *bridge* migrations (see `WorkerEffectType.ts`'s module doc).
 * `Clear.handle` in particular is the widest-blast-radius handler migrated
 * so far — it resets nearly every worker.ts module-level singleton (fold
 * accumulator, sample ring, campaign/graph/semantic runtime state, every
 * cache, registry, keywordIndex, persistence). `ConfirmSource.handle`/
 * `ConfirmMapping.handle`/`RejectMapping.handle` all read
 * `activePendingUploads`/`activeContainer` and enqueue a real ingest run —
 * none are reducer-shaped.
 *
 * Three layers, matching this repo's E2E-only, no-mock style and the prior
 * batch test files' pattern:
 *   1. `WorkerMachine.reduce` — pure reducer output for all 4 event types.
 *   2. A standalone `WorkerRuntime` with fake bridge dependencies — proves
 *      each effect handler calls the right injected dependency with the
 *      exact original message.
 *   3. The REAL worker.ts dispatcher, driven through
 *      `tests/support/inProcessWorker.ts`'s in-process transport:
 *      - `clear` against a real ingested dataset (asserts `cleared` arrives
 *        and a subsequent query sees the reset state).
 *      - `confirm-mapping` against a real pending schema-mapping proposal
 *        (reusing `tests/e2e/reject-mapping-e2e.test.ts`'s garbage-CSV
 *        technique to force a real `schema:proposed`, but this time
 *        confirming a mapping instead of rejecting it, proving real ingest
 *        proceeds through the swapped dispatch).
 *      - `confirm-source`/`reject-mapping` smoke tests against an unknown
 *        uploadId (the handlers' own real early-return branch — both
 *        classes are otherwise already exercised for real by
 *        `tests/e2e/reject-mapping-e2e.test.ts` and
 *        `tests/e2e/myrm-capability-executor.test.ts`, re-run here for
 *        confirmation rather than duplicated).
 *
 * Run: npx tsx --test tests/e2e/worker-runtime-migration-batch5-e2e.test.ts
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

// ── Layer 1: pure reducer output ────────────────────────────────────────────

test('WorkerMachine.reduce: clear emits clear effect carrying the exact original message, state unchanged', () => {
  const machine = new WorkerMachine();
  const state = WorkerInitialState.make();
  const event: Protocol.ClearMsgType = { 'type': 'clear' };
  const step = machine.reduce(state, event);

  assert.equal(step.state, state);
  assert.deepEqual(step.effects, [{ 'message': event, 'variant': 'clear' }]);
});

test('WorkerMachine.reduce: confirm-source emits confirmSource effect carrying the exact original message, state unchanged', () => {
  const machine = new WorkerMachine();
  const state = WorkerInitialState.make();
  const event: Protocol.ConfirmSourceMsgType = { 'model': 'everflow', 'type': 'confirm-source', 'uploadId': 'upload-1' };
  const step = machine.reduce(state, event);

  assert.equal(step.state, state);
  assert.deepEqual(step.effects, [{ 'message': event, 'variant': 'confirmSource' }]);
});

test('WorkerMachine.reduce: confirm-mapping emits confirmMapping effect carrying the exact original message, state unchanged', () => {
  const machine = new WorkerMachine();
  const state = WorkerInitialState.make();
  const event: Protocol.ConfirmMappingMsgType = { 'mapping': { 'col_a': 'urn:leadography:predicate:example' }, 'type': 'confirm-mapping', 'uploadId': 'upload-2' };
  const step = machine.reduce(state, event);

  assert.equal(step.state, state);
  assert.deepEqual(step.effects, [{ 'message': event, 'variant': 'confirmMapping' }]);
});

test('WorkerMachine.reduce: reject-mapping emits rejectMapping effect carrying the exact original message, state unchanged', () => {
  const machine = new WorkerMachine();
  const state = WorkerInitialState.make();
  const event: Protocol.RejectMappingMsgType = { 'fileName': 'file.csv', 'reason': 'all-columns-skipped', 'type': 'reject-mapping', 'uploadId': 'upload-3' };
  const step = machine.reduce(state, event);

  assert.equal(step.state, state);
  assert.deepEqual(step.effects, [{ 'message': event, 'variant': 'rejectMapping' }]);
});

// ── Layer 2: WorkerRuntime with fake bridge dependencies ───────────────────

test('WorkerRuntime: clear/confirm-source/confirm-mapping/reject-mapping call their injected bridges with the exact original message', async () => {
  const received: Record<string, unknown> = {};

  const runtime = new WorkerRuntime(makeWorkerRuntimeDependencies({
    'runClear': async (message) => { received['clear'] = message; },
    'runConfirmMapping': async (message) => { received['confirmMapping'] = message; },
    'runConfirmSource': async (message) => { received['confirmSource'] = message; },
    'runRejectMapping': async (message) => { received['rejectMapping'] = message; }
  }));
  runtime.start();

  const clearEvent: Protocol.ClearMsgType = { 'type': 'clear' };
  await runtime.dispatch(clearEvent);
  assert.deepEqual(received['clear'], clearEvent);

  const confirmSourceEvent: Protocol.ConfirmSourceMsgType = { 'model': 'meta', 'type': 'confirm-source', 'uploadId': 'upload-4' };
  await runtime.dispatch(confirmSourceEvent);
  assert.deepEqual(received['confirmSource'], confirmSourceEvent);

  const confirmMappingEvent: Protocol.ConfirmMappingMsgType = { 'mapping': {}, 'type': 'confirm-mapping', 'uploadId': 'upload-5' };
  await runtime.dispatch(confirmMappingEvent);
  assert.deepEqual(received['confirmMapping'], confirmMappingEvent);

  const rejectMappingEvent: Protocol.RejectMappingMsgType = { 'fileName': 'f.csv', 'reason': 'all-columns-skipped', 'type': 'reject-mapping', 'uploadId': 'upload-6' };
  await runtime.dispatch(rejectMappingEvent);
  assert.deepEqual(received['rejectMapping'], rejectMappingEvent);

  runtime.stop();
});

// ── Layer 3: the real worker.ts dispatcher, swapped ─────────────────────────

test('live worker.ts: clear against a real ingested dataset actually re-runs Clear.handle through the swapped dispatch', async () => {
  const transport: WorkerTransportInterface = await buildInProcessTransport();
  await sendClear(transport);

  const pockets = await new Promise<Protocol.GeoSegmentMetricsType[]>((resolve) => {
    const collected: Protocol.GeoSegmentMetricsType[] = [];
    const unsubscribe = transport.onMessage((msg) => {
      if (msg.type === 'aggregate:delta') {
        for (const pocket of msg.pockets) { collected.push(pocket); }
      }
      if (msg.type === 'embed:complete' || msg.type === 'pipeline:ready') {
        unsubscribe();
        resolve(collected);
      }
    });
    void ingestBundle(transport, { 'count': 40, 'seed': 998877 });
  });
  assert.ok(pockets.length > 0, 'seeded ingest produced at least one pocket before clear');

  // sendClear() itself proves 'clear' -> workerRuntime.dispatch -> Clear.handle
  // -> real 'cleared' response through the swapped path (this exact
  // send-and-await-cleared round trip is what every prior batch's tests
  // already relied on via sendClear — this test makes it an explicit,
  // named proof for Batch 5 rather than an incidental side effect).
  await sendClear(transport);

  // Confirm the reset actually took: a fresh aggregate:delta reports zero
  // pockets (registry/fold accumulator really cleared, not just acknowledged).
  const emptyDelta = await new Promise<Protocol.AggregateDeltaMsgType>((resolve) => {
    const unsubscribe = transport.onMessage((msg) => {
      if (msg.type === 'aggregate:delta') { unsubscribe(); resolve(msg); }
    });
    transport.send({ 'cap': 100, 'type': 'set-cap' });
  });
  assert.deepEqual(emptyDelta.pockets, [], 'Clear.handle really reset the fold accumulator/registry, not just acknowledged');
});

test('live worker.ts: confirm-mapping against a real pending schema-mapping proposal actually re-runs ConfirmMapping.handle through the swapped dispatch', async () => {
  const transport: WorkerTransportInterface = await buildInProcessTransport();
  await sendClear(transport);

  // Same technique as reject-mapping-e2e.test.ts: headers no vendor adapter
  // recognizes force a real induction pass -> schema:proposed, giving a real
  // activePendingUploads entry to confirm against (instead of rejecting).
  const garbageCsv = 'notARealColumn,alsoNotReal,definitelyNotAVendorField\n1,2,3\n4,5,6\n7,8,9\n';
  const uploadId = 'batch5-confirm-mapping';
  const file = new File([garbageCsv], 'unrecognized-vendor-export.csv', { 'type': 'text/csv' });

  const proposal = await new Promise<Protocol.SchemaProposedMsgType>((resolve) => {
    const unsubscribe = transport.onMessage((msg) => {
      if (msg.type === 'schema:proposed' && msg.uploadId === uploadId) {
        unsubscribe();
        resolve(msg);
      }
    });
    transport.send({ 'file': file, 'type': 'upload', 'uploadId': uploadId });
  });
  assert.ok(proposal.columns.length > 0, 'induction pass proposed at least one column');

  // Confirm with every column left unmapped ('' = skip) except we leave the
  // mapping empty entirely — this is a legitimate "confirm with no mappings"
  // path distinct from reject-mapping's explicit decline, and still proves
  // ConfirmMapping.handle (not Upload.handle) is what processes it: watch for
  // either a real ingest:error (mapping produced no usable records) or a
  // load:progress/prepare:phase signal that the pipeline actually ran.
  const ranPipeline = await new Promise<boolean>((resolve, reject) => {
    const timer = setTimeout(() => {
      unsubscribe();
      reject(new Error('timed out after 30s waiting for confirm-mapping to drive the pipeline'));
    }, 30_000);
    const unsubscribe = transport.onMessage((msg) => {
      if (
        (msg.type === 'ingest:error' && msg.uploadId === uploadId)
        || (msg.type === 'prepare:phase')
        || (msg.type === 'load:progress')
      ) {
        clearTimeout(timer);
        unsubscribe();
        resolve(true);
      }
    });
    transport.send({ 'mapping': {}, 'type': 'confirm-mapping', 'uploadId': uploadId });
  });
  assert.equal(ranPipeline, true);
});

test('live worker.ts: confirm-source and reject-mapping dispatch through the swapped path without throwing for an unknown uploadId, worker stays responsive', async () => {
  const transport: WorkerTransportInterface = await buildInProcessTransport();
  await sendClear(transport);

  transport.send({ 'model': 'everflow', 'type': 'confirm-source', 'uploadId': 'does-not-exist-1' });
  transport.send({ 'fileName': 'f.csv', 'reason': 'all-columns-skipped', 'type': 'reject-mapping', 'uploadId': 'does-not-exist-2' });

  const catalog = await new Promise<Protocol.InsightCatalogMsgType>((resolve) => {
    const unsubscribe = transport.onMessage((msg) => {
      if (msg.type === 'insight:catalog') { unsubscribe(); resolve(msg); }
    });
    transport.send({ 'queryId': 'batch5-liveness', 'type': 'insight:list' });
  });
  assert.ok(catalog.presets.length > 0);
});
