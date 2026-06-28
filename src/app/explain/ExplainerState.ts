/**
 * ExplainerState — Dagonizer DAG state for the explainer agent pipeline.
 *
 * Flows through classify-intent → decide-tools → gather-context → compose-reply.
 * Initialized with the current user question, conversation history, and pocket
 * snapshot; derived fields (intent, toolPlan, context, reply) are set by nodes.
 *
 * @module
 */

import { NodeStateBase } from '@studnicky/dagonizer';

import type { ExplainerIntent } from '../../explain/ExplainerIntent.js';
import type { ExplainerReply } from '../../explain/ExplainerReply.js';
import type { ExplainerTurnType } from '../../explain/ExplainerTurn.js';
import type { ToolCatalog } from '../../explain/ToolCatalog.js';
import type { Protocol } from '../worker/protocol.js';

type InitType = {
  readonly 'conversation': readonly ExplainerTurnType[];
  readonly 'pockets': readonly Protocol.GeoSegmentMetricsType[];
  readonly 'question': string;
};

export class ExplainerState extends NodeStateBase {
  /** The current user question. */
  question = '';
  /** Prior conversation turns, most recent last. */
  conversation: readonly ExplainerTurnType[] = [];
  /** Pocket snapshot for grounding and coordinate lookup. */
  pockets: readonly Protocol.GeoSegmentMetricsType[] = [];
  /** Classified user intent; set by the classify-intent node. */
  intent: ExplainerIntent.Type | null = null;
  /** Resolved tool names to run; set by the decide-tools node. */
  toolPlan: readonly ToolCatalog.ToolNameType[] = [];
  /** Grounding text assembled from tool results; set by the gather-context node. */
  context = '';
  /** Final structured reply; set by the compose-reply node. */
  reply: ExplainerReply.Type | null = null;

  /** Produce a fresh ExplainerState from the request inputs. */
  static create(init: InitType): ExplainerState {
    const state = new ExplainerState();
    state.question = init.question;
    state.conversation = init.conversation;
    state.pockets = init.pockets;
    return state;
  }
}
