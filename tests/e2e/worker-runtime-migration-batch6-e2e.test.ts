/**
 * worker-runtime-migration-batch6-e2e.test.ts — Migration Batch 6 proof:
 * `query` (drilldown + evidence/provenance projections, handled by the
 * 733-line `Query` class) now dispatches through
 * `WorkerMachine`/`WorkerRuntime` instead of worker.ts's if-chain calling
 * `Query.handle` directly.
 *
 * `Query.handle` itself, and the shared utilities other already-migrated
 * bridges call directly off the `Query` class (`graphRecordFilter`,
 * `captureScopedFreshnessForScope`, `isScopedFreshnessCurrent`,
 * `invalidateCaches`, `replayIfCurrent`), are completely untouched — only
 * the `'query'` message type's dispatch site changed. The injected
 * `runQuery` closure reproduces the old if-branch's exact three steps in
 * order: (1) compute `projection` ('drilldown' vs 'evidence') from
 * `message.queryVariant`, (2) conditionally set `lastDrilldownQuery` when
 * the variant is 'drilldown' (read by `RepostStaleProjections.run` after
 * config changes — the same pattern Batch 3 preserved for
 * `lastTimelineQuery`), (3) wrap the call in the same
 * `QueryErrorGuard.run(..., projection, ...)`.
 *
 * Three layers, matching this repo's E2E-only, no-mock style and the prior
 * batch test files' pattern:
 *   1. `WorkerMachine.reduce` — pure reducer output for both queryVariants.
 *   2. A standalone `WorkerRuntime` with a fake `runQuery` bridge — proves
 *      the effect handler calls it with the exact original message for
 *      both variants.
 *   3. The REAL worker.ts dispatcher, driven through
 *      `tests/support/inProcessWorker.ts`'s in-process transport:
 *      - an evidence query against a real ingested pocket (asserts a real
 *        `query:result` with confidence/counters data arrives).
 *      - a drilldown query, confirming `lastDrilldownQuery` is set through
 *        the swapped path by triggering a `retune` afterward and observing
 *        `RepostStaleProjections` replay a fresh drilldown `query:result` —
 *        the same mechanism `recalc-repost-e2e.test.ts` (existing, run here
 *        for confirmation) already proves for the timeline side.
 *      `tests/e2e/behavioral-e2e.test.ts` (existing, drilldown-flow /
 *      evidence-flow suites) already drives both query variants through a
 *      full real ingest + real FSM + Myrm round trip — re-run here for
 *      confirmation rather than duplicated.
 *
 * Run: npx tsx --test tests/e2e/worker-runtime-migration-batch6-e2e.test.ts
 */

import assert from 'node:assert/strict';
import { test } from 'node:test';

import type { Protocol } from '../../src/app/worker/protocol.js';
import type { WorkerInitialState as WorkerInitialStateType } from '../../src/orchestration/machine/WorkerInitialState.js';
import type { WorkerMachine as WorkerMachineType } from '../../src/orchestration/machine/WorkerMachine.js';
import type { WorkerRuntime as WorkerRuntimeType } from '../../src/orchestration/runtime/WorkerRuntime.js';
import type { WorkerTransportInterface } from '../../src/app/runtime/WorkerTransport.js';

import { bootWorker, buildInProcessTransport, ingestBundleWithPockets, sendClear } from '../support/inProcessWorker.js';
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
const { ConfigEntity } = await import('../../src/schemas/config/ConfigEntity.js');

// ── Layer 1: pure reducer output ────────────────────────────────────────────

test('WorkerMachine.reduce: query (evidence variant) emits query effect carrying the exact original message, state unchanged', () => {
  const machine = new WorkerMachine();
  const state = WorkerInitialState.make();
  const event: Protocol.EvidenceQueryMsgType = { 'pocketId': 'geo:us:tx:dallas', 'queryId': 'ev-1', 'queryVariant': 'evidence', 'type': 'query' };
  const step = machine.reduce(state, event);

  assert.equal(step.state, state);
  assert.deepEqual(step.effects, [{ 'message': event, 'variant': 'query' }]);
});

test('WorkerMachine.reduce: query (drilldown variant) emits query effect carrying the exact original message, state unchanged', () => {
  const machine = new WorkerMachine();
  const state = WorkerInitialState.make();
  const event: Protocol.DrilldownQueryMsgType = {
    'drilldownConfig': DrillDownConfig.DEFAULT,
    'queryId': 'dd-1',
    'queryVariant': 'drilldown',
    'scope': DrilldownScope.all(),
    'type': 'query'
  };
  const step = machine.reduce(state, event);

  assert.equal(step.state, state);
  assert.deepEqual(step.effects, [{ 'message': event, 'variant': 'query' }]);
});

