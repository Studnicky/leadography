/**
 * ClassifyIntentNode — LLM node that classifies the user's intent.
 *
 * First node in the explainer pipeline. Calls LlmCall.structured with the
 * classify prompt and ExplainerIntent.Schema; sets state.intent to the
 * returned value, or to the safe default {intent:'explain-metric'} on null.
 *
 * @module
 */

import type { NodeContextType, NodeOutputType } from '@studnicky/dagonizer';
import type { LlmClientInterface } from '@studnicky/dagonizer/patterns';

import { NodeOutputBuilder, ScalarNode } from '@studnicky/dagonizer';

import type { ExplainerState } from '../ExplainerState.js';

import { ExplainerIntent } from '../../../explain/ExplainerIntent.js';
import { ExplainerPrompts } from '../ExplainerPrompts.js';
import { LlmCall } from '../LlmCall.js';

type Output = 'classified';

export class ClassifyIntentNode extends ScalarNode<ExplainerState, Output> {
  readonly name = 'classify-intent';
  readonly outputs = ['classified'] as const;

  readonly #llm: LlmClientInterface;

  constructor(llm: LlmClientInterface) {
    super();
    this.#llm = llm;
  }

  get outputSchema(): Record<Output, { 'type': 'object' }> {
    return {
      'classified': { 'type': 'object' }
    };
  }

  protected async executeOne(
    state: ExplainerState,
    ctx: NodeContextType
  ): Promise<NodeOutputType<Output>> {
    const intent = await LlmCall.structured<ExplainerIntent.Type>(
      this.#llm,
      ExplainerPrompts.classify(state),
      ExplainerIntent.Schema,
      ctx.signal
    );
    state.intent = intent ?? { 'intent': 'explain-metric' };
    return NodeOutputBuilder.of('classified');
  }
}
