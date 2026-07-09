/**
 * worker-runtime-migration-batch3-e2e.test.ts — Migration Batch 3 proof:
 * query-graph:query, compose-sparql:query, graph:query,
 * explain-bad-data:query, records:viewport, pockets:geohash-lod,
 * pockets:windowed, timeline:query, semantic:query, myrm:intent:query now
 * dispatch through `WorkerMachine`/`WorkerRuntime` instead of worker.ts's
 * if-chain calling their old handlers directly.
 *
 * All ten are *bridge* migrations (see `WorkerEffectType.ts`'s module doc):
 * each reducer only decides the effect runs; the effect handler delegates to
 * the exact same unmodified handler class the old if-chain called.
 * `semantic:query` stays wrapped in the same `QueryErrorGuard.run(..., 'ask', ...)`;
 * `timeline:query`/`pockets:windowed`/`pockets:geohash-lod` stay wrapped in
 * `QueryErrorGuard.run(..., 'timeline', ...)`; `timeline:query`'s bridge
 * closure also still sets worker.ts's `lastTimelineQuery` before running,
 * matching the old if-branch's exact side effect (`RepostStaleProjections`
 * replays it after config changes).
 *
 * Three layers, matching this repo's E2E-only, no-mock style and the
 * Batch 1/2 test files' pattern:
 *   1. `WorkerMachine.reduce` — pure reducer output for each of the 10 event
 *      types (effect shape/payload only, no I/O).
 *   2. A standalone `WorkerRuntime` with fake bridge dependencies (capturing
 *      calls) — proves each effect handler calls the right injected
 *      dependency with the exact original message.
 *   3. The REAL worker.ts dispatcher, driven through
 *      `tests/support/inProcessWorker.ts`'s in-process transport — proves
 *      the actual live-wire swap works end to end. Most run against an
 *      empty (post-clear) worker, which is a real, cheap, legitimate code
 *      path (no detached graph store / no pocket projections yet) rather
 *      than a shortcut; `pockets:geohash-lod` gets a real-ingest proof
 *      (like Batch 1's set-cap / Batch 2's arcs:associations tests) since
 *      it reads `activePocketRuntimeState`/`activeSampleRuntimeState`
 *      directly (no graph store needed) and is cheap to exercise for real.
 *
 * Run: npx tsx --test tests/e2e/worker-runtime-migration-batch3-e2e.test.ts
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

const worldViewport: Protocol.MapViewportGeometryType = {
  'height': 1,
  'key': 'world|1|1|-90.000000|90.000000|0.000000|-180.000000:180.000000',
  'latMax': 90,
  'latMin': -90,
  'lngIntervals': [{ 'maxLng': 180, 'minLng': -180 }],
  'mode': '2d',
  'normalizedCenterLng': 0,
  'strategy': 'mercator-bbox',
  'width': 1
};

// ── Layer 1: pure reducer output ────────────────────────────────────────────

test('WorkerMachine.reduce: query-graph:query emits queryGraphQuery effect carrying the exact original message', () => {
  const machine = new WorkerMachine();
  const state = WorkerInitialState.make();
  const event: Protocol.QueryGraphQueryMsgType = { 'entityType': 'geo_segment', 'filters': [], 'queryId': 'qg-1', 'type': 'query-graph:query' };
  const step = machine.reduce(state, event);

  assert.equal(step.state, state);
  assert.deepEqual(step.effects, [{ 'message': event, 'variant': 'queryGraphQuery' }]);
});

test('WorkerMachine.reduce: compose-sparql:query emits composeSparqlQuery effect carrying the exact original message', () => {
  const machine = new WorkerMachine();
  const state = WorkerInitialState.make();
  const event: Protocol.ComposeSparqlQueryMsgType = { 'query': 'SELECT * WHERE { ?s ?p ?o } LIMIT 1', 'queryId': 'cs-1', 'type': 'compose-sparql:query' };
  const step = machine.reduce(state, event);

  assert.equal(step.state, state);
  assert.deepEqual(step.effects, [{ 'message': event, 'variant': 'composeSparqlQuery' }]);
});

test('WorkerMachine.reduce: graph:query emits graphQuery effect carrying the exact original message', () => {
  const machine = new WorkerMachine();
  const state = WorkerInitialState.make();
  const event: Protocol.GraphQueryMsgType = {
    'depth': 1,
    'drilldownConfig': DrillDownConfig.DEFAULT,
    'entityIri': 'urn:leadography:record:click:abc',
    'queryId': 'gq-1',
    'scope': DrilldownScope.all(),
    'type': 'graph:query'
  };
  const step = machine.reduce(state, event);

  assert.equal(step.state, state);
  assert.deepEqual(step.effects, [{ 'message': event, 'variant': 'graphQuery' }]);
});

test('WorkerMachine.reduce: explain-bad-data:query emits explainBadDataQuery effect carrying the exact original message', () => {
  const machine = new WorkerMachine();
  const state = WorkerInitialState.make();
  const event: Protocol.ExplainBadDataQueryMsgType = { 'queryId': 'ebd-1', 'type': 'explain-bad-data:query' };
  const step = machine.reduce(state, event);

  assert.equal(step.state, state);
  assert.deepEqual(step.effects, [{ 'message': event, 'variant': 'explainBadDataQuery' }]);
});

test('WorkerMachine.reduce: records:viewport emits viewportRecordsQuery effect carrying the exact original message', () => {
  const machine = new WorkerMachine();
  const state = WorkerInitialState.make();
  const event: Protocol.ViewportRecordsQueryMsgType = {
    'context': mapQueryContext,
    'dateWindow': null,
    'queryId': 'vr-1',
    'scope': DrilldownScope.all(),
    'type': 'records:viewport',
    'viewport': worldViewport
  };
  const step = machine.reduce(state, event);

  assert.equal(step.state, state);
  assert.deepEqual(step.effects, [{ 'message': event, 'variant': 'viewportRecordsQuery' }]);
});

test('WorkerMachine.reduce: pockets:geohash-lod emits geohashLodQuery effect carrying the exact original message', () => {
  const machine = new WorkerMachine();
  const state = WorkerInitialState.make();
  const event: Protocol.GeohashLodQueryMsgType = {
    'context': mapQueryContext,
    'pocketIds': [],
    'precision': 3,
    'queryId': 'ghl-1',
    'type': 'pockets:geohash-lod',
    'viewport': worldViewport
  };
  const step = machine.reduce(state, event);

  assert.equal(step.state, state);
  assert.deepEqual(step.effects, [{ 'message': event, 'variant': 'geohashLodQuery' }]);
});

test('WorkerMachine.reduce: pockets:windowed emits windowedPocketsQuery effect carrying the exact original message', () => {
  const machine = new WorkerMachine();
  const state = WorkerInitialState.make();
  const event: Protocol.WindowedPocketsQueryMsgType = {
    'context': mapQueryContext,
    'end': 2000,
    'pocketIds': [],
    'property': 'occurredAtEpochMs',
    'queryId': 'wp-1',
    'start': 1000,
    'type': 'pockets:windowed'
  };
  const step = machine.reduce(state, event);

  assert.equal(step.state, state);
  assert.deepEqual(step.effects, [{ 'message': event, 'variant': 'windowedPocketsQuery' }]);
});

test('WorkerMachine.reduce: timeline:query emits timelineQuery effect carrying the exact original message', () => {
  const machine = new WorkerMachine();
  const state = WorkerInitialState.make();
  const event: Protocol.TimelineQueryMsgType = {
    'drilldownConfig': DrillDownConfig.DEFAULT,
    'queryId': 'tl-1',
    'scope': DrilldownScope.all(),
    'type': 'timeline:query'
  };
  const step = machine.reduce(state, event);

  assert.equal(step.state, state);
  assert.deepEqual(step.effects, [{ 'message': event, 'variant': 'timelineQuery' }]);
});

test('WorkerMachine.reduce: semantic:query emits semanticQuery effect carrying the exact original message', () => {
  const machine = new WorkerMachine();
  const state = WorkerInitialState.make();
  const event: Protocol.SemanticQueryMsgType = { 'queryId': 'sq-1', 'queryText': 'top publishers', 'type': 'semantic:query' };
  const step = machine.reduce(state, event);

  assert.equal(step.state, state);
  assert.deepEqual(step.effects, [{ 'message': event, 'variant': 'semanticQuery' }]);
});

test('WorkerMachine.reduce: myrm:intent:query emits myrmIntentQuery effect carrying the exact original message', () => {
  const machine = new WorkerMachine();
  const state = WorkerInitialState.make();
  const event: Protocol.MyrmIntentQueryMsgType = { 'queryId': 'mi-1', 'queryText': 'what is happening', 'type': 'myrm:intent:query' };
  const step = machine.reduce(state, event);

  assert.equal(step.state, state);
  assert.deepEqual(step.effects, [{ 'message': event, 'variant': 'myrmIntentQuery' }]);
});

// ── Layer 2: WorkerRuntime with fake bridge dependencies ───────────────────

test('WorkerRuntime: each Batch 3 bridge effect calls its injected dependency with the exact original message', async () => {
  const received: Record<string, unknown> = {};

  const runtime = new WorkerRuntime(makeWorkerRuntimeDependencies({
    'runComposeSparqlQuery': async (message) => { received['composeSparqlQuery'] = message; },
    'runExplainBadDataQuery': async (message) => { received['explainBadDataQuery'] = message; },
    'runGeohashLodQuery': (message) => { received['geohashLodQuery'] = message; },
    'runGraphQuery': async (message) => { received['graphQuery'] = message; },
    'runMyrmIntentQuery': async (message) => { received['myrmIntentQuery'] = message; },
    'runQueryGraphQuery': async (message) => { received['queryGraphQuery'] = message; },
    'runSemanticQuery': async (message) => { received['semanticQuery'] = message; },
    'runTimelineQuery': async (message) => { received['timelineQuery'] = message; },
    'runViewportRecordsQuery': async (message) => { received['viewportRecordsQuery'] = message; },
    'runWindowedPocketsQuery': async (message) => { received['windowedPocketsQuery'] = message; }
  }));
  runtime.start();

  const queryGraph: Protocol.QueryGraphQueryMsgType = { 'entityType': 'geo_segment', 'filters': [], 'queryId': 'qg-2', 'type': 'query-graph:query' };
  await runtime.dispatch(queryGraph);
  assert.deepEqual(received['queryGraphQuery'], queryGraph);

  const composeSparql: Protocol.ComposeSparqlQueryMsgType = { 'query': 'SELECT * WHERE { ?s ?p ?o }', 'queryId': 'cs-2', 'type': 'compose-sparql:query' };
  await runtime.dispatch(composeSparql);
  assert.deepEqual(received['composeSparqlQuery'], composeSparql);

  const graphQuery: Protocol.GraphQueryMsgType = {
    'depth': 1,
    'drilldownConfig': DrillDownConfig.DEFAULT,
    'entityIri': 'urn:leadography:record:click:xyz',
    'queryId': 'gq-2',
    'scope': DrilldownScope.all(),
    'type': 'graph:query'
  };
  await runtime.dispatch(graphQuery);
  assert.deepEqual(received['graphQuery'], graphQuery);

  const explainBadData: Protocol.ExplainBadDataQueryMsgType = { 'queryId': 'ebd-2', 'type': 'explain-bad-data:query' };
  await runtime.dispatch(explainBadData);
  assert.deepEqual(received['explainBadDataQuery'], explainBadData);

  const viewportRecords: Protocol.ViewportRecordsQueryMsgType = {
    'context': mapQueryContext,
    'dateWindow': null,
    'queryId': 'vr-2',
    'scope': DrilldownScope.all(),
    'type': 'records:viewport',
    'viewport': worldViewport
  };
  await runtime.dispatch(viewportRecords);
  assert.deepEqual(received['viewportRecordsQuery'], viewportRecords);

  const geohashLod: Protocol.GeohashLodQueryMsgType = {
    'context': mapQueryContext,
    'pocketIds': [],
    'precision': 3,
    'queryId': 'ghl-2',
    'type': 'pockets:geohash-lod',
    'viewport': worldViewport
  };
  await runtime.dispatch(geohashLod);
  assert.deepEqual(received['geohashLodQuery'], geohashLod);

  const windowedPockets: Protocol.WindowedPocketsQueryMsgType = {
    'context': mapQueryContext,
    'end': 2000,
    'pocketIds': [],
    'property': 'occurredAtEpochMs',
    'queryId': 'wp-2',
    'start': 1000,
    'type': 'pockets:windowed'
  };
  await runtime.dispatch(windowedPockets);
  assert.deepEqual(received['windowedPocketsQuery'], windowedPockets);

  const timelineQuery: Protocol.TimelineQueryMsgType = {
    'drilldownConfig': DrillDownConfig.DEFAULT,
    'queryId': 'tl-2',
    'scope': DrilldownScope.all(),
    'type': 'timeline:query'
  };
  await runtime.dispatch(timelineQuery);
  assert.deepEqual(received['timelineQuery'], timelineQuery);

  const semanticQuery: Protocol.SemanticQueryMsgType = { 'queryId': 'sq-2', 'queryText': 'top publishers', 'type': 'semantic:query' };
  await runtime.dispatch(semanticQuery);
  assert.deepEqual(received['semanticQuery'], semanticQuery);

  const myrmIntentQuery: Protocol.MyrmIntentQueryMsgType = { 'queryId': 'mi-2', 'queryText': 'what is happening', 'type': 'myrm:intent:query' };
  await runtime.dispatch(myrmIntentQuery);
  assert.deepEqual(received['myrmIntentQuery'], myrmIntentQuery);

  runtime.stop();
});

// ── Layer 3: the real worker.ts dispatcher, swapped ─────────────────────────

test('live worker.ts: query-graph/compose-sparql/graph/explain-bad-data/records:viewport dispatch through the swapped path against an empty (no graph store) worker', async () => {
  const transport: WorkerTransportInterface = await buildInProcessTransport();
  await sendClear(transport);

  const queryGraphResult = await new Promise<Protocol.QueryGraphResultMsgType>((resolve) => {
    const unsubscribe = transport.onMessage((msg) => {
      if (msg.type === 'query-graph:result') { unsubscribe(); resolve(msg); }
    });
    transport.send({ 'entityType': 'geo_segment', 'filters': [], 'queryId': 'live-qg-1', 'type': 'query-graph:query' });
  });
  assert.deepEqual(queryGraphResult, { 'columns': [], 'queryId': 'live-qg-1', 'rows': [], 'type': 'query-graph:result' });

  const graphResult = await new Promise<Protocol.GraphResultMsgType>((resolve) => {
    const unsubscribe = transport.onMessage((msg) => {
      if (msg.type === 'graph:result') { unsubscribe(); resolve(msg); }
    });
    transport.send({
      'depth': 1,
      'drilldownConfig': DrillDownConfig.DEFAULT,
      'entityIri': 'urn:leadography:record:click:none',
      'queryId': 'live-gq-1',
      'scope': DrilldownScope.all(),
      'type': 'graph:query'
    });
  });
  assert.equal(graphResult.queryId, 'live-gq-1');
  assert.deepEqual(graphResult.subgraph, { 'depth': 0, 'edges': [], 'nodes': [], 'nodesExplored': 0 });

  const explainResult = await new Promise<Protocol.ExplainBadDataResultMsgType>((resolve) => {
    const unsubscribe = transport.onMessage((msg) => {
      if (msg.type === 'explain-bad-data:result') { unsubscribe(); resolve(msg); }
    });
    transport.send({ 'queryId': 'live-ebd-1', 'type': 'explain-bad-data:query' });
  });
  assert.equal(explainResult.queryId, 'live-ebd-1');
  assert.deepEqual(explainResult.result, { 'aggregation': { 'byReason': {}, 'byStage': {} }, 'entries': [], 'total': 0 });

  const composeSparqlResult = await new Promise<Protocol.ComposeSparqlResultMsgType>((resolve) => {
    const unsubscribe = transport.onMessage((msg) => {
      if (msg.type === 'compose-sparql:result') { unsubscribe(); resolve(msg); }
    });
    transport.send({ 'query': 'SELECT * WHERE { ?s ?p ?o } LIMIT 1', 'queryId': 'live-cs-1', 'type': 'compose-sparql:query' });
  });
  assert.equal(composeSparqlResult.queryId, 'live-cs-1');

  const viewportRecordsResult = await new Promise<Protocol.ViewportRecordsResultMsgType>((resolve) => {
    const unsubscribe = transport.onMessage((msg) => {
      if (msg.type === 'records:viewport:result') { unsubscribe(); resolve(msg); }
    });
    transport.send({
      'context': mapQueryContext,
      'dateWindow': null,
      'queryId': 'live-vr-1',
      'scope': DrilldownScope.all(),
      'type': 'records:viewport',
      'viewport': worldViewport
    });
  });
  assert.equal(viewportRecordsResult.queryId, 'live-vr-1');
});

test('live worker.ts: timeline:query, pockets:windowed dispatch through the swapped (still QueryErrorGuard-wrapped) path against an empty worker', async () => {
  const transport: WorkerTransportInterface = await buildInProcessTransport();
  await sendClear(transport);

  const timelineResult = await new Promise<Protocol.TimelineResultMsgType>((resolve) => {
    const unsubscribe = transport.onMessage((msg) => {
      if (msg.type === 'timeline:result') { unsubscribe(); resolve(msg); }
    });
    transport.send({
      'drilldownConfig': DrillDownConfig.DEFAULT,
      'queryId': 'live-tl-1',
      'scope': DrilldownScope.all(),
      'type': 'timeline:query'
    });
  });
  assert.deepEqual(timelineResult, { 'buckets': [], 'queryId': 'live-tl-1', 'range': { 'maxMs': 0, 'minMs': 0 }, 'type': 'timeline:result' });

  const windowedResult = await new Promise<Protocol.WindowedPocketsResultMsgType>((resolve) => {
    const unsubscribe = transport.onMessage((msg) => {
      if (msg.type === 'pockets:windowed:result') { unsubscribe(); resolve(msg); }
    });
    transport.send({
      'context': mapQueryContext,
      'end': 2000,
      'pocketIds': ['does-not-exist'],
      'property': 'occurredAtEpochMs',
      'queryId': 'live-wp-1',
      'start': 1000,
      'type': 'pockets:windowed'
    });
  });
  assert.deepEqual(windowedResult, { 'context': mapQueryContext, 'densities': [], 'queryId': 'live-wp-1', 'type': 'pockets:windowed:result' });
});

test('live worker.ts: semantic:query, myrm:intent:query dispatch through the swapped path against an empty worker', async () => {
  const transport: WorkerTransportInterface = await buildInProcessTransport();
  await sendClear(transport);

  const semanticResult = await new Promise<Protocol.SemanticResultMsgType>((resolve) => {
    const unsubscribe = transport.onMessage((msg) => {
      if (msg.type === 'semantic:result') { unsubscribe(); resolve(msg); }
    });
    transport.send({ 'queryId': 'live-sq-1', 'queryText': 'top publishers', 'type': 'semantic:query' });
  });
  assert.deepEqual(semanticResult, { 'hits': [], 'queryId': 'live-sq-1', 'type': 'semantic:result' });

  const myrmIntentResult = await new Promise<Protocol.MyrmIntentResultMsgType>((resolve) => {
    const unsubscribe = transport.onMessage((msg) => {
      if (msg.type === 'myrm:intent:result') { unsubscribe(); resolve(msg); }
    });
    transport.send({ 'queryId': 'live-mi-1', 'queryText': 'what is happening', 'type': 'myrm:intent:query' });
  });
  assert.equal(myrmIntentResult.queryId, 'live-mi-1');
  assert.ok(Array.isArray(myrmIntentResult.hits));
});

test('live worker.ts: pockets:geohash-lod against a real ingested dataset actually re-runs GeohashLodQueryHandler through the swapped dispatch', async () => {
  const transport: WorkerTransportInterface = await buildInProcessTransport();
  await sendClear(transport);

  const pockets: Protocol.GeoSegmentMetricsType[] = [];
  const unsubscribeDelta = transport.onMessage((msg) => {
    if (msg.type === 'aggregate:delta') {
      for (const pocket of msg.pockets) { pockets.push(pocket); }
    }
  });
  await ingestBundle(transport, { 'count': 40, 'seed': 24680 });
  unsubscribeDelta();
  assert.ok(pockets.length > 0, 'seeded ingest produced at least one pocket');

  const result = await new Promise<Protocol.GeohashLodResultMsgType>((resolve) => {
    const unsubscribe = transport.onMessage((msg) => {
      if (msg.type === 'pockets:geohash-lod:result') { unsubscribe(); resolve(msg); }
    });
    transport.send({
      'context': mapQueryContext,
      'pocketIds': pockets.map((p) => { return p.pocketId; }),
      'precision': 3,
      'queryId': 'live-ghl-1',
      'type': 'pockets:geohash-lod',
      'viewport': worldViewport
    });
  });

  assert.equal(result.queryId, 'live-ghl-1');
  assert.deepEqual(result.context, mapQueryContext);
  assert.ok(Array.isArray(result.cells));
});
