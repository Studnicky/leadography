/**
 * myrm-intent-router.test.ts — tests for MyrmIntentRouter, the deterministic
 * keyword-pattern router MyrmAgent's no-LLM fallback consults before falling
 * through to raw semantic search:
 *
 *   - "best campaign" style questions route to the top-scoring pocket.
 *   - "worst campaign" style questions route to the lowest-scoring poison-tier
 *     pocket (or the lowest-scoring pocket overall when none is poison-tier).
 *   - "anomalies" style questions route to the anomaly list.
 *   - "data quality" style questions route to the explain-bad-data report.
 *   - "how many leads" routes to a lead-volume summary.
 *   - "which source is best" routes to a lead-weighted best-dimension answer.
 *   - A genuinely open-ended question still falls through to semantic search.
 *
 * No real LLM network calls — every LLM dependency is a NoopLlmClient or a
 * synchronous in-memory mock query client.
 *
 * @module
 */

import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import type { Anomaly } from '../../src/alerts/Anomaly.js';
import type { AppEventType } from '../../src/app/machine/AppEvent.js';
import type { Protocol } from '../../src/app/worker/protocol.js';
import type { WorkerQueryClient } from '../../src/app/runtime/WorkerQueryClient.js';

import { MyrmAgent } from '../../src/app/myrm/MyrmAgent.js';
import { DrilldownScope } from '../../src/app/drilldown/DrilldownScope.js';
import { DrillDownConfig } from '../../src/drilldown/schema/DrillDownConfig.js';
import { NoopLlmClient } from '../../src/llm/NoopLlmClient.js';
import { ConfigEntity } from '../../src/schemas/config/ConfigEntity.js';

function makePocket(overrides?: Partial<Protocol.GeoSegmentMetricsType>): Protocol.GeoSegmentMetricsType {
  return {
    'campaignIds': [],
    'count': 10,
    'country': 'US',
    'daypart': null,
    'device': 'mobile',
    'geoType': 'derived',
    'geohashCell': '8928308280fffff',
    'lat': 32.7767,
    'lng': -96.797,
    'offer': null,
    'page': null,
    'pocketId': 'geo:us:tx:dallas',
    'sampleIris': [],
    'score': 0.5,
    'source': 'google',
    'sourceRows': [],
    'tier': 'watchlist',
    ...overrides
  };
}

const POCKETS: readonly Protocol.GeoSegmentMetricsType[] = [
  makePocket({
    'count': 40, 'country': 'US', 'device': 'mobile', 'pocketId': 'geo:us:tx:dallas',
    'score': 0.91, 'source': 'google', 'tier': 'scale'
  }),
  makePocket({
    'count': 15, 'country': 'CA', 'device': 'desktop', 'lat': 43.6532, 'lng': -79.3832,
    'pocketId': 'geo:ca:on:toronto', 'score': 0.62, 'source': 'facebook', 'tier': 'watchlist'
  }),
  makePocket({
    'count': 25, 'country': 'US', 'device': 'mobile', 'lat': 34.0522, 'lng': -118.2437,
    'pocketId': 'geo:us:ca:los-angeles', 'score': 0.08, 'source': 'facebook', 'tier': 'poison'
  })
];

/** A WorkerQueryClient stub whose exercised methods are semantic() and explainBadData(). */
function makeQueryClientStub(opts?: {
  'badData'?: Protocol.ExplainBadDataResultType;
  'semanticHits'?: readonly Protocol.SemanticHitType[];
}): WorkerQueryClient {
  const stub = {
    'explainBadData': (): Promise<Protocol.ExplainBadDataResultMsgType> => {
      const result: Protocol.ExplainBadDataResultMsgType = {
        'queryId': 'q-bad-data',
        'result': opts?.badData ?? { 'aggregation': { 'byReason': {}, 'byStage': {} }, 'entries': [], 'total': 0 },
        'type': 'explain-bad-data:result'
      };
      return Promise.resolve(result);
    },
    'myrmIntent': (args: Omit<Protocol.MyrmIntentQueryMsgType, 'queryId' | 'type'>): Promise<Protocol.MyrmIntentResultMsgType> => {
      const capabilityNames = capabilityNamesForQuestion(args.queryText);
      return Promise.resolve({
        'capabilityNames': capabilityNames,
        'hits': capabilityNames.map((capabilityName, index) => {
          return { 'capabilityName': capabilityName, 'cosineScore': 1 - index * 0.01, 'score': 1 - index * 0.01 };
        }),
        'indexHash': 'test-index',
        'method': 'vector',
        'queryId': 'q-intent',
        'type': 'myrm:intent:result'
      });
    },
    'semantic': (): Promise<Protocol.SemanticResultMsgType> => {
      const result: Protocol.SemanticResultMsgType = { 'hits': [...(opts?.semanticHits ?? [])], 'queryId': 'q-semantic', 'type': 'semantic:result' };
      return Promise.resolve(result);
    }
  };
  return stub as unknown as WorkerQueryClient;
}

