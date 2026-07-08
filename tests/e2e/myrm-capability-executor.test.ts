/**
 * Unit tests for MyrmCapabilityExecutor's trace-lineage and provenance handlers.
 */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import type { SchemaMappingProposalType } from '../../src/app/machine/SchemaMappingProposalType.js';
import type { SourceDetectionType } from '../../src/app/machine/SourceDetectionType.js';
import type { Protocol } from '../../src/app/worker/protocol.js';

import { DrilldownScope } from '../../src/app/drilldown/DrilldownScope.js';
import type { GeohashLodVisibilityType } from '../../src/app/machine/GeohashLodVisibilityType.js';
import type { MapLayerVisibilityType } from '../../src/app/machine/MapLayerVisibilityType.js';
import type { MapModeType } from '../../src/app/machine/MapModeType.js';
import { MyrmCapabilityExecutor } from '../../src/app/myrm/MyrmCapabilityExecutor.js';
import { MyrmState } from '../../src/app/myrm/MyrmState.js';
import { DrillDownConfig } from '../../src/drilldown/schema/DrillDownConfig.js';
import { ConfigEntity } from '../../src/schemas/config/ConfigEntity.js';

function makePocket(overrides: Partial<Protocol.GeoSegmentMetricsType>): Protocol.GeoSegmentMetricsType {
  return {
    'campaignIds': [],
    'count': 10,
    'country': 'US',
    'daypart': null,
    'device': null,
    'geoType': 'derived',
    'geohashCell': '8928308280fffff',
    'lat': 32.7767,
    'lng': -96.797,
    'offer': null,
    'page': null,
    'pocketId': 'geo:us:tx:dallas',
    'sampleIris': ['urn:leadography:record:click:abc123'],
    'score': 0.9,
    'source': null,
    'sourceRows': [],
    'tier': 'scale',
    ...overrides
  };
}

function makeState(
  pockets: Protocol.GeoSegmentMetricsType[],
  overrides?: {
    'drilldownConfig'?: DrillDownConfig.Type;
    'drilldownScope'?: Protocol.DrilldownScopeType | null;
    'geohashLod'?: GeohashLodVisibilityType;
    'groupBy'?: readonly string[];
    'layerVisibility'?: MapLayerVisibilityType;
    'mapMode'?: MapModeType;
    'mapReady'?: boolean;
    'pendingSchemaMapping'?: Map<string, SchemaMappingProposalType>;
    'pendingSourceConfirm'?: Map<string, SourceDetectionType>;
    'recordCount'?: number;
    'selectedPocketId'?: string | null;
    'tripsVisible'?: boolean;
  }
): MyrmState {
  return MyrmState.create({
    'anomalies': [],
    'config': ConfigEntity.CONFIG_DEFAULTS,
    'conversation': [],
    'drilldownConfig': overrides?.drilldownConfig ?? DrillDownConfig.DEFAULT,
    'drilldownScope': overrides?.drilldownScope ?? DrilldownScope.all(),
    ...(overrides?.geohashLod !== undefined ? { 'geohashLod': overrides.geohashLod } : {}),
    'groupBy': overrides?.groupBy ?? [],
    ...(overrides?.layerVisibility !== undefined ? { 'layerVisibility': overrides.layerVisibility } : {}),
    ...(overrides?.mapMode !== undefined ? { 'mapMode': overrides.mapMode } : {}),
    ...(overrides?.mapReady !== undefined ? { 'mapReady': overrides.mapReady } : {}),
    'pendingSchemaMapping': overrides?.pendingSchemaMapping ?? new Map(),
    'pendingSourceConfirm': overrides?.pendingSourceConfirm ?? new Map(),
    'pockets': pockets,
    'question': 'test question',
    ...(overrides?.recordCount !== undefined ? { 'recordCount': overrides.recordCount } : {}),
    ...(overrides?.selectedPocketId !== undefined ? { 'selectedPocketId': overrides.selectedPocketId } : {}),
    ...(overrides?.tripsVisible !== undefined ? { 'tripsVisible': overrides.tripsVisible } : {})
  });
}

type LineageCallType = { 'entityIri': string };
type QueryCallType =
  | Omit<Protocol.DrilldownQueryMsgType, 'queryId' | 'type'>
  | Omit<Protocol.EvidenceQueryMsgType, 'queryId' | 'type'>;
