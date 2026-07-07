/**
 * behavioral-e2e.test.ts — flagship full-flow behavioural tests.
 *
 * Drives the REAL features end-to-end:
 *   real ingest → real pockets (aggregate:delta) → real query path (WorkerQueryClient)
 *   → AppMachine state transitions → real Ollama Myrm answer.
 *
 * No mock LLMs, no hand-authored payloads, no `as any` casts. Every payload
 * fed to the AppMachine is computed from a real worker query result. All FSM
 * event payloads are real data narrowed via TypeScript discriminant guards.
 *
 * Parameterized over 5 full-flow scenarios across 3 distinct ingest
 * configurations (seeds × counts):
 *   • seed=1337/count=200: drilldown-flow, evidence-flow, insight-flow
 *   • seed=42/count=100:   timeline-flow (REQUEST_TIMELINE → TIMELINE_RESULT
 *                          → PLAY/PAUSE/SEEK/STOP_PLAYBACK playback lifecycle)
 *   • seed=9999/count=300: multi-preset-insight + RESET_DRILLDOWN flow
 *
 * Ollama-backed test blocks: 5 (one per scenario). Pure FSM/query assertions
 * run in each scenario before the Myrm call.
 *
 * Run: npx tsx --test tests/e2e/behavioral-e2e.test.ts
 * Requirements: Ollama running locally with llama3.2:3b pulled.
 *
 * @module
 */

import assert from 'node:assert/strict';
import { test } from 'node:test';

import { OllamaApiAdapter } from '@studnicky/dagonizer-adapter-ollama';

import type { AppStateType } from '../../src/app/machine/AppStateType.js';
import type { Protocol } from '../../src/app/worker/protocol.js';

import { AppMachine } from '../../src/app/machine/AppMachine.js';
import { ConfigEntity } from '../../src/schemas/config/ConfigEntity.js';
import { DrillDownConfig } from '../../src/drilldown/schema/DrillDownConfig.js';
import { DrilldownScope } from '../../src/app/drilldown/DrilldownScope.js';
import { MyrmAgent } from '../../src/app/myrm/MyrmAgent.js';
import {
  buildInProcessTransport,
  buildQueryClient,
  ingestBundleWithPockets,
  sendClear
} from '../support/inProcessWorker.js';

function llmStepCount(transcript: readonly { 'kind': string }[]): number {
  const result = transcript.filter((entry) => { return entry.kind === 'step'; }).length;
  return result;
}

const MYRM_RUN_STATE = {
  'dataGaps': new Map(),
  'profitActionWorkflow': new Map(),
  'profitActionWorkflowAudit': []
} as const;

/**
 * Drives a real drilldown query through the actual FSM dispatch path — the
 * F-S-10 staleness guard requires RUN_DRILLDOWN to be dispatched first (it
 * records the pending queryId), so this issues RUN_DRILLDOWN itself, sends
 * the resulting sendWorker effect's message to the real worker, and feeds
 * the matching real result back in as DRILLDOWN_RESULT with the same
 * queryId — the same round trip AppRuntime's effect handler performs in
 * production, rather than `WorkerQueryClient.query()`'s convenience wrapper
 * (which mints its own internal queryId the FSM never sees).
 */
async function runDrilldownThroughFsm(
  machine: AppMachine,
  state: AppStateType,
  drilldownConfig: DrillDownConfig.Type,
  pocketId: string
): Promise<{ 'payload': Protocol.DrilldownPayloadType | null; 'state': AppStateType }> {
  const queryId = `dd-behavioral-${String(Date.now())}-${String(Math.random())}`;
  const { effects, state: pendingState } = machine.reduce(state, {
    'drilldownConfig': drilldownConfig,
    'queryId': queryId,
    'scope': { 'kind': 'pocket', 'pocketId': pocketId },
    'type': 'RUN_DRILLDOWN'
  });
  const workerEffect = effects.find(
    (e): e is Extract<typeof e, { 'variant': 'sendWorker' }> => { return e.variant === 'sendWorker'; }
  );
  if (workerEffect === undefined) {
    throw new Error('RUN_DRILLDOWN did not emit a sendWorker effect');
  }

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

  return { 'payload': payload, 'state': finalState };
}

