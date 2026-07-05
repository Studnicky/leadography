/**
 * insight-drilldown-fsm-roundtrip-e2e.test.ts — F-U-11 (insights half):
 * live reports of a real, non-empty Insights/Drilldown result briefly
 * appearing then REVERTING to empty ("Geo Value Pockets" showed "5 rows
 * returned" then reverted to 0 on the next check) — a state-clobber
 * signature, not a query-can't-match signature (data exists, the query CAN
 * return rows, then something overwrites/drops the result).
 *
 * This drives RUN_INSIGHT/RUN_DRILLDOWN through the REAL AppMachine
 * reducer → a real sendWorker effect → the real in-process worker → the
 * real result message fed back in as INSIGHT_RESULT/DRILLDOWN_RESULT —
 * the exact round trip AppRuntime's effect handler performs in production
 * (not `WorkerQueryClient`'s convenience wrapper, which mints its own
 * internal queryId the FSM's staleness guard never sees — see
 * behavioral-e2e.test.ts's `runDrilldownThroughFsm`, adapted here with an
 * insight equivalent).
 *
 * Two things are tested:
 *   1. A single round trip lands and STAYS landed — nothing clobbers
 *      `state.insightResult`/`state.drilldownTree` afterward when an
 *      unrelated worker message (a late aggregate:delta) arrives.
 *   2. A double-dispatch race — the same preset/pocket re-queried before the
 *      first response arrives — resolves to the SECOND (later) query's real
 *      result, not a stale/empty one, exercising the exact queryId-based
 *      staleness guard (`insightStatus`/`drilldownPendingQueryId`) the F-U-8
 *      lifecycle work added.
 *
 * If either test fails, that pinpoints the clobber inside AppMachine's
 * reducers; if both pass, the FSM/reducer round trip is clean and the "brief
 * success then revert" symptom must be coming from a layer this test can't
 * see (React render/selector, a redundant auto-retry, or the bottom-panel
 * IA rework's component tree) — narrowing the search space either way.
 *
 * Run: npx tsx --test tests/unit/insight-drilldown-fsm-roundtrip-e2e.test.ts
 */

import assert from 'node:assert/strict';
import { test } from 'node:test';

import type { AppStateType } from '../../src/app/machine/AppStateType.js';
import type { Protocol } from '../../src/app/worker/protocol.js';
import type { WorkerTransportInterface } from '../../src/app/runtime/WorkerTransport.js';

import { AppMachine } from '../../src/app/machine/AppMachine.js';
import { DrillDownConfig } from '../../src/drilldown/schema/DrillDownConfig.js';
import { buildInProcessTransport, ingestBundleWithPockets, sendClear } from '../support/inProcessWorker.js';

// ── FSM round-trip helpers (same pattern as behavioral-e2e.test.ts's
//    runDrilldownThroughFsm, parameterized on transport instead of a
//    module-level closure) ─────────────────────────────────────────────────

async function runDrilldownThroughFsm(
  machine: AppMachine,
  state: AppStateType,
  transport: WorkerTransportInterface,
  pocketId: string
): Promise<{ 'state': AppStateType }> {
  const queryId = `dd-roundtrip-${String(Date.now())}-${String(Math.random())}`;
  const { effects, state: pendingState } = machine.reduce(state, {
    'drilldownConfig': DrillDownConfig.DEFAULT,
    'queryId': queryId,
    'scope': { 'kind': 'pocket', 'pocketId': pocketId },
    'type': 'RUN_DRILLDOWN'
  });
  const workerEffect = effects.find(
    (e): e is Extract<typeof e, { 'variant': 'sendWorker' }> => { return e.variant === 'sendWorker'; }
  );
  if (workerEffect === undefined) { throw new Error('RUN_DRILLDOWN did not emit a sendWorker effect'); }

  const resultMsg = await new Promise<Protocol.WorkerToUiMsgType>((resolve, reject) => {
    const timer = setTimeout(() => {
      unsubscribe();
      reject(new Error('runDrilldownThroughFsm: query:result timed out after 30 s'));
    }, 30_000);
    const unsubscribe = transport.onMessage((msg) => {
      if (msg.type === 'query:result' && msg.queryId === queryId) {
        clearTimeout(timer);
        unsubscribe();
        resolve(msg);
      }
    });
    transport.send(workerEffect.message);
  });

  const payload =
    resultMsg.type === 'query:result' && resultMsg.payload !== null && 'groupRoot' in resultMsg.payload
      ? resultMsg.payload
      : null;

  const finalState = machine.reduce(pendingState, {
    'payload': payload,
    'queryId': queryId,
    'type': 'DRILLDOWN_RESULT'
  }).state;

  return { 'state': finalState };
}

