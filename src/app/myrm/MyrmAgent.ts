/**
 * MyrmAgent — main-thread Dagonizer DAG runner for the Myrm ReAct agent.
 *
 * Wires a single self-looping MyrmStepNode into a DAG:
 *   myrm-step → (step: back to myrm-step | done: terminal)
 *
 * The self-loop implements the ReAct think→act→observe→repeat→answer pattern.
 * The loop terminates in at most maxSteps+1 LLM calls (default 7): stepCount
 * is incremented before each call and forceFinal is asserted when
 * stepCount >= maxSteps, ensuring the last call always exits with 'done'.
 *
 * Build with MyrmAgent.build(deps); run with agent.run(input).
 * When the LLM is not configured (NoopLlmClient), run() returns a
 * deterministic fallback rather than throwing.
 *
 * @module
 */

import type { LlmClientInterface } from '@studnicky/dagonizer/patterns';

import { DAGBuilder, Dagonizer } from '@studnicky/dagonizer';

import type { Anomaly } from '../../alerts/Anomaly.js';
import type { MyrmMemoryType } from '../../myrm/MyrmMemoryType.js';
import type { MyrmTranscriptEntryType } from '../../myrm/MyrmTranscriptEntry.js';
import type { MyrmTurnType } from '../../myrm/MyrmTurn.js';
import type { DataGap } from '../../schemas/analysis/DataGap.js';
import type { AppEventType } from '../machine/AppEvent.js';
import type { ProfitActionWorkflowAuditEntryType, ProfitActionWorkflowEntryType } from '../machine/AppStateType.js';
import type { GeohashLodVisibilityType } from '../machine/GeohashLodVisibilityType.js';
import type { MapLayerVisibilityType } from '../machine/MapLayerVisibilityType.js';
import type { MapModeType } from '../machine/MapModeType.js';
import type { SchemaMappingProposalType } from '../machine/SchemaMappingProposalType.js';
import type { SourceDetectionType } from '../machine/SourceDetectionType.js';
import type { WorkerQueryClient } from '../runtime/WorkerQueryClient.js';
import type { Protocol } from '../worker/protocol.js';

import { DrillDownConfig } from '../../drilldown/schema/DrillDownConfig.js';
import { NoopLlmClient } from '../../llm/NoopLlmClient.js';
import { MyrmMemory } from '../../myrm/MyrmMemory.js';
import { MyrmSkillIndex } from '../../myrm/MyrmSkillIndex.js';
import { ConfigEntity } from '../../schemas/config/ConfigEntity.js';
import { PocketLabel } from '../lib/PocketLabel.js';
import { MyrmCapabilityExecutor } from './MyrmCapabilityExecutor.js';
import { MyrmIntentRouter } from './MyrmIntentRouter.js';
import { MyrmScopedPockets } from './MyrmScopedPockets.js';
import { MyrmState } from './MyrmState.js';
import { MyrmStepNode } from './MyrmStepNode.js';
import { PocketNav } from './PocketNav.js';

type RunInputType = {
  readonly 'anomalies': readonly Anomaly.Type[];
  readonly 'config': ConfigEntity.Type;
  readonly 'conversation': readonly MyrmTurnType[];
  readonly 'dataGaps'?: ReadonlyMap<string, readonly DataGap.Type[]>;
  readonly 'drilldownConfig': DrillDownConfig.Type;
  readonly 'drilldownScope': Protocol.DrilldownScopeType | null;
  readonly 'geohashLod'?: GeohashLodVisibilityType;
  readonly 'groupBy': readonly string[];
  readonly 'layerVisibility'?: MapLayerVisibilityType;
  readonly 'mapMode'?: MapModeType;
  readonly 'mapReady'?: boolean;
  /** Step budget for this run; defaults to MyrmState's DEFAULT_MAX_STEPS (6) when omitted — a safety bound, not a per-run tunable most callers need to set. */
  readonly 'maxSteps'?: number;
  readonly 'memory'?: MyrmMemoryType;
  readonly 'pendingSchemaMapping': ReadonlyMap<string, SchemaMappingProposalType>;
  readonly 'pendingSourceConfirm': ReadonlyMap<string, SourceDetectionType>;
  readonly 'pockets': readonly Protocol.GeoSegmentMetricsType[];
  readonly 'profitActionWorkflow'?: ReadonlyMap<string, ProfitActionWorkflowEntryType>;
  readonly 'profitActionWorkflowAudit'?: readonly ProfitActionWorkflowAuditEntryType[];
  readonly 'question': string;
  readonly 'recordCount'?: number;
  readonly 'selectedPocketId'?: string | null;
  readonly 'tripsVisible'?: boolean;
};