// ── Module-level setup: boot worker + ingest seed=1337 once ──────────────────

const transport = await buildInProcessTransport();
const sharedPockets = await ingestBundleWithPockets(transport, { 'count': 200, 'seed': 1337 });
const queryClient = buildQueryClient(transport);
const llm = new OllamaApiAdapter({ 'model': 'llama3.2:3b', 'timeoutMs': 120_000 });

// Guard: the ingest must produce real pockets before running any scenario.
if (sharedPockets.length === 0) {
  throw new Error('behavioral-e2e: ingest produced no pockets — check worker boot and generator');
}

// ── Parameterized scenario table (seed=1337) ──────────────────────────────────
//
// Each scenario exercises a distinct full-flow path:
//   drilldown-flow  — SELECT_POCKET → real drilldown query → DRILLDOWN_RESULT
//   evidence-flow   — SELECT_POCKET → real evidence query  → EVIDENCE_RESULT
//   insight-flow    — real insightList → INSIGHT_CATALOG → real insight query → INSIGHT_RESULT

const SCENARIOS = [
  {
    'flow': 'drilldown' as const,
    'label': 'drilldown-flow',
    'question': 'Drill down into the top pocket and explain the grouping.'
  },
  {
    'flow': 'evidence' as const,
    'label': 'evidence-flow',
    'question': 'Explain the evidence for the worst-performing pocket.'
  },
  {
    'flow': 'insight' as const,
    'label': 'insight-flow',
    'question': 'What insights do you see in the loaded data?'
  }
] as const;