type QueryGraphCallType = Omit<Protocol.QueryGraphQueryMsgType, 'queryId' | 'type'>;
type ComposeSparqlCallType = Omit<Protocol.ComposeSparqlQueryMsgType, 'queryId' | 'type'>;

function makeDeps(overrides?: {
  'composeSparqlResult'?: Protocol.ComposeSparqlResultMsgType;
  'lineageResult'?: Protocol.LineageResultMsgType;
  'lookup'?: (pocketId: string) => { 'lat': number; 'lng': number } | null;
  'onComposeSparql'?: (args: ComposeSparqlCallType) => void;
  'onLineage'?: (args: LineageCallType) => void;
  'onQuery'?: (args: QueryCallType) => void;
  'onQueryGraph'?: (args: QueryGraphCallType) => void;
  'queryGraphResult'?: Protocol.QueryGraphResultMsgType;
  'queryResult'?: Protocol.QueryResultMsgType;
}): {
  'llm': { 'chat': () => Promise<never> };
  'lookup': (pocketId: string) => { 'lat': number; 'lng': number } | null;
  'makeQueryId': () => string;
  'queryClient': {
    'composeSparql': (args: ComposeSparqlCallType) => Promise<Protocol.ComposeSparqlResultMsgType>;
    'explainBadData': () => Promise<never>;
    'graph': () => Promise<never>;
    'insight': () => Promise<never>;
    'insightList': () => Promise<never>;
    'lineage': (args: LineageCallType) => Promise<Protocol.LineageResultMsgType>;
      'query': (args: QueryCallType) => Promise<Protocol.QueryResultMsgType>;
    'queryGraph': (args: QueryGraphCallType) => Promise<Protocol.QueryGraphResultMsgType>;
    'semantic': () => Promise<never>;
  };
} {
  const lineageResult: Protocol.LineageResultMsgType = overrides?.lineageResult ?? {
    'entries': [],
    'queryId': 'q1',
    'type': 'lineage:result'
  };
  const queryResult: Protocol.QueryResultMsgType = overrides?.queryResult ?? {
    'payload': null,
    'queryId': 'q1',
    'type': 'query:result'
  };
  const queryGraphResult: Protocol.QueryGraphResultMsgType = overrides?.queryGraphResult ?? {
    'columns': [],
    'queryId': 'q1',
    'rows': [],
    'type': 'query-graph:result'
  };
  const composeSparqlResult: Protocol.ComposeSparqlResultMsgType = overrides?.composeSparqlResult ?? {
    'columns': [],
    'error': null,
    'queryId': 'q1',
    'rows': [],
    'type': 'compose-sparql:result'
  };
  return {
    'llm': { 'chat': () => { return Promise.reject(new Error('not implemented')); } },
    'lookup': overrides?.lookup ?? (() => { return null; }),
    'makeQueryId': () => { return 'q1'; },
    'queryClient': {
      'composeSparql': (args: ComposeSparqlCallType) => {
        overrides?.onComposeSparql?.(args);
        return Promise.resolve(composeSparqlResult);
      },
      'explainBadData': () => { return Promise.reject(new Error('not implemented')); },
      'graph': () => { return Promise.reject(new Error('not implemented')); },
      'insight': () => { return Promise.reject(new Error('not implemented')); },
      'insightList': () => { return Promise.reject(new Error('not implemented')); },
      'lineage': (args: LineageCallType) => {
        overrides?.onLineage?.(args);
        return Promise.resolve(lineageResult);
      },
      'query': (args: QueryCallType) => {
        overrides?.onQuery?.(args);
        return Promise.resolve(queryResult);
      },
      'queryGraph': (args: QueryGraphCallType) => {
        overrides?.onQueryGraph?.(args);
        return Promise.resolve(queryGraphResult);
      },
      'semantic': () => { return Promise.reject(new Error('not implemented')); }
    }
  };
}

