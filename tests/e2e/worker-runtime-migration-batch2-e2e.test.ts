/**
 * worker-runtime-migration-batch2-e2e.test.ts — Migration Batch 2 proof:
 * trips:query, experiment:query, insight:query, lineage:query,
 * arcs:associations now dispatch through `WorkerMachine`/`WorkerRuntime`
 * instead of worker.ts's if-chain calling their old handlers directly.
 *
 * All five are *bridge* migrations (see `WorkerEffectType.ts`'s module doc):
 * each reducer only decides the effect runs; the effect handler delegates to
 * the exact same unmodified handler class the old if-chain called
 * (`TripsQuery.handle`, `ExperimentQuery.handle`, `InsightQuery.handle` and
 * `ExperimentQuery.handle` still wrapped in the same `QueryErrorGuard.run`,
 * `LineageQueryHandler.handle`, `ArcAssociationsHandler.handle`).
 *
 * Three layers, matching this repo's E2E-only, no-mock style and
 * `worker-runtime-migration-batch1-e2e.test.ts`'s pattern:
 *   1. `WorkerMachine.reduce` — pure reducer output for each of the 5 event
 *      types (effect shape/payload only, no I/O).
 *   2. A standalone `WorkerRuntime` with fake bridge dependencies (capturing
 *      calls) — proves each effect handler calls the right injected
 *      dependency with the exact original message.
 *   3. The REAL worker.ts dispatcher, driven through
 *      `tests/support/inProcessWorker.ts`'s in-process transport — proves
 *      the actual live-wire swap in worker.ts works end to end. Four run
 *      against an empty (post-clear) worker, which is a real, cheap,
 *      legitimate code path (no detached graph store / no campaign data
 *      yet) rather than a shortcut; `arcs:associations` gets a real-ingest
 *      proof (like Batch 1's set-cap test) since it's synchronous and cheap
 *      to exercise against real campaign-accumulator data.
 *
 * Run: npx tsx --test tests/e2e/worker-runtime-migration-batch2-e2e.test.ts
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
const { DrillDownConfig } = await import('../../src/drilldown/schema/DrillDownConfig.js');
const { DrilldownScope } = await import('../../src/app/drilldown/DrilldownScope.js');

const mapQueryContext: Protocol.MapQueryContextType = {
  'datasetGeneration': 0,
  'dateWindowKey': 'k',
  'filterKey': 'k',
  'mapMode': '2d',
  'requestSeq': 1,
  'viewportKey': 'k'
};

// ── Layer 1: pure reducer output ────────────────────────────────────────────

test('WorkerMachine.reduce: trips:query emits tripsQuery effect carrying the exact original message, state unchanged', () => {
  const machine = new WorkerMachine();
  const state = WorkerInitialState.make();
  const event: Protocol.TripsQueryMsgType = {
    'drilldownConfig': DrillDownConfig.DEFAULT,
    'queryId': 'trips-1',
    'scope': DrilldownScope.all(),
    'type': 'trips:query'
  };
  const step = machine.reduce(state, event);

  assert.equal(step.state, state);
  assert.deepEqual(step.effects, [{ 'message': event, 'variant': 'tripsQuery' }]);
});

test('WorkerMachine.reduce: experiment:query emits experimentQuery effect carrying the exact original message, state unchanged', () => {
  const machine = new WorkerMachine();
  const state = WorkerInitialState.make();
  const event: Protocol.ExperimentQueryMsgType = {
    'analysis': 'holdout',
    'params': {},
    'queryId': 'exp-1',
    'type': 'experiment:query'
  };
  const step = machine.reduce(state, event);

  assert.equal(step.state, state);
  assert.deepEqual(step.effects, [{ 'message': event, 'variant': 'experimentQuery' }]);
});

test('WorkerMachine.reduce: insight:query emits insightQuery effect carrying the exact original message, state unchanged', () => {
  const machine = new WorkerMachine();
  const state = WorkerInitialState.make();
  const event: Protocol.InsightQueryMsgType = { 'preset': 'rotten-publishers', 'queryId': 'ins-1', 'type': 'insight:query' };
  const step = machine.reduce(state, event);

  assert.equal(step.state, state);
  assert.deepEqual(step.effects, [{ 'message': event, 'variant': 'insightQuery' }]);
});

test('WorkerMachine.reduce: lineage:query emits lineageQuery effect carrying the exact original message, state unchanged', () => {
  const machine = new WorkerMachine();
  const state = WorkerInitialState.make();
  const event: Protocol.LineageQueryMsgType = { 'entityIri': 'urn:leadography:record:click:abc', 'queryId': 'lin-1', 'type': 'lineage:query' };
  const step = machine.reduce(state, event);

  assert.equal(step.state, state);
  assert.deepEqual(step.effects, [{ 'message': event, 'variant': 'lineageQuery' }]);
});

test('WorkerMachine.reduce: arcs:associations emits arcAssociationsQuery effect carrying the exact original message, state unchanged', () => {
  const machine = new WorkerMachine();
  const state = WorkerInitialState.make();
  const event: Protocol.ArcAssociationsQueryMsgType = { 'context': mapQueryContext, 'queryId': 'arcs-1', 'type': 'arcs:associations' };
  const step = machine.reduce(state, event);

  assert.equal(step.state, state);
  assert.deepEqual(step.effects, [{ 'message': event, 'variant': 'arcAssociationsQuery' }]);
});

// ── Layer 2: WorkerRuntime with fake bridge dependencies ───────────────────

test('WorkerRuntime: trips:query calls the injected runTripsQuery bridge with the exact original message', async () => {
  let received: unknown = null;
  const runtime = new WorkerRuntime(makeWorkerRuntimeDependencies({
    'runTripsQuery': async (message) => { received = message; }
  }));
  runtime.start();

  const event: Protocol.TripsQueryMsgType = {
    'drilldownConfig': DrillDownConfig.DEFAULT,
    'queryId': 'trips-2',
    'scope': DrilldownScope.all(),
    'type': 'trips:query'
  };
  await runtime.dispatch(event);

  assert.deepEqual(received, event);
  runtime.stop();
});

test('WorkerRuntime: experiment:query calls the injected runExperimentQuery bridge with the exact original message', async () => {
  let received: unknown = null;
  const runtime = new WorkerRuntime(makeWorkerRuntimeDependencies({
    'runExperimentQuery': async (message) => { received = message; }
  }));
  runtime.start();

  const event: Protocol.ExperimentQueryMsgType = { 'analysis': 'creative', 'params': {}, 'queryId': 'exp-2', 'type': 'experiment:query' };
  await runtime.dispatch(event);

  assert.deepEqual(received, event);
  runtime.stop();
});

test('WorkerRuntime: insight:query calls the injected runInsightQuery bridge with the exact original message', async () => {
  let received: unknown = null;
  const runtime = new WorkerRuntime(makeWorkerRuntimeDependencies({
    'runInsightQuery': async (message) => { received = message; }
  }));
  runtime.start();

  const event: Protocol.InsightQueryMsgType = { 'preset': 'rotten-publishers', 'queryId': 'ins-2', 'type': 'insight:query' };
  await runtime.dispatch(event);

  assert.deepEqual(received, event);
  runtime.stop();
});

test('WorkerRuntime: lineage:query calls the injected runLineageQuery bridge with the exact original message', async () => {
  let received: unknown = null;
  const runtime = new WorkerRuntime(makeWorkerRuntimeDependencies({
    'runLineageQuery': async (message) => { received = message; }
  }));
  runtime.start();

  const event: Protocol.LineageQueryMsgType = { 'entityIri': 'urn:leadography:record:click:xyz', 'queryId': 'lin-2', 'type': 'lineage:query' };
  await runtime.dispatch(event);

  assert.deepEqual(received, event);
  runtime.stop();
});

test('WorkerRuntime: arcs:associations calls the injected runArcAssociationsQuery bridge with the exact original message', async () => {
  let received: unknown = null;
  const runtime = new WorkerRuntime(makeWorkerRuntimeDependencies({
    'runArcAssociationsQuery': (message) => { received = message; }
  }));
  runtime.start();

  const event: Protocol.ArcAssociationsQueryMsgType = { 'context': mapQueryContext, 'queryId': 'arcs-2', 'type': 'arcs:associations' };
  await runtime.dispatch(event);

  assert.deepEqual(received, event);
  runtime.stop();
});

// ── Layer 3: the real worker.ts dispatcher, swapped ─────────────────────────

test('live worker.ts: trips:query, lineage:query dispatch through the swapped path and return the real empty-graph response', async () => {
  const transport: WorkerTransportInterface = await buildInProcessTransport();
  await sendClear(transport);

  const tripsResult = await new Promise<Protocol.TripsResultMsgType>((resolve) => {
    const unsubscribe = transport.onMessage((msg) => {
      if (msg.type === 'trips:result') {
        unsubscribe();
        resolve(msg);
      }
    });
    transport.send({
      'drilldownConfig': DrillDownConfig.DEFAULT,
      'queryId': 'live-trips-1',
      'scope': DrilldownScope.all(),
      'type': 'trips:query'
    });
  });
  assert.deepEqual(tripsResult, { 'degenerateCount': 0, 'queryId': 'live-trips-1', 'trips': [], 'type': 'trips:result' });

  const lineageResult = await new Promise<Protocol.LineageResultMsgType>((resolve) => {
    const unsubscribe = transport.onMessage((msg) => {
      if (msg.type === 'lineage:result') {
        unsubscribe();
        resolve(msg);
      }
    });
    transport.send({ 'entityIri': 'urn:leadography:record:click:none', 'queryId': 'live-lineage-1', 'type': 'lineage:query' });
  });
  assert.deepEqual(lineageResult, { 'entries': [], 'queryId': 'live-lineage-1', 'type': 'lineage:result' });
});

test('live worker.ts: experiment:query and insight:query dispatch through the swapped path (still QueryErrorGuard-wrapped)', async () => {
  const transport: WorkerTransportInterface = await buildInProcessTransport();
  await sendClear(transport);

  const experimentResult = await new Promise<Protocol.ExperimentResultMsgType>((resolve) => {
    const unsubscribe = transport.onMessage((msg) => {
      if (msg.type === 'experiment:result') {
        unsubscribe();
        resolve(msg);
      }
    });
    transport.send({ 'analysis': 'holdout', 'params': {}, 'queryId': 'live-exp-1', 'type': 'experiment:query' });
  });
  assert.equal(experimentResult.analysis, 'holdout');
  assert.equal(experimentResult.queryId, 'live-exp-1');
  assert.deepEqual(experimentResult.rows, []);

  // No graph built yet (no ingest) — InsightQuery.handle reports not-ready
  // rather than throwing, exercised through the swapped dispatch + the same
  // QueryErrorGuard.run wrapper the old if-chain used.
  const insightResult = await new Promise<Protocol.InsightResultMsgType>((resolve) => {
    const unsubscribe = transport.onMessage((msg) => {
      if (msg.type === 'insight:result') {
        unsubscribe();
        resolve(msg);
      }
    });
    transport.send({ 'preset': 'rotten-publishers', 'queryId': 'live-ins-1', 'type': 'insight:query' });
  });
  assert.equal(insightResult.ready, false);
  assert.equal(insightResult.queryId, 'live-ins-1');
});

test('live worker.ts: arcs:associations against a real ingested dataset actually re-runs ArcAssociationsHandler through the swapped dispatch', async () => {
  const transport: WorkerTransportInterface = await buildInProcessTransport();
  await sendClear(transport);

  await ingestBundle(transport, { 'count': 40, 'seed': 13579 });

  const result = await new Promise<Protocol.ArcAssociationsResultMsgType>((resolve) => {
    const unsubscribe = transport.onMessage((msg) => {
      if (msg.type === 'arcs:associations:result') {
        unsubscribe();
        resolve(msg);
      }
    });
    transport.send({ 'context': mapQueryContext, 'queryId': 'live-arcs-1', 'type': 'arcs:associations' });
  });

  assert.equal(result.queryId, 'live-arcs-1');
  assert.deepEqual(result.context, mapQueryContext);
  assert.ok(Array.isArray(result.associations));
  assert.ok(result.summary.candidateCount >= 0);
});
