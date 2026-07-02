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
import type { MyrmStep } from '../../myrm/MyrmStep.js';
import type { MyrmTurnType } from '../../myrm/MyrmTurn.js';
import type { AppEventType } from '../machine/AppEvent.js';
import type { SchemaMappingProposalType } from '../machine/SchemaMappingProposalType.js';
import type { SourceDetectionType } from '../machine/SourceDetectionType.js';
import type { WorkerQueryClient } from '../runtime/WorkerQueryClient.js';
import type { Protocol } from '../worker/protocol.js';

import { ConfigEntity } from '../../schemas/config/ConfigEntity.js';
import { MyrmCapabilityExecutor } from './MyrmCapabilityExecutor.js';
import { MyrmState } from './MyrmState.js';
import { MyrmStepNode } from './MyrmStepNode.js';

type RunInputType = {
  readonly 'anomalies': readonly Anomaly.Type[];
  readonly 'config': ConfigEntity.Type;
  readonly 'conversation': readonly MyrmTurnType[];
  readonly 'pendingSchemaMapping': ReadonlyMap<string, SchemaMappingProposalType>;
  readonly 'pendingSourceConfirm': ReadonlyMap<string, SourceDetectionType>;
  readonly 'pockets': readonly Protocol.GeoSegmentMetricsType[];
  readonly 'question': string;
};

type RunOutputType = {
  readonly 'answer': string;
  readonly 'events': AppEventType[];
  readonly 'transcript': MyrmStep.Type[];
};

function myrmFallback(state: MyrmState): string {
  if (state.pockets.length === 0) {
    return 'No data loaded yet.';
  }
  const top = [...state.pockets].sort((a, b) => { return b.score - a.score; })[0]!;
  return `Top pocket: ${top.pocketId} (${top.tier}, score ${top.score.toFixed(3)}). Configure an LLM backend in LLM Settings to chat about your data.`;
}

export class MyrmAgent {
  readonly #engine: Dagonizer<MyrmState>;

  private constructor(engine: Dagonizer<MyrmState>) {
    this.#engine = engine;
  }

  /**
   * Build a fully wired MyrmAgent from the given dependencies.
   *
   * @param deps.llm - LLM client for the ReAct step node.
   * @param deps.queryClient - Worker query client for capability execution.
   */
  static build(deps: { 'llm': LlmClientInterface; 'queryClient': WorkerQueryClient }): MyrmAgent {
    const executor = new MyrmCapabilityExecutor();
    const stepNode = new MyrmStepNode({
      'executor': executor,
      'fallback': myrmFallback,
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

    return new MyrmAgent(engine);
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
      'answer': finalState.finalAnswer ?? myrmFallback(finalState),
      'events': finalState.emittedEvents,
      'transcript': finalState.transcript
    };
  }
}