type RunOutputType = {
  readonly 'answer': string;
  readonly 'events': AppEventType[];
  /** Raw scratchpad observation strings in call order, independent of which step produced each. */
  readonly 'scratchpad': readonly string[];
  /** Every step paired with its observation (null for final steps). */
  readonly 'transcript': MyrmTranscriptEntryType[];
};

/** Renders semantic search hits into readable lines, preferring a pocket label over the raw record IRI when a hit resolves to a known pocket. */
class SemanticHits {
  static format(hits: readonly Protocol.SemanticHitType[], pockets: readonly Protocol.GeoSegmentMetricsType[]): string {
    const lines = hits.map(h => {
      const pocket = h.pocketId !== undefined ? pockets.find(p => { return p.pocketId === h.pocketId; }) : undefined;
      const label = pocket !== undefined ? PocketLabel.format(pocket) : h.id;
      const snippet = h.embeddingText !== undefined ? ` — "${h.embeddingText.slice(0, 120)}"` : '';
      return `  ${label} (score ${h.score.toFixed(3)})${snippet}`;
    });
    return lines.join('\n');
  }
}

function successfulConfigActionAnswer(events: readonly AppEventType[]): string | null {
  for (let i = events.length - 1; i >= 0; i -= 1) {
    const event = events[i];
    if (event === undefined) { continue; }
    if (event.type === 'SET_THEME') {
      return `I applied a ${event.mode} palette using ${event.seeds.join(', ')}.`;
    }
    if (event.type === 'SET_LLM_BACKEND') {
      return event.backend === 'none'
        ? 'I disabled the LLM backend.'
        : `I switched Myrm to the ${event.backend} backend.`;
    }
    if (event.type === 'RECHECK_LLM_BACKENDS') {
      return 'I started a backend recheck.';
    }
  }
  return null;
}

function noLlmLocalAnswer(state: MyrmState, pockets: readonly Protocol.GeoSegmentMetricsType[]): string | null {
  if (!/(pocket|pockets)/iu.test(state.question) || !/(best|highest|rank|score|scoring|top)/iu.test(state.question)) {
    return null;
  }
  const topPockets = [...pockets]
    .toSorted((left, right) => { return right.score - left.score; })
    .slice(0, 5);
  if (topPockets.length === 0) {
    return null;
  }
  const lines = topPockets.map((pocket, index) => {
    const result = `${(index + 1).toString()}. ${PocketLabel.format(pocket)} — score ${pocket.score.toFixed(2)}, ${pocket.count.toLocaleString()} records`;
    return result;
  });
  return `Top scoring pockets:\n${lines.join('\n')}\n\nConfigure an LLM backend in the Config tab to chat more deeply about the reasons behind the ranking.`;
}

/**
 * Fallback answer used when the ReAct loop ends without a usable final step —
 * always true when no LLM backend is configured, since there is no model to
 * run the ReAct loop with at all.
 *
 * Before falling through to raw semantic search (embedding similarity over
 * ingested record text — which has no way to answer aggregate or ranking
 * questions like "best", "worst", or "most profitable"), MyrmIntentRouter
 * executes any vector-selected local business capability directly from
 * already-computed pocket/anomaly data. Only a genuinely open-ended question
 * falls through to the semantic search below.
 *
 * Open-ended semantic-search fallback appends a trailing sentence that reflects
 * why the loop fell back: `llm` is checked against `NoopLlmClient` (the client
 * used when no backend is configured) to distinguish "no backend was ever
 * invoked" from "a real backend was invoked but its output was never usable" —
 * the loop already made up to `maxSteps` real calls to a configured backend in
 * the latter case, so telling the user to configure one would be false.
 */
