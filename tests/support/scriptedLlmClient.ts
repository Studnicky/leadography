/**
 * scriptedLlmClient — deterministic in-memory LlmClientInterface stubs for tests.
 * No real LLM network calls; every response is synchronous and scripted.
 * @module
 */

import type { ChatResponseType } from '@studnicky/dagonizer/adapter';
import type { LlmClientInterface } from '@studnicky/dagonizer/patterns';

const ZERO_USAGE = { 'completionTokens': 0, 'promptTokens': 0 } as const;

export type ScriptedLlmClientType = LlmClientInterface & { 'callCount': () => number };

/** An LlmClientInterface that returns each entry's raw content in order, clamping to the last entry once the sequence is exhausted. */
export function makeSequenceLlm(contents: readonly string[]): ScriptedLlmClientType {
  let index = 0;
  return {
    'callCount': (): number => { return index; },
    'chat': (): Promise<ChatResponseType> => {
      const content = contents[Math.min(index, contents.length - 1)] ?? '';
      index += 1;
      const response: ChatResponseType = {
        'finishReason': 'stop',
        'message': { 'content': content, 'variant': 'text' },
        'usage': ZERO_USAGE
      };
      return Promise.resolve(response);
    }
  };
}

/** An LlmClientInterface that always resolves with the given raw text content. */
export function makeTextLlm(content: string): ScriptedLlmClientType {
  return makeSequenceLlm([content]);
}

/** An LlmClientInterface that returns the next scripted step, JSON.stringify'd, on each call, in order; returns empty content once the script is exhausted. */
export function makeScriptedLlm(script: readonly Record<string, unknown>[]): ScriptedLlmClientType {
  let index = 0;
  return {
    'callCount': (): number => { return index; },
    'chat': (): Promise<ChatResponseType> => {
      const step = script[index];
      index += 1;
      const content = step !== undefined ? JSON.stringify(step) : '';
      const response: ChatResponseType = {
        'finishReason': 'stop',
        'message': { 'content': content, 'variant': 'text' },
        'usage': ZERO_USAGE
      };
      return Promise.resolve(response);
    }
  };
}