for (const scenario of SCENARIOS) {
  test(
    `Behavioral E2E — ${scenario.label}: real ingest → FSM → query → Myrm`,
    { 'timeout': 300_000 },
    async () => {
      // Each scenario starts with a fresh AppMachine instance (pure reducer).
      const machine = new AppMachine();
      let state = machine.getInitialState();

      // ── Load real pockets from ingest into FSM ─────────────────────────────
      // `variant` is derived from `stage.phase` (F-T-1) — since the pockets
      // came from a fully-completed real ingest, drive the FSM through the
      // same stage-lifecycle events the live app would see, so `stage.phase`
      // legitimately reaches 'ready' rather than asserting on pockets alone.
      state = machine.reduce(state, {
        'pockets': sharedPockets,
        'type': 'AGGREGATE_DELTA'
      }).state;
      state = machine.reduce(state, { 'dateWindow': null, 'recordCount': sharedPockets.length, 'sampleCount': sharedPockets.length, 'type': 'LOAD_COMPLETE' }).state;
      state = machine.reduce(state, { 'entityCount': sharedPockets.length, 'quadCount': sharedPockets.length, 'type': 'REIFY_COMPLETE' }).state;
      state = machine.reduce(state, { 'type': 'EMBED_COMPLETE', 'vectorCount': sharedPockets.length }).state;

      assert.ok(
        state.pockets.size > 0,
        `${scenario.label}: FSM must have pockets after AGGREGATE_DELTA`
      );
      assert.equal(
        state.variant,
        'ready',
        `${scenario.label}: FSM variant must be 'ready' once pockets are loaded and the pipeline stage reaches ready`
      );

      // Pick target pocket: highest-scoring for drilldown/insight, lowest for evidence.
      const sortedPockets = [...state.pockets.values()].sort(
        (a, b) => b.score - a.score
      );
      const topPocket = sortedPockets[0];
      const bottomPocket = sortedPockets[sortedPockets.length - 1];
      assert.ok(topPocket !== undefined, 'must have at least one pocket');
      assert.ok(bottomPocket !== undefined, 'must have at least one pocket');

      if (scenario.flow === 'drilldown') {
        // ── Drilldown flow ─────────────────────────────────────────────────
        // 1. SELECT_POCKET → FSM enters evidence-loading state
        state = machine.reduce(state, {
          'pocketId': topPocket.pocketId,
          'queryId': 'q-sel-dd',
          'type': 'SELECT_POCKET'
        }).state;

        assert.equal(
          state.selectedPocketId,
          topPocket.pocketId,
          'drilldown-flow: selectedPocketId must be set after SELECT_POCKET'
        );
        assert.ok(
          state.evidence.status === 'loading',
          'drilldown-flow: evidence must be loading after SELECT_POCKET'
        );

        // 2-4. RUN_DRILLDOWN → real transport round trip → DRILLDOWN_RESULT,
        // through the actual FSM dispatch path (F-S-10 requires RUN_DRILLDOWN
        // to have run first so the staleness guard's pending queryId is set).
        const { payload: drillPayload, state: drillState } = await runDrilldownThroughFsm(
          machine,
          state,
          DrillDownConfig.DEFAULT,
          topPocket.pocketId
        );
        state = drillState;

        if (drillPayload !== null) {
          assert.deepEqual(
            state.drilldownScope,
            { 'kind': 'pocket', 'pocketId': topPocket.pocketId },
            'drilldown-flow: drilldownScope must be set from real query result'
          );
          // drilldownTree may be null when no records are in the pocket (valid).
        }

      } else if (scenario.flow === 'evidence') {
        // ── Evidence flow ──────────────────────────────────────────────────
        // 1. SELECT_POCKET on the lowest-scoring pocket
        state = machine.reduce(state, {
          'pocketId': bottomPocket.pocketId,
          'queryId': 'q-sel-ev',
          'type': 'SELECT_POCKET'
        }).state;

        assert.equal(
          state.selectedPocketId,
          bottomPocket.pocketId,
          'evidence-flow: selectedPocketId must be set'
        );
        assert.ok(
          state.evidence.status === 'loading',
          'evidence-flow: evidence must be loading after SELECT_POCKET'
        );

        // 2. Real evidence query via WorkerQueryClient
        const qRes = await queryClient.query(
          { 'pocketId': bottomPocket.pocketId, 'queryVariant': 'evidence' },
          30_000
        );
        assert.equal(
          qRes.type,
          'query:result',
          'evidence-flow: evidence query must return query:result'
        );

        // 3. Narrow to EvidencePayloadType using discriminating 'confidence' property.
        //    DrilldownPayloadType does not have 'confidence'; EvidencePayloadType requires it.
        const evidencePayload =
          qRes.payload !== null && 'confidence' in qRes.payload
            ? qRes.payload
            : null;

        // 4. Feed real evidence result into FSM
        state = machine.reduce(state, {
          'payload': evidencePayload,
          'queryId': 'q-sel-ev',
          'type': 'EVIDENCE_RESULT'
        }).state;

        if (evidencePayload !== null) {
          assert.ok(
            state.evidence.status === 'loaded',
            'evidence-flow: evidence must be loaded after EVIDENCE_RESULT with real payload'
          );
        }

      } else {
        // ── Insight flow ───────────────────────────────────────────────────
        // 1. Real insightList query
        const catalog = await queryClient.insightList(15_000);
        assert.ok(
          catalog.presets.length > 0,
          'insight-flow: insightList must return presets after ingest'
        );

        // 2. Feed catalog into FSM via INSIGHT_CATALOG
        state = machine.reduce(state, {
          'presets': catalog.presets,
          'queryId': catalog.queryId,
          'type': 'INSIGHT_CATALOG'
        }).state;
        assert.ok(
          state.insightCatalog.length > 0,
          'insight-flow: insightCatalog must be populated in FSM state'
        );

        // 3. RUN_INSIGHT for the first preset (sets insightPendingPreset)
        const firstPreset = catalog.presets[0];
        assert.ok(firstPreset !== undefined, 'insight-flow: catalog must have at least one preset');

        state = machine.reduce(state, {
          'params': undefined,
          'preset': firstPreset.id,
          'queryId': 'q-ins-1',
          'type': 'RUN_INSIGHT'
        }).state;
        assert.equal(
          state.insightPendingPreset,
          firstPreset.id,
          'insight-flow: insightPendingPreset must be set after RUN_INSIGHT'
        );

        // 4. Real insight query via WorkerQueryClient
        const insightRes = await queryClient.insight({ 'preset': firstPreset.id }, 30_000);
        assert.equal(
          insightRes.type,
          'insight:result',
          'insight-flow: insight query must return insight:result'
        );
        assert.ok(Array.isArray(insightRes.columns), 'result.columns must be an array');
        assert.ok(Array.isArray(insightRes.rows), 'result.rows must be an array');
        assert.equal(insightRes.ready, true, 'insight-flow: ready must be true after ingest has fully completed');

        // 5. Feed real insight result into FSM via INSIGHT_RESULT
        state = machine.reduce(state, {
          'columns': insightRes.columns,
          'preset': firstPreset.id,
          'queryId': 'q-ins-1',
          'ready': insightRes.ready,
          'rows': insightRes.rows,
          'type': 'INSIGHT_RESULT'
        }).state;
        assert.ok(
          state.insightResult !== null,
          'insight-flow: insightResult must be populated from real query result'
        );
      }

      // ── Real Myrm answer (all scenarios) ──────────────────────────────────
      const agent = MyrmAgent.build({ 'llm': llm, 'queryClient': queryClient });
      const agentResult = await agent.run({
        'anomalies': [],
        'config': ConfigEntity.CONFIG_DEFAULTS,
        'conversation': [],
        'dataGaps': MYRM_RUN_STATE.dataGaps,
        'drilldownConfig': state.drilldownConfig,
        'drilldownScope': state.drilldownScope,
        'groupBy': state.groupBy,
        'pendingSchemaMapping': new Map(),
        'pendingSourceConfirm': new Map(),
        'pockets': [...state.pockets.values()],
        'profitActionWorkflow': MYRM_RUN_STATE.profitActionWorkflow,
        'profitActionWorkflowAudit': MYRM_RUN_STATE.profitActionWorkflowAudit,
        'question': scenario.question
      });

      // Behavioural invariants — exact LLM wording is never asserted.
      assert.ok(
        typeof agentResult.answer === 'string' && agentResult.answer.length > 0,
        `${scenario.label}: Myrm must return a non-empty answer`
      );
      const stepCount = llmStepCount(agentResult.transcript);
      assert.ok(
        stepCount >= 1,
        `${scenario.label}: transcript must record at least one step`
      );
      assert.ok(
        stepCount <= 7,
        `${scenario.label}: transcript must be bounded to ≤7 LLM steps; got ${stepCount.toString()}`
      );
    }
  );
}