async function myrmFallback(state: MyrmState, llm: LlmClientInterface, queryClient: WorkerQueryClient): Promise<string> {
  if (state.pockets.length === 0) {
    return 'No data loaded yet.';
  }
  const scopedPockets = MyrmScopedPockets.list(state);
  const configActionAnswer = successfulConfigActionAnswer(state.emittedEvents);
  if (configActionAnswer !== null) {
    return configActionAnswer;
  }
  const reason = llm instanceof NoopLlmClient
    ? 'Configure an LLM backend in the Config tab to chat about your data.'
    : 'That one needs a bigger brain than the model I\'m running on. Open the Config tab to add an API key or switch to a stronger backend, then ask me again.';

  const routed = await MyrmIntentRouter.route(state, queryClient);
  if (routed !== null) {
    return routed;
  }
  if (llm instanceof NoopLlmClient) {
    const localAnswer = noLlmLocalAnswer(state, scopedPockets);
    if (localAnswer !== null) {
      return localAnswer;
    }
  }

  let hits: readonly Protocol.SemanticHitType[];
  try {
    const searchResult = await queryClient.semantic({ 'queryText': state.question, 'topK': 5 });
    hits = searchResult.hits;
  } catch {
    return `I couldn't find anything relevant to that in your data. ${reason}`;
  }
  if (state.drilldownScope !== null) {
    const scopedPocketIds = new Set(scopedPockets.map((pocket) => { const result = pocket.pocketId;
      return result; }));
    hits = hits.filter((hit) => { return hit.pocketId === undefined || scopedPocketIds.has(hit.pocketId); });
  }

  if (hits.length === 0) {
    return `I couldn't find anything relevant to that in your data. ${reason}`;
  }

  const topHitPocket = hits[0]!.pocketId !== undefined
    ? scopedPockets.find(p => { return p.pocketId === hits[0]!.pocketId; })
    : undefined;
  if (topHitPocket !== undefined) {
    state.emittedEvents.push(...PocketNav.events(topHitPocket, state.drilldownConfig, state.groupBy));
  }

  return `Here's what I found:\n${SemanticHits.format(hits, scopedPockets)}\n\n${reason}`;
}

async function classifySkills(state: MyrmState, queryClient: WorkerQueryClient): Promise<void> {
  const context = {
    'pendingSchemaMapping': state.pendingSchemaMapping.size > 0,
    'pendingSourceConfirm': state.pendingSourceConfirm.size > 0
  };
  try {
    const result = await queryClient.myrmIntent({
      'pendingSchemaMapping': context.pendingSchemaMapping,
      'pendingSourceConfirm': context.pendingSourceConfirm,
      'queryText': state.question
    }, 2_500);
    const capabilityNames = MyrmSkillIndex.normalizeCapabilityNames(result.capabilityNames);
    if (capabilityNames.length === 0) {
      state.skillClassification = MyrmSkillIndex.emptyClassification(context);
      return;
    }
    state.skillClassification = {
      'capabilityNames': [...capabilityNames],
      'hits': result.hits.map((hit) => {
        return {
          'capabilityName': hit.capabilityName,
          'cosineScore': hit.cosineScore,
          'score': hit.score
        };
      }),
      'method': result.method
    };
  } catch {
    state.skillClassification = MyrmSkillIndex.emptyClassification(context);
  }
}

function recordIntentTrace(state: MyrmState): void {
  const shortlist = state.skillClassification.capabilityNames;
  const list = shortlist.length > 0 ? shortlist.join(', ') : 'no specific capability';
  state.transcript.push({
    'capabilityNames': shortlist,
    'kind': 'intent',
    'method': state.skillClassification.method,
    'observation': null,
    'thought': `Based on the user query, they likely want to perform: ${list}.`
  });
}

function recordMemoryTrace(state: MyrmState): void {
  const lines = MyrmMemory.describe(state.memory);
  state.transcript.push({
    'kind': 'memory',
    'memory': state.memory,
    'observation': null,
    'thought': `Durable memory used: ${lines.join(' ')}`
  });
}

function hasStepTrace(transcript: readonly MyrmTranscriptEntryType[]): boolean {
  const result = transcript.some((entry) => { return entry.kind === 'step'; });
  return result;
}

function recordFallbackStep(state: MyrmState, answer: string): void {
  state.transcript.push({
    'kind': 'step',
    'observation': null,
    'step': {
      'step': { 'answer': answer, 'type': 'final' },
      'thought': 'MYRM answered from deterministic app state because the ReAct engine returned no executable step.'
    }
  });
}

