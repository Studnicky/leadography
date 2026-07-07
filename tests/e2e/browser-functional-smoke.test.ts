/**
 * browser-functional-smoke.test.ts — non-layout functional acceptance smoke
 * for the browser-facing flows that CUR-4 tracks.
 *
 * This stays inside the repo's `node:test` + in-process worker pattern rather
 * than adding a browser automation dependency. It drives the same FSM events,
 * worker queries, command mapper, export serializers, and localStorage-backed
 * theme persistence that the UI runtime uses.
 *
 * Run: npx tsx --test tests/e2e/browser-functional-smoke.test.ts
 */

import assert from 'node:assert/strict';
import { test } from 'node:test';

import type { AppEffectType } from '../../src/app/machine/AppEffect.js';
import type { AppEventType } from '../../src/app/machine/AppEvent.js';
import type { AppStateType } from '../../src/app/machine/AppStateType.js';
import type { WorkerTransportInterface } from '../../src/app/runtime/WorkerTransport.js';
import type { Protocol } from '../../src/app/worker/protocol.js';

import { DrilldownScope } from '../../src/app/drilldown/DrilldownScope.js';
import { DataExport } from '../../src/app/lib/DataExport.js';
import { AppMachine } from '../../src/app/machine/AppMachine.js';
import { TimelineChartData } from '../../src/app/panels/TimelineChartData.js';
import { DrillDownConfig } from '../../src/drilldown/schema/DrillDownConfig.js';
import { MyrmActions } from '../../src/myrm/MyrmActions.js';
import { StorageKeys } from '../../src/storage/StorageKeys.js';
import { ThemePreference } from '../../src/storage/ThemePreference.js';
import {
  buildInProcessTransport,
  buildQueryClient,
  ingestBundleWithPockets,
  sendClear
} from '../support/inProcessWorker.js';

class LocalStorageMock {
  readonly #store = new Map<string, string>();

  getItem(key: string): string | null {
    return this.#store.get(key) ?? null;
  }

  setItem(key: string, value: string): void {
    this.#store.set(key, value);
  }

  removeItem(key: string): void {
    this.#store.delete(key);
  }

  clear(): void {
    this.#store.clear();
  }
}

Object.defineProperty(globalThis, 'localStorage', {
  'configurable': true,
  'value': new LocalStorageMock(),
  'writable': true
});

type SendWorkerEffectType = Extract<AppEffectType, { 'variant': 'sendWorker' }>;

function sendWorkerEffect(effects: readonly AppEffectType[]): SendWorkerEffectType {
  const effect = effects.find((candidate): candidate is SendWorkerEffectType => {
    return candidate.variant === 'sendWorker';
  });
  assert.ok(effect !== undefined, 'expected reducer to emit a sendWorker effect');
  return effect;
}

function waitForMessage<T extends Protocol.WorkerToUiMsgType>(
  transport: WorkerTransportInterface,
  matches: (msg: Protocol.WorkerToUiMsgType) => msg is T,
  timeoutMs: number
): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => {
      unsubscribe();
      reject(new Error(`waitForMessage: timed out after ${timeoutMs.toString()} ms`));
    }, timeoutMs);
    const unsubscribe = transport.onMessage((msg) => {
      if (!matches(msg)) {
        return;
      }
      clearTimeout(timer);
      unsubscribe();
      resolve(msg);
    });
  });
}

function reduceAll(machine: AppMachine, initial: AppStateType, events: readonly AppEventType[]): AppStateType {
  let state = initial;
  for (const event of events) {
    state = machine.reduce(state, event).state;
  }
  return state;
}

function loadPocketsIntoState(machine: AppMachine, pockets: readonly Protocol.GeoSegmentMetricsType[]): AppStateType {
  const recordCount = pockets.reduce((sum, pocket) => { return sum + pocket.count; }, 0);
  let state = machine.getInitialState();
  state = machine.reduce(state, { 'pockets': [...pockets], 'type': 'AGGREGATE_DELTA' }).state;
  state = machine.reduce(state, { 'dateWindow': null, 'recordCount': recordCount, 'sampleCount': recordCount, 'type': 'LOAD_COMPLETE' }).state;
  state = machine.reduce(state, { 'entityCount': recordCount, 'quadCount': recordCount, 'type': 'REIFY_COMPLETE' }).state;
  state = machine.reduce(state, { 'type': 'EMBED_COMPLETE', 'vectorCount': recordCount }).state;
  assert.equal(state.variant, 'ready', 'FSM reaches ready after ingest lifecycle events');
  assert.ok(state.pockets.size > 0, 'FSM holds ingested pockets');
  return state;
}