/** Dispatches RUN_DRILLDOWN and returns the pending state + the queryId, without awaiting the worker response — for the double-dispatch race test. */
function dispatchDrilldown(
  machine: AppMachine,
  state: AppStateType,
  transport: WorkerTransportInterface,
  pocketId: string
): { 'queryId': string; 'state': AppStateType } {
  const queryId = `dd-race-${String(Date.now())}-${String(Math.random())}`;
  const { effects, state: pendingState } = machine.reduce(state, {
    'drilldownConfig': DrillDownConfig.DEFAULT,
    'queryId': queryId,
    'scope': { 'kind': 'pocket', 'pocketId': pocketId },
    'type': 'RUN_DRILLDOWN'
  });
  const workerEffect = effects.find(
    (e): e is Extract<typeof e, { 'variant': 'sendWorker' }> => { return e.variant === 'sendWorker'; }
  );
  if (workerEffect === undefined) { throw new Error('RUN_DRILLDOWN did not emit a sendWorker effect'); }
  transport.send(workerEffect.message);
  return { 'queryId': queryId, 'state': pendingState };
}

function waitForQueryResult(transport: WorkerTransportInterface, queryId: string): Promise<Protocol.QueryResultMsgType> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      unsubscribe();
      reject(new Error(`waitForQueryResult: timed out after 30 s for queryId=${queryId}`));
    }, 30_000);
    const unsubscribe = transport.onMessage((msg) => {
      if (msg.type === 'query:result' && msg.queryId === queryId) {
        clearTimeout(timer);
        unsubscribe();
        resolve(msg);
      }
    });
  });
}

async function runInsightThroughFsm(
  machine: AppMachine,
  state: AppStateType,
  transport: WorkerTransportInterface,
  preset: string
): Promise<{ 'state': AppStateType }> {
  const queryId = `ins-roundtrip-${String(Date.now())}-${String(Math.random())}`;
  const { effects, state: pendingState } = machine.reduce(state, {
    'params': undefined,
    'preset': preset,
    'queryId': queryId,
    'type': 'RUN_INSIGHT'
  });
  const workerEffect = effects.find(
    (e): e is Extract<typeof e, { 'variant': 'sendWorker' }> => { return e.variant === 'sendWorker'; }
  );
  if (workerEffect === undefined) { throw new Error('RUN_INSIGHT did not emit a sendWorker effect'); }

  const resultMsg = await new Promise<Protocol.WorkerToUiMsgType>((resolve, reject) => {
    const timer = setTimeout(() => {
      unsubscribe();
      reject(new Error('runInsightThroughFsm: insight:result timed out after 30 s'));
    }, 30_000);
    const unsubscribe = transport.onMessage((msg) => {
      if (msg.type === 'insight:result' && msg.queryId === queryId) {
        clearTimeout(timer);
        unsubscribe();
        resolve(msg);
      }
    });
    transport.send(workerEffect.message);
  });

  if (resultMsg.type !== 'insight:result') { throw new Error(`expected insight:result, got ${resultMsg.type}`); }

  const finalState = machine.reduce(pendingState, {
    'columns': resultMsg.columns,
    'queryId': queryId,
    'ready': resultMsg.ready,
    'rows': resultMsg.rows,
    'type': 'INSIGHT_RESULT'
  }).state;

  return { 'state': finalState };
}

// ── Module-level setup: boot worker + real ingest once ───────────────────────

const transport = await buildInProcessTransport();
const sharedPockets = await ingestBundleWithPockets(transport, { 'count': 200, 'seed': 555555 });
if (sharedPockets.length === 0) {
  throw new Error('insight-drilldown-fsm-roundtrip: ingest produced no pockets');
}