describe('MyrmCapabilityExecutor map diagnostics', () => {
  it('returns deterministic map diagnostics without query calls or emitted events', async () => {
    const executor = new MyrmCapabilityExecutor();
    const state = makeState([
      makePocket({ 'count': 42, 'pocketId': 'geo:us:tx:dallas', 'score': 0.95, 'tier': 'scale' }),
      makePocket({ 'count': 11, 'pocketId': 'geo:us:ca:los-angeles', 'score': 0.12, 'tier': 'poison' })
    ], {
      'geohashLod': { 'coarse': true, 'fine': false },
      'layerVisibility': { 'arcs': false, 'drilldownScope': true, 'heatmap': true },
      'mapMode': '3d',
      'mapReady': true,
      'recordCount': 53,
      'selectedPocketId': 'geo:us:tx:dallas',
      'tripsVisible': true
    });
    const result = await executor.execute('map-diagnostics', {}, state, makeDeps());

    assert.match(result, /map-diagnostics:/);
    assert.match(result, /mode=3d ready=true records=53/);
    assert.match(result, /selected=.*geo:us:tx:dallas/);
    assert.match(result, /layers heatmap=on arcs=off drilldownScope=on trips=on/);
    assert.match(result, /geohashLod coarse=on fine=off/);
    assert.match(result, /tiers scale=1 watchlist=0 uncertain=0 poison=1/);
    assert.deepStrictEqual(state.emittedEvents, []);
  });
});

describe('MyrmCapabilityExecutor map/drilldown command routing', () => {
  it('queues open-drilldown through existing FSM events only', async () => {
    const executor = new MyrmCapabilityExecutor();
    const state = makeState([makePocket({ 'pocketId': 'geo:us:tx:dallas' })], { 'groupBy': ['source'] });
    const deps = makeDeps();

    const result = await executor.execute(
      'open-drilldown',
      { 'pocketId': 'geo:us:tx:dallas', 'view': '3d' },
      state,
      deps
    );

    assert.strictEqual(result, 'queued 3 app event(s): SELECT_POCKET, RUN_DRILLDOWN, SET_MAP_MODE');
    assert.deepStrictEqual(state.emittedEvents.map((event) => { return event.type; }), ['SELECT_POCKET', 'RUN_DRILLDOWN', 'SET_MAP_MODE']);
    const drilldown = state.emittedEvents[1];
    assert.equal(drilldown?.type, 'RUN_DRILLDOWN');
    if (drilldown?.type !== 'RUN_DRILLDOWN') { assert.fail('events[1] must be RUN_DRILLDOWN'); }
    assert.deepStrictEqual(drilldown.scope, DrilldownScope.pocket('geo:us:tx:dallas', {
      'projection': { 'field': 'pocketId', 'panel': 'pockets', 'values': ['geo:us:tx:dallas'] }
    }));
    assert.deepStrictEqual(drilldown.drilldownConfig, DrilldownScope.configForGrouping(['source'], DrillDownConfig.DEFAULT));
    const mapMode = state.emittedEvents[2];
    assert.equal(mapMode?.type, 'SET_MAP_MODE');
    if (mapMode?.type !== 'SET_MAP_MODE') { assert.fail('events[2] must be SET_MAP_MODE'); }
    assert.equal(mapMode.mode, '3d');
  });

  it('queues map navigation through selection, drilldown, and camera FSM events', async () => {
    const executor = new MyrmCapabilityExecutor();
    const state = makeState([makePocket({ 'pocketId': 'geo:us:tx:dallas' })]);
    const deps = makeDeps({
      'lookup': (pocketId) => {
        if (pocketId !== 'geo:us:tx:dallas') { return null; }
        return { 'lat': 32.7767, 'lng': -96.797 };
      }
    });

    const result = await executor.execute('navigate', { 'pocketId': 'geo:us:tx:dallas' }, state, deps);

    assert.strictEqual(result, 'queued 3 app event(s): SELECT_POCKET, RUN_DRILLDOWN, FLY_TO');
    assert.deepStrictEqual(state.emittedEvents.map((event) => { return event.type; }), ['SELECT_POCKET', 'RUN_DRILLDOWN', 'FLY_TO']);
    const flyTo = state.emittedEvents[2];
    assert.equal(flyTo?.type, 'FLY_TO');
    if (flyTo?.type !== 'FLY_TO') { assert.fail('events[2] must be FLY_TO'); }
    assert.equal(flyTo.lat, 32.7767);
    assert.equal(flyTo.lng, -96.797);
    assert.equal(flyTo.zoom, 6);
  });
});

