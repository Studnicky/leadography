/**
 * ComposeReplyNode — LLM node that composes the final structured reply.
 *
 * Fourth and final node in the explainer pipeline. Calls LlmCall.structured
 * with the compose prompt and ExplainerReply.Schema. Sets state.reply to the
 * returned value (may be null — ExplainerAgent.run handles the fallback).
 *
 * @module
 */

import type { NodeContextType, NodeOutputType } from '@studnicky/dagonizer';
import type { LlmClientInterface } from '@studnicky/dagonizer/patterns';

import { NodeOutputBuilder, ScalarNode } from '@studnicky/dagonizer';

import type { ExplainerState } from '../ExplainerState.js';

import { ExplainerReply } from '../../../explain/ExplainerReply.js';
import { ExplainerPrompts } from '../ExplainerPrompts.js';
import { LlmCall } from '../LlmCall.js';

type Output = 'composed';

export class ComposeReplyNode extends ScalarNode<ExplainerState, Output> {
  readonly name = 'compose-reply';
  readonly outputs = ['composed'] as const;

  readonly #llm: LlmClientInterface;

  constructor(llm: LlmClientInterface) {
    super();
    this.#llm = llm;
  }

  get outputSchema(): Record<Output, { 'type': 'object' }> {
    return {
      'composed': { 'type': 'object' }
    };
  }

  protected async executeOne(
    state: ExplainerState,
    ctx: NodeContextType
  ): Promise<NodeOutputType<Output>> {
    const reply = await LlmCall.structured<ExplainerReply.Type>(
      this.#llm,
      ExplainerPrompts.compose(state),
      ExplainerReply.Schema,
      ctx.signal
    );
    // null reply is valid — ExplainerAgent.run provides the deterministic fallback
    state.reply = reply;
    return NodeOutputBuilder.of('composed');
  }
}