function freshReadyState(machine: AppMachine): AppStateType {
  let state = machine.getInitialState();
  state = machine.reduce(state, { 'pockets': sharedPockets, 'type': 'AGGREGATE_DELTA' }).state;
  state = machine.reduce(state, { 'recordCount': sharedPockets.length, 'sampleCount': sharedPockets.length, 'type': 'LOAD_COMPLETE' }).state;
  state = machine.reduce(state, { 'entityCount': sharedPockets.length, 'quadCount': sharedPockets.length, 'type': 'REIFY_COMPLETE' }).state;
  state = machine.reduce(state, { 'type': 'EMBED_COMPLETE', 'vectorCount': sharedPockets.length }).state;
  return state;
}

// ── Test 1: single round trip lands and stays landed ────────────────────────

test('insight FSM round trip: a real result lands and is not clobbered by a subsequent unrelated worker message', async () => {
  const machine = new AppMachine();
  let state = freshReadyState(machine);

  // Find a preset that returns real, non-empty rows (mirrors the live report's
  // "Geo Value Pockets" — any preset with rows is sufficient to test clobber).
  const catalogResult = await new Promise<Protocol.InsightCatalogMsgType>((resolve, reject) => {
    const timer = setTimeout(() => { unsubscribe(); reject(new Error('insight:list timed out')); }, 15_000);
    const unsubscribe = transport.onMessage((msg) => {
      if (msg.type === 'insight:catalog') { clearTimeout(timer); unsubscribe(); resolve(msg); }
    });
    transport.send({ 'queryId': `cat-${String(Date.now())}`, 'type': 'insight:list' });
  });
  assert.ok(catalogResult.presets.length > 0, 'catalog must have at least one preset');

  let landedWithRows = false;
  for (const preset of catalogResult.presets) {
    const { state: nextState } = await runInsightThroughFsm(machine, state, transport, preset.id);
    state = nextState;
    if (state.insightResult !== null && state.insightResult.ready && state.insightResult.rows.length > 0) {
      landedWithRows = true;
      break;
    }
  }
  assert.ok(landedWithRows, 'at least one preset must return ready:true with real rows against this ingest');

  const landedResult = state.insightResult;
  assert.ok(landedResult !== null);
  const rowsBefore = landedResult.rows.length;

  // Simulate an unrelated worker message arriving AFTER the good result —
  // the exact shape of what a live session's background chatter (a late
  // aggregate:delta from re-scoring, a data:gap update) looks like.
  state = machine.reduce(state, { 'pockets': sharedPockets, 'type': 'AGGREGATE_DELTA' }).state;

  assert.ok(state.insightResult !== null, 'insightResult must NOT be cleared by an unrelated AGGREGATE_DELTA');
  assert.equal(state.insightResult.rows.length, rowsBefore, 'insightResult row count must be unchanged by an unrelated event');
  assert.equal(state.insightResult.ready, true, 'insightResult must still read ready:true after an unrelated event');
});

test('drilldown FSM round trip: a real result lands and is not clobbered by a subsequent unrelated worker message', async () => {
  const machine = new AppMachine();
  let state = freshReadyState(machine);

  // Prefer a pocket whose geohash isn't the unresolved '000' sentinel (a
  // separate, tracked gap — see drilldown-cap-eviction-e2e.test.ts) so this
  // test isolates the clobber question from the graph-membership question.
  const candidatePocket = [...state.pockets.values()].find((p) => { return p.h3Cell !== '000'; })
    ?? [...state.pockets.values()][0];
  assert.ok(candidatePocket !== undefined, 'must have at least one pocket');

  const { state: afterFirst } = await runDrilldownThroughFsm(machine, state, transport, candidatePocket.pocketId);
  state = afterFirst;
  assert.ok(state.drilldownTree !== null, `pocketId=${candidatePocket.pocketId} must have a non-null drilldownTree after a real round trip`);

  const treeBefore = state.drilldownTree;

  state = machine.reduce(state, { 'pockets': sharedPockets, 'type': 'AGGREGATE_DELTA' }).state;

  assert.equal(state.drilldownTree, treeBefore, 'drilldownTree reference must be unchanged by an unrelated AGGREGATE_DELTA (no clobber)');
});

// ── Test 2: double-dispatch race resolves to the SECOND (later) query ───────

