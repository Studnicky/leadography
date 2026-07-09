/**
 * worker-machine-insight-list-e2e.test.ts — Wave 0 FSM scaffold proof.
 *
 * Drives the real `WorkerMachine`/`WorkerRuntime` (no mocks, matching this
 * repo's E2E-only style) end to end for exactly one message type —
 * `insight:list` — without touching worker.ts's live
 * `addEventListener('message', ...)` if-chain at all. This is a standalone
 * harness importing `WorkerMachine`/`WorkerRuntime` directly; the live worker
 * dispatch path is untouched and still handles all real traffic.
 *
 * `WorkerInitialState`/`WorkerMachine`/`WorkerRuntime` statically import
 * factory functions from worker.ts, which — like every other consumer of
 * worker.ts — runs worker.ts's module-level `addEventListener('message', ...)`
 * call as a side effect of import. Outside a Worker/browser global scope (a
 * plain `node --test` process) that call throws, so this file reuses the same
 * `tests/support/inProcessWorker.ts` pump `worker-transport-batching-e2e.test.ts`
 * already relies on: `bootWorker()` installs `addEventListener`/`postMessage`
 * shims on `globalThis` and *then* imports worker.ts, so by the time the
 * scaffold modules are (dynamically, after `bootWorker()`) imported, worker.ts
 * is already loaded and cached — its top-level code does not re-run.
 *
 * Proves:
 *   1. `WorkerMachine.reduce` on `insight:list` reproduces `InsightList.handle`
 *      (worker.ts) exactly — same catalog payload, state left unchanged.
 *   2. The full `WorkerRuntime` pipeline (reducer → `postToUi` effect →
 *      interpreter → the injected `workerContext.postMessage`) actually
 *      fires, using a `WorkerPostMessageInterface`-shaped fake capture object
 *      — the same DI seam `WorkerRuntime`'s constructor already requires.
 *
 * As of Migration Batch 7 (final), every message type — including `upload`,
 * the last one — has a real reducer and dispatches through
 * `workerRuntime.dispatch`; there is no longer an unmigrated type left to
 * demonstrate as a placeholder no-op (see
 * `worker-runtime-migration-batch7-e2e.test.ts` for `upload`'s own proof).
 *
 * Run: npx tsx --test tests/e2e/worker-machine-insight-list-e2e.test.ts
 */

import assert from 'node:assert/strict';
import { test } from 'node:test';

import type { Protocol } from '../../src/app/worker/protocol.js';
import type { WorkerInitialState as WorkerInitialStateType } from '../../src/orchestration/machine/WorkerInitialState.js';
import type { WorkerMachine as WorkerMachineType } from '../../src/orchestration/machine/WorkerMachine.js';
import type { WorkerRuntime as WorkerRuntimeType } from '../../src/orchestration/runtime/WorkerRuntime.js';

import { bootWorker } from '../support/inProcessWorker.js';
import { makePostedCapture, makeWorkerRuntimeDependencies } from '../support/workerRuntimeTestFakes.js';

await bootWorker();
const { WorkerInitialState }: { 'WorkerInitialState': typeof WorkerInitialStateType } =
  await import('../../src/orchestration/machine/WorkerInitialState.js');
const { WorkerMachine }: { 'WorkerMachine': typeof WorkerMachineType } =
  await import('../../src/orchestration/machine/WorkerMachine.js');
const { WorkerRuntime }: { 'WorkerRuntime': typeof WorkerRuntimeType } =
  await import('../../src/orchestration/runtime/WorkerRuntime.js');
const { Insights } = await import('../../src/insights/Insights.js');

test('WorkerMachine.reduce on insight:list reproduces InsightList.handle exactly, state unchanged', () => {
  const machine = new WorkerMachine();
  const state = WorkerInitialState.make();
  const event: Protocol.InsightListMsgType = { 'queryId': 'q-1', 'type': 'insight:list' };

  const step = machine.reduce(state, event);

  assert.equal(step.state, state, 'insight:list must not mutate WorkerStateType — no field it reads/writes');
  assert.equal(step.effects.length, 1);

  const effect = step.effects[0];
  assert.ok(effect !== undefined);
  assert.equal(effect.variant, 'postToUi');
  if (effect.variant !== 'postToUi') { throw new Error('unreachable'); }

  const message = effect.message;
  assert.equal(message.type, 'insight:catalog');
  if (message.type !== 'insight:catalog') { throw new Error('unreachable'); }
  assert.equal(message.queryId, 'q-1');

  const expectedPresets = Insights.list();
  assert.equal(message.presets.length, expectedPresets.length);
  assert.ok(message.presets.length > 0, 'the real preset catalog is non-empty');
  assert.deepEqual(
    message.presets.map((p) => { return p.id; }),
    expectedPresets.map((p) => { return p.id; })
  );
});

test('WorkerRuntime end to end: insight:list reducer -> postToUi effect -> interpreter -> workerContext.postMessage', async () => {
  const { postMessage, posted } = makePostedCapture();
  const runtime = new WorkerRuntime(makeWorkerRuntimeDependencies({ 'workerContext': { postMessage } }));
  runtime.start();

  await runtime.dispatch({ 'queryId': 'e2e-q-1', 'type': 'insight:list' });

  assert.equal(posted.length, 1, 'exactly one postMessage fired for insight:list');
  const posted0 = posted[0] as Protocol.WorkerToUiMsgType;
  assert.equal(posted0.type, 'insight:catalog');
  if (posted0.type !== 'insight:catalog') { throw new Error('unreachable'); }
  assert.equal(posted0.queryId, 'e2e-q-1');
  assert.ok(posted0.presets.length > 0);

  runtime.stop();
});
