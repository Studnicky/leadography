/**
 * LlmCall — forced-schema LLM call helper for the Myrm agent.
 *
 * `LlmCall.structured` is the single chat+decode primitive used by the
 * Myrm ReAct step node. It builds a ChatRequestType with structured-output
 * enforcement, calls llm.chat(), extracts text content from the response
 * discriminated union, and JSON-parses into T. When a `validate` type-guard
 * is supplied, the parsed value is also checked against it — a syntactically
 * valid but degenerate/malformed shape (e.g. missing the required union
 * discriminant) is treated the same as a parse failure.
 * Returns null on empty content, parse failure, or validation failure —
 * never throws on bad LLM output.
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
   * @param opts - Optional signal for cancellation, systemPrompt prepended as the first message,
   *   and a validate type-guard checked against the parsed JSON before it is trusted as T.
   * @returns The parsed (and, when `validate` is supplied, shape-checked) T, or null if the
   *   response is empty, not valid JSON, or fails validation.
   */
  export async function structured<T>(
    llm: LlmClientInterface,
    prompt: string,
    schema: Record<string, unknown> & { readonly '$id': string },
    opts?: { readonly 'signal'?: AbortSignal; readonly 'systemPrompt'?: string; readonly 'validate'?: (value: unknown) => value is T }
  ): Promise<T | null> {
    const { signal, systemPrompt, validate } = opts ?? {};
    const messages: PartialChatRequestType['messages'] = [
      ...(systemPrompt !== undefined ? [{ 'content': systemPrompt, 'role': 'system' as const }] : []),
      { 'content': prompt, 'role': 'user' as const }
    ];

    const partial: PartialChatRequestType = {
      'messages': messages,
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

    let parsed: unknown;
    try {
      parsed = JSON.parse(content);
    } catch {
      return null;
    }

    if (validate !== undefined && !validate(parsed)) {
      return null;
    }

    return parsed as T;
  }

  /**
   * Call the LLM for a plain-text (non-structured) response.
   *
   * @param llm - The LLM client to call.
   * @param prompt - The user-turn prompt text.
   * @param opts - Optional signal for cancellation and systemPrompt prepended as the first message.
   * @returns The text content string, or null if the response is empty.
   */
  export async function text(
    llm: LlmClientInterface,
    prompt: string,
    opts?: { readonly 'signal'?: AbortSignal; readonly 'systemPrompt'?: string }
  ): Promise<string | null> {
    const { signal, systemPrompt } = opts ?? {};
    const messages: PartialChatRequestType['messages'] = [
      ...(systemPrompt !== undefined ? [{ 'content': systemPrompt, 'role': 'system' as const }] : []),
      { 'content': prompt, 'role': 'user' as const }
    ];

    const partial: PartialChatRequestType = {
      'messages': messages,
      'outputSchema': { 'variant': 'none' },
      ...(signal !== null && signal !== undefined ? { 'signal': signal } : {})
    };

    const request = ChatRequestBuilder.from(partial);
    const response = await llm.chat(request);
    const content = extractContent(response.message);

    return content.length === 0 ? null : content;
  }

}