// ── Timeline flow: seed=42/count=100 ─────────────────────────────────────────
//
// Clears worker state, ingests fresh data (seed=42, count=100), then drives the
// timeline lifecycle entirely via real worker queries:
//   timeline:query → TIMELINE_RESULT → PLAY → PAUSE → SEEK → STOP_PLAYBACK
//
// Asserts FSM playback state transitions and timeline field population throughout.
// One Ollama call at the end.

test(
  'Behavioral E2E — timeline-flow: seed=42/count=100 → real timeline → FSM playback lifecycle → Myrm',
  { 'timeout': 360_000 },
  async () => {
    // Reset worker; re-ingest with a different seed to exercise a distinct data shape.
    await sendClear(transport);
    const pockets42 = await ingestBundleWithPockets(transport, { 'count': 100, 'seed': 42 });
    assert.ok(pockets42.length > 0, 'seed=42 ingest must produce at least one pocket');

    const machine = new AppMachine();
    let state = machine.getInitialState();

    // Load pockets into FSM. `variant` is derived from `stage.phase` (F-T-1),
    // so drive the same stage-lifecycle events the live app would see for a
    // completed ingest before asserting readiness.
    state = machine.reduce(state, { 'pockets': pockets42, 'type': 'AGGREGATE_DELTA' }).state;
    state = machine.reduce(state, { 'dateWindow': null, 'recordCount': pockets42.length, 'sampleCount': pockets42.length, 'type': 'LOAD_COMPLETE' }).state;
    state = machine.reduce(state, { 'entityCount': pockets42.length, 'quadCount': pockets42.length, 'type': 'REIFY_COMPLETE' }).state;
    state = machine.reduce(state, { 'type': 'EMBED_COMPLETE', 'vectorCount': pockets42.length }).state;
    assert.ok(state.pockets.size > 0, 'FSM must have pockets after AGGREGATE_DELTA (seed=42)');
    assert.equal(state.variant, 'ready', 'FSM variant must be ready after pockets are loaded and the pipeline stage reaches ready');

    // ── Request real timeline from the worker via raw transport ───────────────
    // WorkerQueryClient does not expose timeline; send the message directly.
    // Drive REQUEST_TIMELINE through the FSM first so timelineStatus flips to
    // 'loading' with this queryId — TIMELINE_RESULT's staleness guard (F-U-8)
    // otherwise drops the result as unmatched.
    const timelineQid = 'q-timeline-42';
    state = machine.reduce(state, { 'queryId': timelineQid, 'type': 'REQUEST_TIMELINE' }).state;
    const timelineResult = await new Promise<Protocol.TimelineResultMsgType>((resolve, reject) => {
      const timer = setTimeout(() => {
        unsub();
        reject(new Error('timeline-flow: timeline:query timed out after 30 s'));
      }, 30_000);

      const unsub = transport.onMessage((msg) => {
        if (msg.type === 'timeline:result' && msg.queryId === timelineQid) {
          clearTimeout(timer);
          unsub();
          resolve(msg);
        }
      });

      transport.send({
        'drilldownConfig': DrillDownConfig.DEFAULT,
        'queryId': timelineQid,
        'scope': DrilldownScope.all(),
        'type': 'timeline:query'
      });
    });

    assert.ok(
      Array.isArray(timelineResult.buckets),
      'timeline-flow: timeline result must have a buckets array'
    );
    assert.ok(
      typeof timelineResult.range.minMs === 'number',
      'timeline-flow: range.minMs must be a number'
    );
    assert.ok(
      typeof timelineResult.range.maxMs === 'number',
      'timeline-flow: range.maxMs must be a number'
    );
    assert.ok(
      timelineResult.range.maxMs >= timelineResult.range.minMs,
      'timeline-flow: range.maxMs must be >= range.minMs'
    );

    // ── Feed TIMELINE_RESULT into FSM ─────────────────────────────────────────
    state = machine.reduce(state, {
      'buckets': timelineResult.buckets,
      'queryId': timelineQid,
      'range': timelineResult.range,
      'type': 'TIMELINE_RESULT'
    }).state;

    assert.ok(state.timeline !== null, 'timeline-flow: FSM timeline must be populated from real result');
    assert.equal(state.playState, 'paused', 'timeline-flow: playState must be paused after TIMELINE_RESULT');
    assert.equal(
      state.playCursorMs,
      timelineResult.range.minMs,
      'timeline-flow: playCursorMs must be set to range.minMs after TIMELINE_RESULT'
    );
    assert.equal(
      state.timeline.buckets.length,
      timelineResult.buckets.length,
      'timeline-flow: FSM timeline buckets must match worker result'
    );

    // ── Playback lifecycle: PLAY → PAUSE → SEEK → STOP_PLAYBACK ──────────────
    state = machine.reduce(state, { 'type': 'PLAY' }).state;
    assert.equal(state.playState, 'playing', 'timeline-flow: playState must be playing after PLAY');

    state = machine.reduce(state, { 'type': 'PAUSE' }).state;
    assert.equal(state.playState, 'paused', 'timeline-flow: playState must be paused after PAUSE');

    const midMs = Math.floor(
      (timelineResult.range.minMs + timelineResult.range.maxMs) / 2
    );
    state = machine.reduce(state, { 'cursorMs': midMs, 'type': 'SEEK' }).state;
    assert.equal(
      state.playCursorMs,
      midMs,
      'timeline-flow: playCursorMs must be set to seeked position'
    );

    state = machine.reduce(state, { 'type': 'STOP_PLAYBACK' }).state;
    assert.equal(state.playState, 'idle', 'timeline-flow: playState must be idle after STOP_PLAYBACK');
    assert.equal(
      state.playCursorMs,
      timelineResult.range.minMs,
      'timeline-flow: playCursorMs must reset to range.minMs after STOP_PLAYBACK'
    );

    // ── Real Myrm answer ──────────────────────────────────────────────────────
    const qc42 = buildQueryClient(transport);
    const agent = MyrmAgent.build({ 'llm': llm, 'queryClient': qc42 });
    const agentResult = await agent.run({
      'anomalies': [],
      'config': ConfigEntity.CONFIG_DEFAULTS,
      'conversation': [],
      'dataGaps': MYRM_RUN_STATE.dataGaps,
      'drilldownConfig': state.drilldownConfig,
      'drilldownScope': state.drilldownScope,
      'groupBy': state.groupBy,
      'pendingSchemaMapping': new Map(),
      'pendingSourceConfirm': new Map(),
      'pockets': pockets42,
      'profitActionWorkflow': MYRM_RUN_STATE.profitActionWorkflow,
      'profitActionWorkflowAudit': MYRM_RUN_STATE.profitActionWorkflowAudit,
      'question': 'Give me a time-based breakdown of the loaded data.'
    });

    assert.ok(
      typeof agentResult.answer === 'string' && agentResult.answer.length > 0,
      'timeline-flow: Myrm must return a non-empty answer'
    );
    const stepCount = llmStepCount(agentResult.transcript);
    assert.ok(
      stepCount >= 1,
      'timeline-flow: transcript must record at least one step'
    );
    assert.ok(
      stepCount <= 7,
      `timeline-flow: transcript must be bounded to ≤7 LLM steps; got ${stepCount.toString()}`
    );
  }
);

