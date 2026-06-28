/**
 * LlmCall — forced-schema LLM call helper for the explainer agent.
 *
 * `LlmCall.structured` is the single chat+decode primitive used by all
 * three LLM nodes in the explainer pipeline. It builds a ChatRequestType
 * with structured-output enforcement, calls llm.chat(), extracts text
 * content from the response discriminated union, and JSON-parses into T.
 * Returns null on empty content or parse failure — never throws on bad LLM output.
 *
 * @module
 */

import type { ChatResponseMessageType, PartialChatRequestType } from '@studnicky/dagonizer/adapter';
import type { LlmClientInterface } from '@studnicky/dagonizer/patterns';

import { ChatRequestBuilder } from '@studnicky/dagonizer/adapter';

export namespace LlmCall {

  /**
   * Extract the text content from a ChatResponseMessageType discriminated union.
   *
   * text → content string directly.
   * mixed → content string (prose portion).
   * tools → first toolCall arguments serialised as JSON (structured output via tool-call path).
   * Returns empty string if no content is available.
   */
  function extractContent(message: ChatResponseMessageType): string {
    if (message.variant === 'text') {
      return message.content;
    }
    if (message.variant === 'mixed') {
      return message.content;
    }
    // tools variant: structured output may arrive as tool-call arguments
    if (message.variant === 'tools' && message.toolCalls.length > 0) {
      const first = message.toolCalls[0];
      if (first !== null && first !== undefined) {
        return JSON.stringify(first.arguments);
      }
    }
    return '';
  }

  /**
   * Call the LLM with a forced-schema constraint and decode the JSON response.
   *
   * @param llm - The LLM client to call.
   * @param prompt - The user-turn prompt text.
   * @param schema - A JSON Schema object with a `$id` field.
   * @param signal - Optional AbortSignal for cancellation.
   * @returns The parsed T, or null if the response is empty or not valid JSON.
   */
  export async function structured<T>(
    llm: LlmClientInterface,
    prompt: string,
    schema: Record<string, unknown> & { readonly '$id': string },
    signal?: AbortSignal
  ): Promise<T | null> {
    const partial: PartialChatRequestType = {
      'messages': [{ 'content': prompt, 'role': 'user' }],
      'outputSchema': {
        'id': schema.$id,
        'schema': schema,
        'variant': 'schema'
      },
      ...(signal !== null && signal !== undefined ? { 'signal': signal } : {})
    };

    const request = ChatRequestBuilder.from(partial);
    const response = await llm.chat(request);
    const content = extractContent(response.message);

    if (content.length === 0) {
      return null;
    }

    try {
      return JSON.parse(content) as T;
    } catch {
      return null;
    }
  }

}