// ── Layer 2: WorkerRuntime with a fake bridge dependency ────────────────────

test('WorkerRuntime: query calls the injected runQuery bridge with the exact original message, for both variants', async () => {
  let received: unknown = null;
  const runtime = new WorkerRuntime(makeWorkerRuntimeDependencies({
    'runQuery': async (message) => { received = message; }
  }));
  runtime.start();

  const evidenceEvent: Protocol.EvidenceQueryMsgType = { 'pocketId': 'geo:us:tx:dallas', 'queryId': 'ev-2', 'queryVariant': 'evidence', 'type': 'query' };
  await runtime.dispatch(evidenceEvent);
  assert.deepEqual(received, evidenceEvent);

  const drilldownEvent: Protocol.DrilldownQueryMsgType = {
    'drilldownConfig': DrillDownConfig.DEFAULT,
    'queryId': 'dd-2',
    'queryVariant': 'drilldown',
    'scope': DrilldownScope.all(),
    'type': 'query'
  };
  await runtime.dispatch(drilldownEvent);
  assert.deepEqual(received, drilldownEvent);

  runtime.stop();
});

// ── Layer 3: the real worker.ts dispatcher, swapped ─────────────────────────

test('live worker.ts: an evidence query against a real ingested pocket dispatches through the swapped path and returns real evidence data', async () => {
  const transport: WorkerTransportInterface = await buildInProcessTransport();
  await sendClear(transport);

  const pockets = await ingestBundleWithPockets(transport, { 'count': 40, 'seed': 445566 });
  const pocket = pockets[0];
  assert.ok(pocket !== undefined, 'seeded ingest produced at least one pocket');

  const result = await new Promise<Protocol.QueryResultMsgType>((resolve) => {
    const unsubscribe = transport.onMessage((msg) => {
      if (msg.type === 'query:result' && msg.queryId === 'live-evidence-1') {
        unsubscribe();
        resolve(msg);
      }
    });
    transport.send({ 'pocketId': pocket.pocketId, 'queryId': 'live-evidence-1', 'queryVariant': 'evidence', 'type': 'query' });
  });

  assert.equal(result.queryId, 'live-evidence-1');
  assert.ok(result.payload !== null, 'a real ingested pocket has real evidence, not a null payload');
});

test('live worker.ts: a drilldown query sets lastDrilldownQuery through the swapped path — RepostStaleProjections replays it after a retune', async () => {
  const transport: WorkerTransportInterface = await buildInProcessTransport();
  await sendClear(transport);

  await ingestBundleWithPockets(transport, { 'count': 40, 'seed': 778899 });

  const scope = DrilldownScope.all();
  const drilldownConfig = DrillDownConfig.DEFAULT;

  const firstResult = await new Promise<Protocol.QueryResultMsgType>((resolve) => {
    const unsubscribe = transport.onMessage((msg) => {
      if (msg.type === 'query:result' && msg.queryId === 'live-drilldown-1') {
        unsubscribe();
        resolve(msg);
      }
    });
    transport.send({ 'drilldownConfig': drilldownConfig, 'queryId': 'live-drilldown-1', 'queryVariant': 'drilldown', 'scope': scope, 'type': 'query' });
  });
  assert.equal(firstResult.queryId, 'live-drilldown-1');

  // A retune calls RepostStaleProjections.run, which replays lastDrilldownQuery
  // if it's non-null — this only fires a fresh query:result if the swapped
  // 'query' dispatch actually set lastDrilldownQuery, exactly like the old
  // if-branch did.
  const replayedResult = await new Promise<Protocol.QueryResultMsgType>((resolve) => {
    const unsubscribe = transport.onMessage((msg) => {
      if (msg.type === 'query:result' && msg.queryId === 'live-drilldown-1') {
        unsubscribe();
        resolve(msg);
      }
    });
    transport.send({
      'signals': ConfigEntity.CONFIG_DEFAULTS.signals,
      'thresholds': ConfigEntity.CONFIG_DEFAULTS.tierThresholds,
      'type': 'retune'
    });
  });
  assert.equal(replayedResult.queryId, 'live-drilldown-1', 'RepostStaleProjections replayed the drilldown query lastDrilldownQuery pointed at');
});
