import assert from 'node:assert/strict';
import { test } from 'node:test';

import { Generators } from '../../src/generators/index.js';
import { Services } from '../../src/orchestration/Services.js';
import { runIngest } from '../../src/orchestration/runIngest.js';
import { ReifyStage } from '../../src/orchestration/ReifyStage.js';
import { AppMachine } from '../../src/app/machine/AppMachine.js';
import { MyrmAgent } from '../../src/app/myrm/MyrmAgent.js';
import { ConfigEntity } from '../../src/schemas/config/ConfigEntity.js';
import type { SourcePayload } from '../../src/dags/state/SourcePayload.js';
import type { Protocol } from '../../src/app/worker/protocol.js';
import type { LlmClientInterface } from '@studnicky/dagonizer/patterns';
import type { ChatRequestType, ChatResponseType } from '@studnicky/dagonizer/adapter';

// Fake LLM for MyrmAgent tests
function makeMockLlm(answer: string): LlmClientInterface {
  return {
    chat(_req: ChatRequestType): Promise<ChatResponseType> {
      return Promise.resolve({
        'finishReason': 'stop',
        'message': { 'content': JSON.stringify({ final: answer, action: null, thought: 'thought' }), 'variant': 'text' },
        'usage': { 'completionTokens': 1, 'promptTokens': 1 }
      });
    }
  };
}

test('Behavioral E2E — full feature flow through FSM and Backend', async () => {
  // 1. Initialize FSM and Services
  const machine = new AppMachine();
  let state = machine.getInitialState();
  const services = Services.build();

  // 2. Generate Data and Ingest
  const bundle = await Generators.generateBundle({ 'options': { 'count': 500, 'seed': 1337 } });
  const sources: SourcePayload.Type[] = bundle.map((exp) => ({
    'fileId': `${exp.platform}-test`,
    'fileName': exp.filename,
    'formatHint': exp.format as SourcePayload.FormatHintType,
    'mimeType': exp.mimeType.length > 0 ? exp.mimeType : null,
    'sizeBytes': exp.bytes.byteLength,
    'source': new Blob([exp.bytes]),
    'uploadedAt': Date.now()
  }));

  // FSM: Generate ingest phase
  state = machine.reduce(state, { 'type': 'GENERATE_INGEST' }).state;
  assert.equal(state.variant, 'ingesting');
  assert.equal(state.stage.phase, 'loading');

  // Backend: Run Ingestion (Features 1, 2, 3)
  const { metrics, sampleRecords } = await runIngest({
    'graph': false,
    'services': services,
    'sources': sources
  });

  // FSM: Load complete
  state = machine.reduce(state, { 'recordCount': 250 * bundle.length, 'sampleCount': sampleRecords.length, 'type': 'LOAD_COMPLETE' }).state;
  assert.equal(state.stage.phase, 'reifying');

  // Backend: Run Reification
  await ReifyStage.run({
    'batchSize': 500,
    'onProgress': () => {},
    'records': sampleRecords,
    'services': services
  });

  // FSM: Reify and Embed complete
  state = machine.reduce(state, { 'entityCount': 100, 'quadCount': 400, 'type': 'REIFY_COMPLETE' }).state;
  state = machine.reduce(state, { 'type': 'EMBED_COMPLETE', 'vectorCount': 100 }).state;

  // Load pockets into FSM (Feature 7)
  const pockets: Protocol.GeoSegmentMetricsType[] = Object.values(metrics).map((b) => ({
    'count': b.counters.totalCount,
    'daypart': b.dimensionKey.daypart ?? null,
    'device': b.dimensionKey.device ?? null,
    'geoType': 'inferred',
    'h3Cell': '8a2a1072b59ffff',
    'lat': 0,
    'lng': 0,
    'offer': b.dimensionKey.offerId ?? null,
    'page': null,
    'pocketId': b.bucketId,
    'sampleIris': [],
    'score': b.counters.rejectedCount > b.counters.approvedCount ? -0.5 : 0.8,
    'source': b.dimensionKey.platform ?? null,
    'tier': b.counters.rejectedCount > b.counters.approvedCount ? 'poison' : 'scale'
  }));
  state = machine.reduce(state, { 'pockets': pockets, 'type': 'AGGREGATE_DELTA' }).state;
  assert.ok(state.pockets.size > 0, 'Pockets should be loaded into FSM state');
  assert.equal(state.stage.phase, 'ready');

  // Find a pocket to drill down into (Feature 8)
  const targetPocket = pockets.find((b) => b.tier === 'poison') || pockets[0];
  if (!targetPocket) assert.fail('Should have detected at least one pocket');

  // 3. FSM interaction: User clicks pocket (Feature 5)
  const selectResult = machine.reduce(state, { 'pocketId': targetPocket.pocketId, 'queryId': 'q1', 'type': 'SELECT_POCKET' });
  state = selectResult.state;
  
  // Assert effect fired to query evidence
  const effect = selectResult.effects.find(e => e.variant === 'sendWorker');
  assert.ok(effect !== undefined, 'Should have emitted a sendWorker effect for evidence');
  
  // FSM: Receive evidence (Feature 4)
  const evidencePayload: Protocol.DrilldownPayloadType = {
    'pocketId': targetPocket.pocketId,
    'sampleIris': [],
    'counters': {
      'approvedCount': 50,
      'clickCount': 100,
      'leadCount': 80,
      'postbackCount': 60,
      'rejectedCount': 30,
      'spend': 500,
      'totalCount': 100,
    },
    'groupRoot': null,
  };
  state = machine.reduce(state, { 'payload': evidencePayload, 'queryId': 'q1', 'type': 'EVIDENCE_RESULT' }).state;
  assert.equal(state.evidencePocketId, targetPocket.pocketId);
  assert.ok(state.evidenceTree !== null, 'Evidence tree should be populated');

  // 4. Ask the LLM (Feature 6 & 10)
  const agent = MyrmAgent.build({
    'llm': makeMockLlm('The poison pocket has a high rejected count.'),
    'queryClient': {} as any // mock query client not needed for this simple test if we don't dispatch actions
  });

  const agentResult = await agent.run({
    'config': ConfigEntity.CONFIG_DEFAULTS,
    'conversation': [],
    'pockets': pockets,
    'question': 'Why is this pocket poison?'
  });

  assert.equal(agentResult.answer, 'The poison pocket has a high rejected count.');
});

