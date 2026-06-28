/**
 * ExplainerAgent — main-thread Dagonizer DAG runner for the explainer pipeline.
 *
 * Wires four linear ScalarNodes into a DAG:
 *   classify-intent → decide-tools → gather-context → compose-reply → done
 *
 * Build with ExplainerAgent.build(deps); run with agent.run(input).
 * When the LLM is not configured (NoopLlmClient) all structured calls return
 * null and run() returns a deterministic fallback reply rather than throwing.
 *
 * @module
 */

import type { LlmClientInterface } from '@studnicky/dagonizer/patterns';

import { DAGBuilder, Dagonizer } from '@studnicky/dagonizer';

import type { ExplainerReply } from '../../explain/ExplainerReply.js';
import type { ExplainerTurnType } from '../../explain/ExplainerTurn.js';
import type { WorkerQueryClient } from '../runtime/WorkerQueryClient.js';
import type { Protocol } from '../worker/protocol.js';

import { ExplainerState } from './ExplainerState.js';
import { ClassifyIntentNode } from './nodes/ClassifyIntentNode.js';
import { ComposeReplyNode } from './nodes/ComposeReplyNode.js';
import { DecideToolsNode } from './nodes/DecideToolsNode.js';
import { GatherContextNode } from './nodes/GatherContextNode.js';

type RunInput = {
  readonly 'conversation': readonly ExplainerTurnType[];
  readonly 'pockets': readonly Protocol.GeoSegmentMetricsType[];
  readonly 'question': string;
};

export class ExplainerAgent {
  readonly #engine: Dagonizer<ExplainerState>;

  private constructor(engine: Dagonizer<ExplainerState>) {
    this.#engine = engine;
  }

  /**
   * Build a fully wired ExplainerAgent from the given dependencies.
   *
   * @param deps.llm - LLM client for the three LLM nodes.
   * @param deps.queryClient - Worker query client for the gather-context node.
   */
  static build(deps: { 'llm': LlmClientInterface; 'queryClient': WorkerQueryClient }): ExplainerAgent {
    const classifyNode = new ClassifyIntentNode(deps.llm);
    const decideNode = new DecideToolsNode(deps.llm);
    const gatherNode = new GatherContextNode({ 'queryClient': deps.queryClient });
    const composeNode = new ComposeReplyNode(deps.llm);

    const dag = new DAGBuilder('explainer', '1.0.0')
      .entrypoint('classify-intent')
      .node('classify-intent', classifyNode, { 'classified': 'decide-tools' })
      .node('decide-tools', decideNode, { 'planned': 'gather-context' })
      .node('gather-context', gatherNode, { 'gathered': 'compose-reply' })
      .node('compose-reply', composeNode, { 'composed': 'done' })
      .terminal('done')
      .build();

    const engine = new Dagonizer<ExplainerState>({});
    engine.registerNode(classifyNode);
    engine.registerNode(decideNode);
    engine.registerNode(gatherNode);
    engine.registerNode(composeNode);
    engine.registerDAG(dag, () => {
      const result = ExplainerState.create({ 'conversation': [], 'pockets': [], 'question': '' });
      return result;
    });

    return new ExplainerAgent(engine);
  }

  /**
   * Run the explainer pipeline for the given question and pocket snapshot.
   *
   * Returns state.reply when the LLM produces a valid structured response.
   * Falls back deterministically when the LLM is not configured:
   *   - If pockets are present, summarises the top pocket by score and prompts
   *     the user to configure a backend.
   *   - If no pockets are loaded, returns a simple "No data loaded yet." message.
   */
  async run(input: RunInput): Promise<ExplainerReply.Type> {
    const state = ExplainerState.create(input);
    const result = await this.#engine.execute('explainer', state);
    const finalState = result.state;

    if (finalState.reply !== null) {
      return finalState.reply;
    }

    // Deterministic fallback — handles NoopLlmClient (every LlmCall returns null).
    if (input.pockets.length === 0) {
      return { 'actions': [], 'text': 'No data loaded yet.' };
    }

    const top = [...input.pockets].sort((a, b) => { return b.score - a.score; })[0]!;
    return {
      'actions': [],
      'text': `Top pocket: ${top.pocketId} (${top.tier}, score ${top.score.toFixed(3)}). Configure an LLM backend in LLM Settings to chat about your data.`
    };
  }
}