function capabilityNamesForQuestion(question: string): string[] {
  const q = question.toLowerCase();
  if (q.includes('map') && (q.includes('diagnostic') || q.includes('showing') || q.includes('status'))) { return ['map-diagnostics']; }
  if (q.includes('best campaign')) { return ['show-best-pocket']; }
  if (q.includes('worst campaign')) { return ['show-worst-pocket']; }
  if (q.includes('anomal')) { return ['list-anomalies']; }
  if (q.includes('data quality')) { return ['explain-bad-data']; }
  if (q.includes('missing data gaps')) { return ['show-data-gap-playbook']; }
  if (q.includes('how many leads')) { return ['show-lead-total']; }
  if (q.includes('source') && q.includes('best')) { return ['show-best-source']; }
  if (q.includes('holdout')) { return ['run-holdout-experiment']; }
  if (q.includes('creative')) { return ['run-creative-experiment']; }
  if (q.includes('landing')) { return ['run-landing-experiment']; }
  if (q.includes('black') && q.includes('red')) { return ['set-theme']; }
  return [];
}

const ANOMALIES: readonly Anomaly.Type[] = [
  {
    'category': 'signal-outlier',
    'metric': 'suppression',
    'observedValue': 0.9,
    'pocketId': 'geo:us:ca:los-angeles',
    'populationMean': 0.2,
    'populationStdDev': 0.05,
    'reason': 'suppression is 3.1 standard deviations above the cohort mean',
    'severity': 'high',
    'zScore': 3.1
  }
];

async function ask(
  question: string,
  queryClient: WorkerQueryClient,
  overrides: {
    readonly 'geohashLod'?: { readonly 'coarse': boolean; readonly 'fine': boolean };
    readonly 'layerVisibility'?: { readonly 'arcs': boolean; readonly 'drilldownScope': boolean; readonly 'heatmap': boolean };
    readonly 'mapMode'?: '2d' | '3d' | 'graph';
    readonly 'mapReady'?: boolean;
    readonly 'recordCount'?: number;
    readonly 'selectedPocketId'?: string | null;
    readonly 'tripsVisible'?: boolean;
  } = {}
): Promise<{ 'answer': string; 'events': readonly AppEventType[] }> {
  const agent = MyrmAgent.build({ 'llm': new NoopLlmClient(), 'queryClient': queryClient });
  const result = await agent.run({
    'anomalies': ANOMALIES,
    'config': ConfigEntity.CONFIG_DEFAULTS,
    'conversation': [],
    'drilldownConfig': DrillDownConfig.DEFAULT,
    'drilldownScope': DrilldownScope.all(),
    'groupBy': [],
    'pendingSchemaMapping': new Map(),
    'pendingSourceConfirm': new Map(),
    'pockets': POCKETS,
    'question': question,
    ...(overrides.geohashLod !== undefined ? { 'geohashLod': overrides.geohashLod } : {}),
    ...(overrides.layerVisibility !== undefined ? { 'layerVisibility': overrides.layerVisibility } : {}),
    ...(overrides.mapMode !== undefined ? { 'mapMode': overrides.mapMode } : {}),
    ...(overrides.mapReady !== undefined ? { 'mapReady': overrides.mapReady } : {}),
    ...(overrides.recordCount !== undefined ? { 'recordCount': overrides.recordCount } : {}),
    ...(overrides.selectedPocketId !== undefined ? { 'selectedPocketId': overrides.selectedPocketId } : {}),
    ...(overrides.tripsVisible !== undefined ? { 'tripsVisible': overrides.tripsVisible } : {})
  });
  return { 'answer': result.answer, 'events': result.events };
}