describe('MyrmCapabilityExecutor trace-lineage', () => {
  it('resolves entityIri from pocketId via sampleIris[0]', async () => {
    const executor = new MyrmCapabilityExecutor();
    const pockets = [makePocket({ 'pocketId': 'geo:us:tx:dallas', 'sampleIris': ['urn:leadography:record:click:resolved'] })];
    const state = makeState(pockets);
    let capturedArgs: LineageCallType | null = null;
    const deps = makeDeps({
      'onLineage': (args) => { capturedArgs = args; },
      'lineageResult': {
        'entries': [{ 'iri': 'urn:leadography:record:click:other', 'relation': 'identity' }],
        'queryId': 'q1',
        'type': 'lineage:result'
      }
    });

    const result = await executor.execute('trace-lineage', { 'pocketId': 'geo:us:tx:dallas' }, state, deps);

    assert.deepStrictEqual(capturedArgs, { 'entityIri': 'urn:leadography:record:click:resolved' });
    assert.ok(result.includes('urn:leadography:record:click:resolved'));
    assert.ok(result.includes('identity cluster'));
  });

  it('returns a not-found message for an unknown pocketId', async () => {
    const executor = new MyrmCapabilityExecutor();
    const state = makeState([makePocket({ 'pocketId': 'geo:us:tx:dallas' })]);
    const deps = makeDeps();

    const result = await executor.execute('trace-lineage', { 'pocketId': 'geo:us:ca:sf' }, state, deps);

    assert.strictEqual(result, 'trace-lineage: pocket geo:us:ca:sf not found');
  });

  it('returns a no-samples message for a pocket with empty sampleIris', async () => {
    const executor = new MyrmCapabilityExecutor();
    const state = makeState([makePocket({ 'pocketId': 'geo:us:tx:dallas', 'sampleIris': [] })]);
    const deps = makeDeps();

    const result = await executor.execute('trace-lineage', { 'pocketId': 'geo:us:tx:dallas' }, state, deps);

    assert.strictEqual(result, 'trace-lineage: pocket geo:us:tx:dallas has no sample records to trace');
  });

  it('accepts an explicit entityIri', async () => {
    const executor = new MyrmCapabilityExecutor();
    const state = makeState([]);
    let capturedArgs: LineageCallType | null = null;
    const deps = makeDeps({ 'onLineage': (args) => { capturedArgs = args; } });

    await executor.execute('trace-lineage', { 'entityIri': 'urn:leadography:record:click:direct' }, state, deps);

    assert.deepStrictEqual(capturedArgs, { 'entityIri': 'urn:leadography:record:click:direct' });
  });

  it('returns a missing-args message when neither entityIri nor pocketId is given', async () => {
    const executor = new MyrmCapabilityExecutor();
    const state = makeState([]);
    const deps = makeDeps();

    const result = await executor.execute('trace-lineage', {}, state, deps);

    assert.strictEqual(result, 'trace-lineage: missing entityIri or pocketId arg');
  });
});

describe('MyrmCapabilityExecutor drilldown', () => {
  it('uses the active drilldown config and grouping when no explicit config is supplied', async () => {
    const executor = new MyrmCapabilityExecutor();
    const drilldownConfig = {
      ...DrillDownConfig.DEFAULT,
      'granularity': { 'date': 'week' as const }
    };
    const state = makeState([], { 'drilldownConfig': drilldownConfig, 'groupBy': ['source'] });
    const captured: QueryCallType[] = [];
    const deps = makeDeps({ 'onQuery': (args) => { captured.push(args); } });

    await executor.execute('drilldown', { 'country': 'us' }, state, deps);

    const call = captured[0];
    assert.ok(call !== undefined);
    assert.equal(call.queryVariant, 'drilldown');
    if (call.queryVariant === 'drilldown') {
      assert.deepStrictEqual(call.scope, DrilldownScope.country('US'));
      assert.deepStrictEqual(call.drilldownConfig, DrilldownScope.configForGrouping(['source'], drilldownConfig));
    }
  });

  it('uses an explicit authored drilldown config as the query config', async () => {
    const executor = new MyrmCapabilityExecutor();
    const state = makeState([], { 'groupBy': ['source'] });
    const captured: QueryCallType[] = [];
    const deps = makeDeps({ 'onQuery': (args) => { captured.push(args); } });
    const config = { 'maxDepth': 2, 'propertyPriority': ['device', 'daypart'] };

    await executor.execute('drilldown', { 'config': config, 'pocketId': 'geo:us:tx:dallas' }, state, deps);

    const call = captured[0];
    assert.ok(call !== undefined);
    assert.equal(call.queryVariant, 'drilldown');
    if (call.queryVariant === 'drilldown') {
      assert.deepStrictEqual(call.scope, { 'kind': 'pocket', 'pocketId': 'geo:us:tx:dallas' });
      assert.deepStrictEqual(call.drilldownConfig, config);
    }
  });
});