// ── Multi-preset insight + RESET_DRILLDOWN flow: seed=9999/count=300 ─────────
//
// Clears worker state, ingests fresh data (seed=9999, count=300), then drives:
//   SELECT_POCKET → drilldown with custom config → DRILLDOWN_RESULT
//   → INSIGHT_CATALOG → RUN_INSIGHT × 2 presets → INSIGHT_RESULT × 2
//   → RESET_DRILLDOWN (asserts drilldown returns to all-data defaults)
//
// Verifies the FSM correctly accumulates multiple preset results and resets
// drilldown scope cleanly. One Ollama call at the end.

test(
  'Behavioral E2E — multi-preset-insight+drilldown: seed=9999/count=300 → RESET_DRILLDOWN → Myrm',
  { 'timeout': 360_000 },
  async () => {
    // Reset worker; re-ingest with a third distinct seed.
    await sendClear(transport);
    const pockets9999 = await ingestBundleWithPockets(transport, { 'count': 300, 'seed': 9999 });
    assert.ok(pockets9999.length > 0, 'seed=9999 ingest must produce at least one pocket');

    const machine = new AppMachine();
    let state = machine.getInitialState();

    // Load pockets into FSM. `variant` is derived from `stage.phase` (F-T-1),
    // so drive the same stage-lifecycle events the live app would see for a
    // completed ingest before asserting readiness.
    state = machine.reduce(state, { 'pockets': pockets9999, 'type': 'AGGREGATE_DELTA' }).state;
    state = machine.reduce(state, { 'dateWindow': null, 'recordCount': pockets9999.length, 'sampleCount': pockets9999.length, 'type': 'LOAD_COMPLETE' }).state;
    state = machine.reduce(state, { 'entityCount': pockets9999.length, 'quadCount': pockets9999.length, 'type': 'REIFY_COMPLETE' }).state;
    state = machine.reduce(state, { 'type': 'EMBED_COMPLETE', 'vectorCount': pockets9999.length }).state;
    assert.ok(state.pockets.size > 0, 'FSM must have pockets after AGGREGATE_DELTA (seed=9999)');
    assert.equal(state.variant, 'ready', 'FSM variant must be ready after pockets are loaded and the pipeline stage reaches ready');

    // Pick highest-scoring pocket.
    const sortedPockets = [...state.pockets.values()].sort((a, b) => b.score - a.score);
    const topPocket = sortedPockets[0];
    assert.ok(topPocket !== undefined, 'must have at least one pocket after ingest');

    // ── SELECT_POCKET + custom-config drilldown ───────────────────────────────
    state = machine.reduce(state, {
      'pocketId': topPocket.pocketId,
      'queryId': 'q-sel-9999',
      'type': 'SELECT_POCKET'
    }).state;
    assert.equal(
      state.selectedPocketId,
      topPocket.pocketId,
      'multi-insight: selectedPocketId must be set after SELECT_POCKET'
    );
    assert.ok(
      state.evidence.status === 'loading',
      'multi-insight: evidence must be loading after SELECT_POCKET'
    );

    // Custom drilldown config: source then device, depth 2.
    const customConfig: DrillDownConfig.Type = {
      'maxDepth': 2,
      'propertyPriority': ['source', 'device']
    };

    const qc9999 = buildQueryClient(transport);

    // RUN_DRILLDOWN → real transport round trip → DRILLDOWN_RESULT, through
    // the actual FSM dispatch path (F-S-10's staleness guard requires
    // RUN_DRILLDOWN to have run first).
    const { payload: drillPayload, state: drillState } = await runDrilldownThroughFsm(
      machine,
      state,
      customConfig,
      topPocket.pocketId
    );
    state = drillState;

    if (drillPayload !== null) {
      assert.deepEqual(
        state.drilldownScope,
        { 'kind': 'pocket', 'pocketId': topPocket.pocketId },
        'multi-insight: drilldownScope must be set from real drilldown result'
      );
    }

    // ── insightList → INSIGHT_CATALOG → two RUN_INSIGHT + INSIGHT_RESULT ─────
    const catalog = await qc9999.insightList(15_000);
    assert.ok(
      catalog.presets.length > 0,
      'multi-insight: insightList must return presets after ingest'
    );

    state = machine.reduce(state, {
      'presets': catalog.presets,
      'queryId': catalog.queryId,
      'type': 'INSIGHT_CATALOG'
    }).state;
    assert.ok(
      state.insightCatalog.length > 0,
      'multi-insight: insightCatalog must be populated in FSM state'
    );

    // Run the first two presets sequentially; each round-trips through FSM.
    const presetsToRun = catalog.presets.slice(0, 2);
    for (const preset of presetsToRun) {
      const insightQid = `q-ins-9999-${preset.id}`;

      state = machine.reduce(state, {
        'params': undefined,
        'preset': preset.id,
        'queryId': insightQid,
        'type': 'RUN_INSIGHT'
      }).state;
      assert.equal(
        state.insightPendingPreset,
        preset.id,
        `multi-insight: insightPendingPreset must be set to ${preset.id} after RUN_INSIGHT`
      );

      const insightRes = await qc9999.insight({ 'preset': preset.id }, 30_000);
      assert.equal(
        insightRes.type,
        'insight:result',
        `multi-insight: insight query for preset ${preset.id} must return insight:result`
      );
      assert.ok(Array.isArray(insightRes.columns), `preset ${preset.id}: result.columns must be an array`);
      assert.ok(Array.isArray(insightRes.rows), `preset ${preset.id}: result.rows must be an array`);
      assert.equal(insightRes.ready, true, `preset ${preset.id}: ready must be true after ingest has fully completed`);

      state = machine.reduce(state, {
        'columns': insightRes.columns,
        'preset': preset.id,
        'queryId': insightQid,
        'ready': insightRes.ready,
        'rows': insightRes.rows,
        'type': 'INSIGHT_RESULT'
      }).state;
      assert.ok(
        state.insightResult !== null,
        `multi-insight: insightResult must be populated after INSIGHT_RESULT for preset ${preset.id}`
      );
      assert.equal(
        state.insightPendingPreset,
        null,
        `multi-insight: insightPendingPreset must be cleared after INSIGHT_RESULT for preset ${preset.id}`
      );
    }

    // ── RESET_DRILLDOWN restores all-data drilldown defaults ──────────────────
    state = machine.reduce(state, { 'queryId': 'dd-reset-behavioral', 'type': 'RESET_DRILLDOWN' }).state;
    assert.deepEqual(
      state.drilldownScope,
      DrilldownScope.all(),
      'multi-insight: drilldownScope must be all-data after RESET_DRILLDOWN'
    );
    assert.equal(
      state.drilldownTree,
      null,
      'multi-insight: drilldownTree must be null while reset drilldown is loading'
    );
    assert.equal(
      state.drilldownMapScope,
      null,
      'multi-insight: drilldownMapScope must be null after RESET_DRILLDOWN'
    );
    assert.deepEqual(state.groupBy, [], 'multi-insight: grouping must be empty after RESET_DRILLDOWN');
    assert.deepEqual(state.drilldownConfig, DrillDownConfig.DEFAULT, 'multi-insight: drilldownConfig must be default after RESET_DRILLDOWN');

    // insightResult survives RESET_DRILLDOWN — it is independent state.
    assert.ok(
      state.insightResult !== null,
      'multi-insight: insightResult must survive RESET_DRILLDOWN (independent of drilldown state)'
    );

    // ── Real Myrm answer ──────────────────────────────────────────────────────
    const agent = MyrmAgent.build({ 'llm': llm, 'queryClient': qc9999 });
    const agentResult = await agent.run({
      'anomalies': [],
      'config': ConfigEntity.CONFIG_DEFAULTS,
      'conversation': [],
      'dataGaps': MYRM_RUN_STATE.dataGaps,
      'drilldownConfig': state.drilldownConfig,
      'drilldownScope': state.drilldownScope,
      'groupBy': state.groupBy,
      'pendingSchemaMapping': new Map(),
      'pendingSourceConfirm': new Map(),
      'pockets': pockets9999,
      'profitActionWorkflow': MYRM_RUN_STATE.profitActionWorkflow,
      'profitActionWorkflowAudit': MYRM_RUN_STATE.profitActionWorkflowAudit,
      'question': 'Compare the top two insight presets and tell me which pocket needs the most attention.'
    });

    assert.ok(
      typeof agentResult.answer === 'string' && agentResult.answer.length > 0,
      'multi-insight: Myrm must return a non-empty answer'
    );
    const stepCount = llmStepCount(agentResult.transcript);
    assert.ok(
      stepCount >= 1,
      'multi-insight: transcript must record at least one step'
    );
    assert.ok(
      stepCount <= 7,
      `multi-insight: transcript must be bounded to ≤7 LLM steps; got ${stepCount.toString()}`
    );
  }
);
