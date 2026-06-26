/**
 * ClassifyNode — abstract base for LLM-driven classification decisions.
 *
 * Extends DecisionNode with a fixed output port set ('hit' | 'fallback' |
 * 'reject') and overrides composeRequest to attach structured-output schema
 * enforcement so the model must conform to the subclass's outputSchemaObject.
 *
 * @module
 */

import type { PartialChatRequestType } from '@studnicky/dagonizer/adapter';
import type { NodeStateInterface } from '@studnicky/dagonizer/types';

import { DecisionNode } from '@studnicky/dagonizer/patterns';

export abstract class ClassifyNode<
  TState extends NodeStateInterface,
  TChoice
> extends DecisionNode<TState, TChoice, 'hit' | 'fallback' | 'reject'> {

  /** JSON Schema object the model must conform to. Must carry a unique $id. */
  protected abstract readonly outputSchemaObject: Record<string, unknown> & { readonly '$id': string };

  protected override composeRequest(prompt: string, signal: AbortSignal): PartialChatRequestType {
    return {
      'messages': [{ 'content': prompt, 'role': 'user' }],
      'outputSchema': {
        'id': this.outputSchemaObject.$id,
        'schema': this.outputSchemaObject,
        'variant': 'schema'
      },
      'signal': signal
    };
  }

}