describe('MyrmCapabilityExecutor provenance', () => {
  it('renders a full structural summary with a multi-source breakdown, no raw JSON truncation', async () => {
    const executor = new MyrmCapabilityExecutor();
    const state = makeState([]);
    const payload: Protocol.EvidencePayloadType = {
      'campaignIds': [],
      'confidence': 0.876,
      'duplicateCount': 0,
      'inputs': { 'platform': 'everflow, google' },
      'lat': 32.7767,
      'lng': -96.797,
      'pocketId': 'geo:us:tx:dallas',
      'profitAction': null,
      'profitDiscovery': null,
      'profitMetrics': null,
      'sampleIris': [],
      'sampleSize': 42,
      'sourceRows': [],
      'thresholdCrossed': '0.75',
      'tier': 'scale',
      'truthDelta': {
        'approvedPostbacks': 0,
        'clicks': 0,
        'complaints': 0,
        'crmDuplicates': 0,
        'crmValidContacts': 0,
        'leads': 0,
        'margin': null,
        'netRevenue': 0,
        'payout': 0,
        'platformReportedConversions': 0,
        'postbacks': 0,
        'rejectedPostbacks': 0,
        'spend': 0,
        'truthGap': 0,
        'truthGapRate': 0,
        'unsubscribes': 0
      }
    };
    const deps = makeDeps({
      'queryResult': { 'payload': payload, 'queryId': 'q1', 'type': 'query:result' }
    });

    const result = await executor.execute('provenance', { 'pocketId': 'geo:us:tx:dallas' }, state, deps);

    assert.ok(result.includes('sources (2): everflow, google'));
    assert.ok(result.includes('tier=scale'));
    assert.ok(result.includes('confidence=0.876'));
    assert.ok(result.includes('sampleSize=42'));
    assert.ok(!result.includes('{'));
    assert.ok(!result.includes('JSON'));
  });
});

describe('MyrmCapabilityExecutor confirm-source', () => {
  it('resolves model from detectedModel when uploadId is given but model is omitted', async () => {
    const executor = new MyrmCapabilityExecutor();
    const pendingSourceConfirm = new Map<string, SourceDetectionType>([
      ['upload-1', {
        'autoProceeded': false,
        'confidence': 0.92,
        'detectedModel': 'everflow',
        'fileName': 'clicks.csv',
        'recordType': 'click',
        'uploadId': 'upload-1'
      }]
    ]);
    const state = makeState([], { pendingSourceConfirm });
    const deps = makeDeps();

    const result = await executor.execute('confirm-source', { 'uploadId': 'upload-1' }, state, deps);

    assert.strictEqual(result, 'queued 1 app event(s): CONFIRM_SOURCE');
    assert.deepStrictEqual(state.emittedEvents, [
      { 'model': 'everflow', 'type': 'CONFIRM_SOURCE', 'uploadId': 'upload-1' }
    ]);
  });

  it('defaults to the sole pending entry when uploadId is omitted', async () => {
    const executor = new MyrmCapabilityExecutor();
    const pendingSourceConfirm = new Map<string, SourceDetectionType>([
      ['upload-1', {
        'autoProceeded': false,
        'confidence': 0.92,
        'detectedModel': 'everflow',
        'fileName': 'clicks.csv',
        'recordType': 'click',
        'uploadId': 'upload-1'
      }]
    ]);
    const state = makeState([], { pendingSourceConfirm });
    const deps = makeDeps();

    const result = await executor.execute('confirm-source', {}, state, deps);

    assert.strictEqual(result, 'queued 1 app event(s): CONFIRM_SOURCE');
    assert.deepStrictEqual(state.emittedEvents, [
      { 'model': 'everflow', 'type': 'CONFIRM_SOURCE', 'uploadId': 'upload-1' }
    ]);
  });

  it('no-ops when there are no pending entries', async () => {
    const executor = new MyrmCapabilityExecutor();
    const state = makeState([]);
    const deps = makeDeps();

    const result = await executor.execute('confirm-source', {}, state, deps);

    assert.strictEqual(result, 'no-op: invalid or missing args for confirm-source');
    assert.deepStrictEqual(state.emittedEvents, []);
  });

  it('dispatches using explicit args even when nothing is pending', async () => {
    const executor = new MyrmCapabilityExecutor();
    const state = makeState([]);
    const deps = makeDeps();

    const result = await executor.execute('confirm-source', { 'model': 'meta', 'uploadId': 'upload-9' }, state, deps);

    assert.strictEqual(result, 'queued 1 app event(s): CONFIRM_SOURCE');
    assert.deepStrictEqual(state.emittedEvents, [
      { 'model': 'meta', 'type': 'CONFIRM_SOURCE', 'uploadId': 'upload-9' }
    ]);
  });
});