describe('MyrmIntentRouter — deterministic business-question routing (no LLM)', () => {
  it('"best campaign" style question routes to the top-scoring pocket, naming tier/score/count, and navigates the map', async () => {
    const { answer, events } = await ask('Where is my best campaign?', makeQueryClientStub());
    assert.match(answer, /best-performing campaign/);
    assert.match(answer, /geo:us:tx:dallas/);
    assert.match(answer, /Scale/i);
    assert.match(answer, /0\.910/);
    assert.match(answer, /40 leads/);
    assert.deepEqual(events.map(e => { return e.type; }), ['SELECT_POCKET', 'RUN_DRILLDOWN', 'FLY_TO', 'SET_BOTTOM_TAB']);
    const panelEvent = events[3];
    assert.equal(panelEvent?.type, 'SET_BOTTOM_TAB');
    if (panelEvent?.type === 'SET_BOTTOM_TAB') { assert.equal(panelEvent.tab, 'pockets'); }
  });

  it('"worst campaign" style question routes to the lowest-scoring poison-tier pocket', async () => {
    const { answer, events } = await ask('What is my worst campaign — should I cut it?', makeQueryClientStub());
    assert.match(answer, /worst-performing campaign/);
    assert.match(answer, /geo:us:ca:los-angeles/);
    assert.match(answer, /Poison/i);
    assert.match(answer, /0\.080/);
    assert.deepEqual(events.map(e => { return e.type; }), ['SELECT_POCKET', 'RUN_DRILLDOWN', 'FLY_TO', 'SET_BOTTOM_TAB']);
    const panelEvent = events[3];
    assert.equal(panelEvent?.type, 'SET_BOTTOM_TAB');
    if (panelEvent?.type === 'SET_BOTTOM_TAB') { assert.equal(panelEvent.tab, 'pockets'); }
  });

  it('an anomaly-style question routes to the anomalies list', async () => {
    const { answer, events } = await ask('Are there any unusual anomalies I should know about?', makeQueryClientStub());
    assert.match(answer, /stands out/);
    assert.match(answer, /geo:us:ca:los-angeles/);
    assert.match(answer, /suppression/);
    assert.match(answer, /z=3\.10/);
    assert.deepEqual(events.map(e => { return e.type; }), ['SET_BOTTOM_TAB']);
    const panelEvent = events[0];
    assert.equal(panelEvent?.type, 'SET_BOTTOM_TAB');
    if (panelEvent?.type === 'SET_BOTTOM_TAB') { assert.equal(panelEvent.tab, 'anomalies'); }
  });

  it('a data-quality question routes to the explain-bad-data report', async () => {
    const badData: Protocol.ExplainBadDataResultType = {
      'aggregation': { 'byReason': { 'invalid-email': 12 }, 'byStage': { 'reify': 12 } },
      'entries': [],
      'total': 12
    };
    const { answer, events } = await ask('Do I have any data quality issues or missing data?', makeQueryClientStub({ 'badData': badData }));
    assert.match(answer, /data quality picture/);
    assert.match(answer, /12 total/);
    assert.match(answer, /invalid-email/);
    assert.deepEqual(events.map(e => { return e.type; }), ['SET_BOTTOM_TAB']);
    const panelEvent = events[0];
    assert.equal(panelEvent?.type, 'SET_BOTTOM_TAB');
    if (panelEvent?.type === 'SET_BOTTOM_TAB') { assert.equal(panelEvent.tab, 'rejects'); }
  });

  it('a missing-data question opens the Data Gaps visual surface', async () => {
    const { answer, events } = await ask('Show me missing data gaps by campaign', makeQueryClientStub());
    assert.match(answer, /opened Data Gaps/);
    assert.deepEqual(events.map(e => { return e.type; }), ['SET_BOTTOM_TAB']);
    const panelEvent = events[0];
    assert.equal(panelEvent?.type, 'SET_BOTTOM_TAB');
    if (panelEvent?.type === 'SET_BOTTOM_TAB') { assert.equal(panelEvent.tab, 'data-gaps'); }
  });

  it('"how many leads" routes to a lead-volume summary', async () => {
    const { answer, events } = await ask('How many leads do I have total?', makeQueryClientStub());
    assert.match(answer, /80 leads/);
    assert.match(answer, /3 campaigns/);
    assert.deepEqual(events.map(e => { return e.type; }), ['SET_BOTTOM_TAB']);
    const panelEvent = events[0];
    assert.equal(panelEvent?.type, 'SET_BOTTOM_TAB');
    if (panelEvent?.type === 'SET_BOTTOM_TAB') { assert.equal(panelEvent.tab, 'pockets'); }
  });

  it('map diagnostic questions return current renderer and layer state without dispatching UI events', async () => {
    const { answer, events } = await ask('What is the current map status?', makeQueryClientStub(), {
      'geohashLod': { 'coarse': true, 'fine': false },
      'layerVisibility': { 'arcs': false, 'drilldownScope': true, 'heatmap': true },
      'mapMode': '3d',
      'mapReady': true,
      'recordCount': 80,
      'selectedPocketId': 'geo:us:tx:dallas',
      'tripsVisible': true
    });
    assert.match(answer, /map-diagnostics:/);
    assert.match(answer, /mode=3d ready=true records=80/);
    assert.match(answer, /selected=.*geo:us:tx:dallas/);
    assert.match(answer, /layers heatmap=on arcs=off drilldownScope=on trips=on/);
    assert.match(answer, /geohashLod coarse=on fine=off/);
    assert.deepEqual(events, []);
  });

  it('"which source is best" routes to a lead-weighted best-dimension answer', async () => {
    const { answer, events } = await ask('Which source is performing the best?', makeQueryClientStub());
    assert.match(answer, /best-performing traffic source/);
    assert.match(answer, /Google/i);
    assert.deepEqual(events.map(e => { return e.type; }), ['SET_GROUP_BY', 'SET_BOTTOM_TAB']);
    const groupEvent = events[0];
    assert.equal(groupEvent?.type, 'SET_GROUP_BY');
    if (groupEvent?.type === 'SET_GROUP_BY') {
      assert.deepEqual(groupEvent.groupBy, ['source']);
      assert.match(groupEvent.queryId, /^myrm-group-\d+$/);
    }
    const panelEvent = events[1];
    assert.equal(panelEvent?.type, 'SET_BOTTOM_TAB');
    if (panelEvent?.type === 'SET_BOTTOM_TAB') { assert.equal(panelEvent.tab, 'pockets'); }
  });

  it('experiment questions select the analysis and open the Experiments visual surface', async () => {
    const holdout = await ask('What holdout should I retest?', makeQueryClientStub());
    assert.deepEqual(holdout.events.map(e => { return e.type; }), ['RUN_DRILLDOWN', 'RUN_EXPERIMENT', 'SET_BOTTOM_TAB']);
    const holdoutScope = holdout.events[0];
    assert.equal(holdoutScope?.type, 'RUN_DRILLDOWN');
    if (holdoutScope?.type === 'RUN_DRILLDOWN') {
      assert.deepEqual(holdoutScope.scope, {
        ...DrilldownScope.all(),
        'projection': { 'field': 'analysis', 'panel': 'experiments', 'values': ['holdout'] }
      });
    }
    const holdoutRun = holdout.events[1];
    assert.equal(holdoutRun?.type, 'RUN_EXPERIMENT');
    if (holdoutRun?.type === 'RUN_EXPERIMENT') { assert.equal(holdoutRun.analysis, 'holdout'); }

    const creative = await ask('Which creative angle is lifting?', makeQueryClientStub());
    const creativeRun = creative.events[1];
    assert.equal(creativeRun?.type, 'RUN_EXPERIMENT');
    if (creativeRun?.type === 'RUN_EXPERIMENT') { assert.equal(creativeRun.analysis, 'creative'); }

    const landing = await ask('Compare landing page funnel rates', makeQueryClientStub());
    const landingRun = landing.events[1];
    assert.equal(landingRun?.type, 'RUN_EXPERIMENT');
    if (landingRun?.type === 'RUN_EXPERIMENT') { assert.equal(landingRun.analysis, 'landing'); }

    for (const result of [holdout, creative, landing]) {
      const panelEvent = result.events[2];
      assert.equal(panelEvent?.type, 'SET_BOTTOM_TAB');
      if (panelEvent?.type === 'SET_BOTTOM_TAB') { assert.equal(panelEvent.tab, 'enrichments'); }
    }
  });

  it('direct theme color words require a backend-authored command because embedder-only routing does not fabricate args', async () => {
    const { answer, events } = await ask('I want a black and red theme', makeQueryClientStub());
    assert.match(answer, /Configure an LLM backend/);
    assert.deepEqual(events, []);
  });

  it('an empty question defaults to the top-scoring pocket', async () => {
    const { answer, events } = await ask('', makeQueryClientStub());
    assert.match(answer, /best-performing campaign/);
    assert.match(answer, /geo:us:tx:dallas/);
    assert.deepEqual(events.map(e => { return e.type; }), ['SELECT_POCKET', 'RUN_DRILLDOWN', 'FLY_TO', 'SET_BOTTOM_TAB']);
    const panelEvent = events[3];
    assert.equal(panelEvent?.type, 'SET_BOTTOM_TAB');
    if (panelEvent?.type === 'SET_BOTTOM_TAB') { assert.equal(panelEvent.tab, 'pockets'); }
  });

  it('a genuinely open-ended question still falls through to semantic search', async () => {
    const hits: readonly Protocol.SemanticHitType[] = [
      { 'embeddingText': 'high-intent dallas visitor', 'id': 'urn:leadography:record:click:abc', 'lat': 32.7767, 'lng': -96.797, 'pocketId': 'geo:us:tx:dallas', 'score': 0.81 }
    ];
    const { answer } = await ask('why is this pocket bad?', makeQueryClientStub({ 'semanticHits': hits }));
    assert.match(answer, /Here's what I found/);
    assert.match(answer, /score 0\.810/);
  });
});