function queryContext(state: AppStateType): Parameters<typeof MyrmActions.toEvents>[4] {
  return {
    'drilldownConfig': state.drilldownConfig,
    'drilldownScope': state.drilldownScope,
    'groupBy': state.groupBy
  };
}

test('Browser functional smoke — ingest, graph, Ask, Myrm commands, timeline, exports, theme, and clear recovery', { 'timeout': 240_000 }, async () => {
  const transport = await buildInProcessTransport();
  await sendClear(transport);

  const pockets = await ingestBundleWithPockets(transport, { 'count': 120, 'seed': 20260704 });
  assert.ok(pockets.length > 0, 'demo ingest produces scored pockets');

  const machine = new AppMachine();
  let state = loadPocketsIntoState(machine, pockets);
  const queryClient = buildQueryClient(transport);

  const drilldownQueryId = 'browser-smoke-drilldown';
  const drilldownStep = machine.reduce(state, {
    'drilldownConfig': DrillDownConfig.DEFAULT,
    'queryId': drilldownQueryId,
    'scope': DrilldownScope.all(),
    'type': 'RUN_DRILLDOWN'
  });
  state = drilldownStep.state;
  sendWorkerEffect(drilldownStep.effects);
  const drilldownResult = await queryClient.query(
    { 'drilldownConfig': DrillDownConfig.DEFAULT, 'queryVariant': 'drilldown', 'scope': DrilldownScope.all() },
    30_000
  );
  const drilldownPayload =
    drilldownResult.payload !== null && 'groupRoot' in drilldownResult.payload
      ? drilldownResult.payload
      : null;
  state = machine.reduce(state, {
    'payload': drilldownPayload,
    'queryId': drilldownQueryId,
    'type': 'DRILLDOWN_RESULT'
  }).state;
  assert.equal(state.drilldownStatus.status, 'ready', 'drilldown resolves through the FSM');
  assert.ok((state.drilldownDiscovery?.availableProperties.length ?? 0) > 0, 'drilldown discovery exposes fields');

  const iriLookup = await queryClient.composeSparql({
    'query': 'SELECT ?record WHERE { GRAPH <urn:leadography:graph:data> { ?record ?p ?o . } } LIMIT 1'
  }, 30_000);
  assert.equal(iriLookup.error, null, 'guarded SPARQL lookup succeeds for a data-graph subject');
  const targetIri = iriLookup.rows[0]?.['record'];
  assert.ok(typeof targetIri === 'string' && targetIri.length > 0, 'data graph lookup returns a graph sample IRI');

  for (const mode of ['2d', '3d', 'graph'] as const) {
    state = machine.reduce(state, { 'mode': mode, 'type': 'SET_MAP_MODE' }).state;
    assert.equal(state.mapMode, mode, `map mode switches to ${mode}`);
  }

  const graphResult = await queryClient.graph({
    'depth': 1,
    'drilldownConfig': state.drilldownConfig,
    'entityIri': targetIri,
    'limit': 25,
    'scope': state.drilldownScope ?? DrilldownScope.all()
  }, 30_000);
  assert.ok(
    graphResult.subgraph.nodes.some((node) => { return node.iri === targetIri && node.class !== 'unknown'; }),
    'graph query resolves the sampled record before clear'
  );

  const semanticEvents = MyrmActions.toEvents(
    'show-search',
    { 'queryText': 'meta campaign leads', 'topK': 5 },
    () => { return null; },
    () => { return 'browser-smoke-ask'; },
    queryContext(state)
  );
  assert.equal(semanticEvents.length, 2, 'show-search maps to ASK_SEMANTIC plus bottom-tab navigation');
  const semanticEvent = semanticEvents[0];
  const navigationEvent = semanticEvents[1];
  assert.ok(semanticEvent !== undefined && semanticEvent.type === 'ASK_SEMANTIC');
  assert.ok(navigationEvent !== undefined);
  const askStep = machine.reduce(state, semanticEvent);
  state = askStep.state;
  transport.send(sendWorkerEffect(askStep.effects).message);
  const semanticResult = await waitForMessage(
    transport,
    (msg): msg is Protocol.SemanticResultMsgType => {
      return msg.type === 'semantic:result' && msg.queryId === semanticEvent.queryId;
    },
    30_000
  );
  state = reduceAll(machine, state, [
    { 'hits': semanticResult.hits, 'queryId': semanticResult.queryId, 'type': 'SEMANTIC_RESULT' },
    navigationEvent
  ]);
  assert.equal(state.askStatus.status, 'ready', 'Ask semantic query resolves through the FSM');
  assert.equal(state.ui.bottomTab, 'enrichments', 'Ask command opens the Enrichments tab');

  const commandEvents = [
    ...MyrmActions.toEvents('set-bottom-tab', { 'tab': 'pockets' }, () => { return null; }, () => { return 'browser-smoke-tab'; }, queryContext(state)),
    ...MyrmActions.toEvents('set-table-view', { 'id': 'pockets', 'patch': { 'sorting': [{ 'desc': true, 'id': 'score' }] } }, () => { return null; }, () => { return 'browser-smoke-table'; }, queryContext(state)),
    ...MyrmActions.toEvents('set-theme', { 'mode': 'light', 'seeds': ['#101010', '#AA3333'] }, () => { return null; }, () => { return 'browser-smoke-theme'; }, queryContext(state)),
    ...MyrmActions.toEvents('export-download', {}, () => { return null; }, () => { return 'browser-smoke-export'; }, queryContext(state))
  ];
  state = reduceAll(machine, state, commandEvents);
  assert.equal(state.ui.bottomTab, 'pockets', 'Myrm set-bottom-tab command applies');
  assert.deepEqual(state.tableViews['pockets']?.sorting, [{ 'desc': true, 'id': 'score' }], 'Myrm table sorting command persists in FSM table state');
  assert.deepEqual(state.theme, { 'mode': 'light', 'schema': 'leadography', 'seeds': ['#101010', '#AA3333'] }, 'Myrm theme command applies to FSM state');
  assert.ok(
    machine.reduce(state, { 'type': 'GENERATE_DOWNLOAD' }).effects.some((effect) => { return effect.variant === 'streamDownload'; }),
    'download command emits the shared stream-download effect'
  );

  ThemePreference.save(state.theme);
  assert.deepEqual(ThemePreference.load(), state.theme, 'theme preference persists through localStorage');
  assert.equal(StorageKeys.THEME, 'leadography-theme', 'browser theme storage key remains stable');

  const exportRows = [...state.pockets.values()].slice(0, 2).map((pocket) => {
    return { 'count': pocket.count, 'pocketId': pocket.pocketId, 'score': pocket.score, 'tier': pocket.tier };
  });
  assert.match(DataExport.toCsv(exportRows, ['pocketId', 'tier']), /^pocketId,tier\r\n/u, 'CSV export uses requested column order');
  assert.doesNotThrow(() => { JSON.parse(DataExport.toJson(exportRows)); }, 'JSON export is parseable');
  assert.equal(DataExport.toNdjson(exportRows).split('\n').length, exportRows.length + 1, 'NDJSON export emits one row per line plus trailing newline');

  const timelineQueryId = 'browser-smoke-timeline';
  const timelineStep = machine.reduce(state, { 'queryId': timelineQueryId, 'type': 'REQUEST_TIMELINE' });
  state = timelineStep.state;
  transport.send(sendWorkerEffect(timelineStep.effects).message);
  const timelineResult = await waitForMessage(
    transport,
    (msg): msg is Protocol.TimelineResultMsgType => {
      return msg.type === 'timeline:result' && msg.queryId === timelineQueryId;
    },
    30_000
  );
  state = machine.reduce(state, {
    'buckets': timelineResult.buckets,
    'queryId': timelineQueryId,
    'range': timelineResult.range,
    'type': 'TIMELINE_RESULT'
  }).state;
  assert.equal(state.timelineStatus.status, 'ready', 'timeline query resolves through the FSM');
  assert.ok(timelineResult.range.maxMs >= timelineResult.range.minMs, 'timeline range is ordered');
  assert.deepEqual(TimelineChartData.seriesFrom(timelineResult.buckets), TimelineChartData.seriesFrom(timelineResult.buckets), 'timeline chart data is deterministic');
  state = reduceAll(machine, state, [
    { 'type': 'PLAY' },
    { 'type': 'PAUSE' },
    { 'cursorMs': timelineResult.range.minMs, 'type': 'SEEK' },
    { 'type': 'STOP_PLAYBACK' }
  ]);
  assert.equal(state.playState, 'idle', 'timeline playback returns to idle after stop');
  assert.equal(state.playCursorMs, timelineResult.range.minMs, 'timeline stop resets cursor to range start');

  await sendClear(transport);
  const clearedGraph = await queryClient.graph({
    'depth': 1,
    'drilldownConfig': DrillDownConfig.DEFAULT,
    'entityIri': targetIri,
    'limit': 25,
    'scope': DrilldownScope.all()
  }, 30_000);
  const clearedNode = clearedGraph.subgraph.nodes.find((node) => { return node.iri === targetIri; });
  if (clearedNode !== undefined) {
    assert.equal(clearedNode.class, 'unknown', 'graph clear recovery does not replay stale hydrated record data');
  }
  assert.equal(clearedGraph.subgraph.edges.length, 0, 'graph clear recovery does not replay stale hydrated edges');
});