describe('MyrmCapabilityExecutor confirm-mapping', () => {
  it('resolves the suggested mapping from a pending schema mapping proposal, skipping unmapped columns', async () => {
    const executor = new MyrmCapabilityExecutor();
    const pendingSchemaMapping = new Map<string, SchemaMappingProposalType>([
      ['upload-2', {
        'columns': [
          { 'column': 'clickId', 'confidence': 0.95, 'predicateIRI': 'urn:leadography:ontology:clickId' },
          { 'column': 'notes', 'confidence': null, 'predicateIRI': null }
        ],
        'fileName': 'clicks.csv',
        'fingerprintGuess': null,
        'inducedSchemaId': 'schema-1',
        'uploadId': 'upload-2'
      }]
    ]);
    const state = makeState([], { pendingSchemaMapping });
    const deps = makeDeps();

    const result = await executor.execute('confirm-mapping', {}, state, deps);

    assert.strictEqual(result, 'queued 1 app event(s): CONFIRM_MAPPING');
    assert.deepStrictEqual(state.emittedEvents, [
      { 'mapping': { 'clickId': 'urn:leadography:ontology:clickId' }, 'type': 'CONFIRM_MAPPING', 'uploadId': 'upload-2' }
    ]);
  });

  it('no-ops when there are no pending entries', async () => {
    const executor = new MyrmCapabilityExecutor();
    const state = makeState([]);
    const deps = makeDeps();

    const result = await executor.execute('confirm-mapping', {}, state, deps);

    assert.strictEqual(result, 'no-op: invalid or missing args for confirm-mapping');
    assert.deepStrictEqual(state.emittedEvents, []);
  });

  it('dispatches using explicit args even when nothing is pending', async () => {
    const executor = new MyrmCapabilityExecutor();
    const state = makeState([]);
    const deps = makeDeps();
    const mapping = { 'clickId': 'urn:leadography:ontology:clickId' };

    const result = await executor.execute('confirm-mapping', { 'mapping': mapping, 'uploadId': 'upload-9' }, state, deps);

    assert.strictEqual(result, 'queued 1 app event(s): CONFIRM_MAPPING');
    assert.deepStrictEqual(state.emittedEvents, [
      { 'mapping': mapping, 'type': 'CONFIRM_MAPPING', 'uploadId': 'upload-9' }
    ]);
  });
});