test('Behavioral E2E — Timezones, Anomalies, Data Gaps, and Drilldown Tree', () => {
  const machine = new AppMachine();
  let state = machine.getInitialState();

  // Test Timezone handling (simulated as Daypart/Timezone offset metadata)
  const poc1: Protocol.GeoSegmentMetricsType = {
    'count': 1000,
    'daypart': 2, // e.g. late night
    'device': 'mobile',
    'geoType': 'inferred',
    'h3Cell': '8a2a1072b59ffff',
    'lat': 40.7,
    'lng': -74.0, // NYC
    'offer': 'offer_1',
    'page': null,
    'pocketId': 'pocket_1_nyc',
    'sampleIris': [],
    'score': 0.9,
    'source': 'facebook',
    'tier': 'scale'
  };
  const poc2: Protocol.GeoSegmentMetricsType = {
    'count': 500,
    'daypart': 8, // morning
    'device': 'desktop',
    'geoType': 'inferred',
    'h3Cell': '8a2a1072b59ffaa',
    'lat': 51.5,
    'lng': -0.1, // London
    'offer': 'offer_1',
    'page': null,
    'pocketId': 'pocket_2_lon',
    'sampleIris': [],
    'score': -0.8,
    'source': 'facebook',
    'tier': 'poison'
  };

  // 1. Load pockets
  state = machine.reduce(state, { 'pockets': [poc1, poc2], 'type': 'AGGREGATE_DELTA' }).state;
  assert.equal(state.pockets.size, 2);
  assert.equal(state.pockets.get('pocket_1_nyc')?.daypart, 2);
  assert.equal(state.pockets.get('pocket_2_lon')?.daypart, 8);

  // 2. Data Gaps and Low Sample Warnings
  const gapPayload: Protocol.DataGapMsgType = {
    type: 'data-gaps',
    globalWarnings: ['Missing postback data for yesterday'],
    gaps: [
      {
        pocketId: 'pocket_1_nyc',
        severity: 'warning',
        metric: 'postbackCount',
        message: 'No conversions recorded despite high spend'
      }
    ],
    lowSamplePocketIds: ['pocket_2_lon']
  };
  state = machine.reduce(state, {
    type: 'DATA_GAPS',
    globalWarnings: gapPayload.globalWarnings,
    gaps: gapPayload.gaps,
    lowSamplePocketIds: gapPayload.lowSamplePocketIds
  }).state;

  assert.equal(state.dataGlobalWarnings.length, 1);
  assert.equal(state.dataGaps.get('pocket_1_nyc')?.length, 1);
  assert.ok(state.lowSamplePocketIds.has('pocket_2_lon'));

  // 3. Drilldown Tree Response (Hierarchical Grouper output)
  const treeRoot: Protocol.DrilldownGroupType = {
    id: 'root',
    name: 'All Traffic',
    counters: { approvedCount: 10, clickCount: 100, leadCount: 50, postbackCount: 20, rejectedCount: 40, spend: 100, totalCount: 100 },
    children: [
      {
        id: 'child_1',
        name: 'facebook',
        counters: { approvedCount: 10, clickCount: 100, leadCount: 50, postbackCount: 20, rejectedCount: 40, spend: 100, totalCount: 100 },
        children: []
      }
    ]
  };

  state = machine.reduce(state, {
    type: 'DRILLDOWN_RESULT',
    queryId: 'q2',
    payload: { pocketId: 'pocket_1_nyc', sampleIris: [], counters: treeRoot.counters, groupRoot: treeRoot }
  }).state;

  assert.equal(state.drilldownPocketId, 'pocket_1_nyc');
  assert.equal(state.drilldownTree?.children.length, 1);
  assert.equal(state.drilldownTree?.children[0]?.name, 'facebook');

  // 4. Anomalies
  state = machine.reduce(state, {
    type: 'ANOMALIES_DETECTED',
    anomalies: [
      {
        id: 'ano1',
        title: 'Sudden Spend Spike',
        description: 'Spend increased by 300% in 1 hour',
        severity: 'high',
        pocketId: 'pocket_1_nyc'
      }
    ]
  }).state;
  assert.equal(state.anomalies.length, 1);
  assert.equal(state.anomalies[0]?.severity, 'high');
});

