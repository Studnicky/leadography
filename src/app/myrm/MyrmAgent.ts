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
import type { MyrmTranscriptEntryType } from '../../myrm/MyrmTranscriptEntry.js';
import type { MyrmTurnType } from '../../myrm/MyrmTurn.js';
import type { AppEventType } from '../machine/AppEvent.js';
import type { SchemaMappingProposalType } from '../machine/SchemaMappingProposalType.js';
import type { SourceDetectionType } from '../machine/SourceDetectionType.js';
import type { WorkerQueryClient } from '../runtime/WorkerQueryClient.js';
import type { Protocol } from '../worker/protocol.js';

import { NoopLlmClient } from '../../llm/NoopLlmClient.js';
import { ConfigEntity } from '../../schemas/config/ConfigEntity.js';
import { MyrmCapabilityExecutor } from './MyrmCapabilityExecutor.js';
import { MyrmState } from './MyrmState.js';
import { MyrmStepNode } from './MyrmStepNode.js';

type RunInputType = {
  readonly 'anomalies': readonly Anomaly.Type[];
  readonly 'config': ConfigEntity.Type;
  readonly 'conversation': readonly MyrmTurnType[];
  /** Step budget for this run; defaults to MyrmState's DEFAULT_MAX_STEPS (6) when omitted — a safety bound, not a per-run tunable most callers need to set. */
  readonly 'maxSteps'?: number;
  readonly 'pendingSchemaMapping': ReadonlyMap<string, SchemaMappingProposalType>;
  readonly 'pendingSourceConfirm': ReadonlyMap<string, SourceDetectionType>;
  readonly 'pockets': readonly Protocol.GeoSegmentMetricsType[];
  readonly 'question': string;
};

type RunOutputType = {
  readonly 'answer': string;
  readonly 'events': AppEventType[];
  /** Raw scratchpad observation strings in call order, independent of which step produced each. */
  readonly 'scratchpad': readonly string[];
  /** Every step paired with its observation (null for final steps). */
  readonly 'transcript': MyrmTranscriptEntryType[];
};

/**
 * Fallback answer used when the ReAct loop ends without a usable final step.
 *
 * The trailing sentence reflects why the loop fell back: `llm` is checked
 * against `NoopLlmClient` (the client used when no backend is configured) to
 * distinguish "no backend was ever invoked" from "a real backend was invoked
 * but its output was never usable" — the loop already made up to `maxSteps`
 * real calls to a configured backend in the latter case, so telling the user
 * to configure one would be false.
 */
function myrmFallback(state: MyrmState, llm: LlmClientInterface): string {
  if (state.pockets.length === 0) {
    return 'No data loaded yet.';
  }
  const reason = llm instanceof NoopLlmClient
    ? 'Configure an LLM backend in the Config tab to chat about your data.'
    : 'That one needs a bigger brain than the model I\'m running on. Open the Config tab to add an API key or switch to a stronger backend, then ask me again.';
  const top = [...state.pockets].sort((a, b) => { return b.score - a.score; })[0]!;
  return `Top pocket: ${top.pocketId} (${top.tier}, score ${top.score.toFixed(3)}). ${reason}`;
}

export class MyrmAgent {
  readonly #engine: Dagonizer<MyrmState>;
  readonly #fallback: (state: MyrmState) => string;

  private constructor(engine: Dagonizer<MyrmState>, fallback: (state: MyrmState) => string) {
    this.#engine = engine;
    this.#fallback = fallback;
  }

  /**
   * Build a fully wired MyrmAgent from the given dependencies.
   *
   * @param deps.llm - LLM client for the ReAct step node.
   * @param deps.queryClient - Worker query client for capability execution.
   */
  static build(deps: { 'llm': LlmClientInterface; 'queryClient': WorkerQueryClient }): MyrmAgent {
    const fallback = (state: MyrmState): string => { const result = myrmFallback(state, deps.llm);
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
        'pendingSchemaMapping': new Map(),
        'pendingSourceConfirm': new Map(),
        'pockets': [],
        'question': ''
      });
      return result;
    });

    return new MyrmAgent(engine, fallback);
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
    const result = await this.#engine.execute('myrm', state);
    const finalState = result.state;

    return {
      'answer': finalState.finalAnswer ?? this.#fallback(finalState),
      'events': finalState.emittedEvents,
      'scratchpad': finalState.scratchpad,
      'transcript': finalState.transcript
    };
  }
}