function recordDeterministicAnswerStep(state: MyrmState, answer: string): void {
  state.transcript.push({
    'kind': 'step',
    'observation': null,
    'step': {
      'step': { 'answer': answer, 'type': 'final' },
      'thought': 'MYRM answers this request directly from deterministic app state.'
    }
  });
}

export class MyrmAgent {
  readonly #engine: Dagonizer<MyrmState>;
  readonly #fallback: (state: MyrmState) => Promise<string>;
  readonly #llm: LlmClientInterface;
  readonly #queryClient: WorkerQueryClient;

  private constructor(
    engine: Dagonizer<MyrmState>,
    fallback: (state: MyrmState) => Promise<string>,
    llm: LlmClientInterface,
    queryClient: WorkerQueryClient
  ) {
    this.#engine = engine;
    this.#fallback = fallback;
    this.#llm = llm;
    this.#queryClient = queryClient;
  }

  /**
   * Build a fully wired MyrmAgent from the given dependencies.
   *
   * @param deps.llm - LLM client for the ReAct step node.
   * @param deps.queryClient - Worker query client for capability execution.
   */
  static build(deps: { 'llm': LlmClientInterface; 'queryClient': WorkerQueryClient }): MyrmAgent {
    const fallback = (state: MyrmState): Promise<string> => { const result = myrmFallback(state, deps.llm, deps.queryClient);
      return result; };
    const executor = new MyrmCapabilityExecutor();
    const stepNode = new MyrmStepNode({
      'executor': executor,
      'fallback': fallback,
      'llm': deps.llm,
      'queryClient': deps.queryClient
    });

    const dag = new DAGBuilder('myrm', '1.0.0')
      .entrypoint('myrm-step')
      .node('myrm-step', stepNode, { 'done': 'done', 'step': 'myrm-step' })
      .terminal('done')
      .build();

    const engine = new Dagonizer<MyrmState>({});
    engine.registerNode(stepNode);
    engine.registerDAG(dag, () => {
      const result = MyrmState.create({
        'anomalies': [],
        'config': ConfigEntity.CONFIG_DEFAULTS,
        'conversation': [],
        'dataGaps': new Map(),
        'drilldownConfig': DrillDownConfig.DEFAULT,
        'drilldownScope': null,
        'geohashLod': { 'coarse': false, 'fine': false },
        'groupBy': [],
        'layerVisibility': { 'arcs': true, 'drilldownScope': true, 'heatmap': true },
        'mapMode': '2d',
        'mapReady': false,
        'pendingSchemaMapping': new Map(),
        'pendingSourceConfirm': new Map(),
        'pockets': [],
        'profitActionWorkflow': new Map(),
        'profitActionWorkflowAudit': [],
        'question': '',
        'recordCount': 0,
        'selectedPocketId': null,
        'tripsVisible': false
      });
      return result;
    });

    return new MyrmAgent(engine, fallback, deps.llm, deps.queryClient);
  }

  /**
   * Run the Myrm ReAct loop for the given question and context.
   *
   * Returns the final answer, any emitted AppEvents from command capabilities,
   * and the full step transcript. Falls back deterministically when the LLM
   * is not configured (all structured calls return null).
   */
  async run(input: RunInputType): Promise<RunOutputType> {
    const state = MyrmState.create(input);
    await classifySkills(state, this.#queryClient);
    recordMemoryTrace(state);
    recordIntentTrace(state);
    if (this.#llm instanceof NoopLlmClient) {
      const localAnswer = noLlmLocalAnswer(state, MyrmScopedPockets.list(state));
      if (localAnswer !== null) {
        recordDeterministicAnswerStep(state, localAnswer);
        return {
          'answer': localAnswer,
          'events': state.emittedEvents,
          'scratchpad': state.scratchpad,
          'transcript': state.transcript
        };
      }
    }
    const result = await this.#engine.execute('myrm', state);
    const finalState = result.state;
    const answer = finalState.finalAnswer ?? await this.#fallback(finalState);
    if (!hasStepTrace(finalState.transcript)) {
      recordFallbackStep(finalState, answer);
    }

    return {
      'answer': answer,
      'events': finalState.emittedEvents,
      'scratchpad': finalState.scratchpad,
      'transcript': finalState.transcript
    };
  }
}