describe('MyrmCapabilityExecutor query-graph', () => {
  it('forwards entityType/filters/groupBy/limit to queryClient.queryGraph and formats the result', async () => {
    const executor = new MyrmCapabilityExecutor();
    const state = makeState([]);
    let captured: QueryGraphCallType | null = null;
    const deps = makeDeps({
      'onQueryGraph': (args) => { captured = args; },
      'queryGraphResult': {
        'columns': ['record', 'platform'],
        'queryId': 'q1',
        'rows': [{ 'platform': 'everflow', 'record': 'urn:leadography:record:click:abc' }],
        'type': 'query-graph:result'
      }
    });

    const result = await executor.execute(
      'query-graph',
      {
        'entityType': 'click_fact',
        'filters': [{ 'operator': 'eq', 'predicate': 'urn:leadography:predicate:platform', 'value': 'everflow' }],
        'limit': 25
      },
      state,
      deps
    );

    assert.deepStrictEqual(captured, {
      'entityType': 'click_fact',
      'filters': [{ 'operator': 'eq', 'predicate': 'urn:leadography:predicate:platform', 'value': 'everflow' }],
      'limit': 25
    });
    assert.match(result, /query-graph click_fact \(2 cols, 1 row\)/);
    assert.match(result, /record \| platform/);
    assert.match(result, /everflow \| urn:leadography:record:click:abc/);
  });

  it('omits groupBy/limit from the forwarded args when not supplied, rather than passing undefined', async () => {
    const executor = new MyrmCapabilityExecutor();
    const state = makeState([]);
    let captured: QueryGraphCallType | null = null;
    const deps = makeDeps({ 'onQueryGraph': (args) => { captured = args; } });

    await executor.execute('query-graph', { 'entityType': 'lead_fact', 'filters': [] }, state, deps);

    assert.ok(captured !== null);
    assert.deepStrictEqual(captured, { 'entityType': 'lead_fact', 'filters': [] });
    assert.ok(!('groupBy' in (captured as object)));
    assert.ok(!('limit' in (captured as object)));
  });

  it('drops malformed filter entries instead of forwarding them or throwing', async () => {
    const executor = new MyrmCapabilityExecutor();
    const state = makeState([]);
    let captured: QueryGraphCallType | null = null;
    const deps = makeDeps({ 'onQueryGraph': (args) => { captured = args; } });

    await executor.execute(
      'query-graph',
      {
        'entityType': 'spend_fact',
        'filters': [
          { 'operator': 'eq', 'predicate': 'urn:leadography:predicate:campaignId', 'value': 'c1' },
          { 'operator': 'bogus', 'predicate': 'urn:leadography:predicate:campaignId', 'value': 'c2' },
          { 'predicate': 'missing-operator' },
          'not-an-object'
        ]
      },
      state,
      deps
    );

    assert.ok(captured !== null);
    assert.deepStrictEqual((captured as QueryGraphCallType).filters, [
      { 'operator': 'eq', 'predicate': 'urn:leadography:predicate:campaignId', 'value': 'c1' }
    ]);
  });

  it('returns a missing-arg message when entityType is absent', async () => {
    const executor = new MyrmCapabilityExecutor();
    const state = makeState([]);
    const deps = makeDeps();

    const result = await executor.execute('query-graph', { 'filters': [] }, state, deps);

    assert.strictEqual(result, 'query-graph: missing entityType arg');
  });
});

describe('MyrmCapabilityExecutor compose-sparql', () => {
  it('forwards the authored query to queryClient.composeSparql and formats the result', async () => {
    const executor = new MyrmCapabilityExecutor();
    const state = makeState([]);
    let captured: ComposeSparqlCallType | null = null;
    const query = 'SELECT ?platform (COUNT(?rec) AS ?count) WHERE { GRAPH <urn:leadography:graph:data> { ?rec <urn:leadography:predicate:recordType> "click_fact" . ?rec <urn:leadography:predicate:platform> ?platform . } } GROUP BY ?platform LIMIT 20';
    const deps = makeDeps({
      'composeSparqlResult': {
        'columns': ['platform', 'count'],
        'error': null,
        'queryId': 'q1',
        'rows': [{ 'platform': 'everflow', 'count': 42 }],
        'type': 'compose-sparql:result'
      },
      'onComposeSparql': (args) => { captured = args; }
    });

    const result = await executor.execute('compose-sparql', { 'query': query }, state, deps);

    assert.deepStrictEqual(captured, { 'query': query });
    assert.match(result, /compose-sparql \(2 cols, 1 row\)/);
    assert.match(result, /platform \| count/);
    assert.match(result, /everflow \| 42/);
  });

  it('returns a missing-arg message when query is absent', async () => {
    const executor = new MyrmCapabilityExecutor();
    const state = makeState([]);
    const deps = makeDeps();

    const result = await executor.execute('compose-sparql', {}, state, deps);

    assert.strictEqual(result, 'compose-sparql: missing query arg');
  });

  it('surfaces a guard rejection as a rejected message rather than throwing', async () => {
    const executor = new MyrmCapabilityExecutor();
    const state = makeState([]);
    const deps = makeDeps({
      'composeSparqlResult': {
        'columns': [],
        'error': 'query contains forbidden keyword "INSERT" — only non-destructive, non-federated SELECT queries are allowed',
        'queryId': 'q1',
        'rows': [],
        'type': 'compose-sparql:result'
      }
    });

    const result = await executor.execute('compose-sparql', { 'query': 'INSERT DATA { }' }, state, deps);

    assert.strictEqual(result, 'compose-sparql: rejected — query contains forbidden keyword "INSERT" — only non-destructive, non-federated SELECT queries are allowed');
  });
});