test('insight FSM round trip: a double-dispatch race resolves to the second query\'s real result, not a stale one', async () => {
  const machine = new AppMachine();
  let state = freshReadyState(machine);

  const catalogResult = await new Promise<Protocol.InsightCatalogMsgType>((resolve, reject) => {
    const timer = setTimeout(() => { unsubscribe(); reject(new Error('insight:list timed out')); }, 15_000);
    const unsubscribe = transport.onMessage((msg) => {
      if (msg.type === 'insight:catalog') { clearTimeout(timer); unsubscribe(); resolve(msg); }
    });
    transport.send({ 'queryId': `cat2-${String(Date.now())}`, 'type': 'insight:list' });
  });
  const preset = catalogResult.presets[0];
  assert.ok(preset !== undefined, 'catalog must have at least one preset');

  // Dispatch the SAME preset twice back-to-back, before either resolves —
  // the exact race the F-U-8 staleness guard (insightStatus.queryId) exists
  // to handle. Both queryIds are unique per dispatch.
  const firstQueryId = `ins-race-1-${String(Date.now())}`;
  const first = machine.reduce(state, { 'params': undefined, 'preset': preset.id, 'queryId': firstQueryId, 'type': 'RUN_INSIGHT' });
  const firstEffect = first.effects.find((e): e is Extract<typeof e, { 'variant': 'sendWorker' }> => { return e.variant === 'sendWorker'; });
  assert.ok(firstEffect !== undefined);
  transport.send(firstEffect.message);
  state = first.state;

  const secondQueryId = `ins-race-2-${String(Date.now())}`;
  const second = machine.reduce(state, { 'params': undefined, 'preset': preset.id, 'queryId': secondQueryId, 'type': 'RUN_INSIGHT' });
  const secondEffect = second.effects.find((e): e is Extract<typeof e, { 'variant': 'sendWorker' }> => { return e.variant === 'sendWorker'; });
  assert.ok(secondEffect !== undefined);
  transport.send(secondEffect.message);
  state = second.state;

  assert.equal(state.insightStatus.status, 'loading');
  assert.equal((state.insightStatus as { 'queryId': string }).queryId, secondQueryId, 'insightStatus must track the SECOND dispatch\'s queryId after both fire');

  // Both requests are now in flight against the real worker; wait for both
  // responses (order not guaranteed) and feed each into the FSM as it lands.
  const responses = new Map<string, Protocol.InsightResultMsgType>();
  await new Promise<void>((resolve, reject) => {
    const timer = setTimeout(() => { unsubscribe(); reject(new Error('double-dispatch race: timed out waiting for both responses')); }, 30_000);
    const unsubscribe = transport.onMessage((msg) => {
      if (msg.type === 'insight:result' && (msg.queryId === firstQueryId || msg.queryId === secondQueryId)) {
        responses.set(msg.queryId, msg);
        if (responses.size === 2) { clearTimeout(timer); unsubscribe(); resolve(); }
      }
    });
  });

  // Feed the FIRST (stale) response in first — the guard must drop it.
  const firstResp = responses.get(firstQueryId);
  assert.ok(firstResp !== undefined);
  state = machine.reduce(state, {
    'columns': firstResp.columns, 'queryId': firstQueryId, 'ready': firstResp.ready, 'rows': firstResp.rows, 'type': 'INSIGHT_RESULT'
  }).state;

  assert.equal(state.insightResult, null, 'the stale (first) response must NOT populate insightResult — insightStatus.queryId points at the second dispatch');
  assert.equal(state.insightStatus.status, 'loading', 'insightStatus must still be loading (waiting on the second, real dispatch) after the stale response is dropped');

  // Now feed the SECOND (current) response — this one must land.
  const secondResp = responses.get(secondQueryId);
  assert.ok(secondResp !== undefined);
  state = machine.reduce(state, {
    'columns': secondResp.columns, 'queryId': secondQueryId, 'ready': secondResp.ready, 'rows': secondResp.rows, 'type': 'INSIGHT_RESULT'
  }).state;

  assert.ok(state.insightResult !== null, 'the second (current) response must populate insightResult');
  assert.equal(state.insightStatus.status, 'ready');
  assert.deepEqual(state.insightResult.rows, secondResp.rows, 'insightResult.rows must match the SECOND dispatch\'s real rows');
});
