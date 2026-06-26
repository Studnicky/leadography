/**
 * NoopLlmClient — headless LLM stub that always returns an empty text response.
 *
 * Used when no in-browser LLM adapter is available (Node.js / headless / CI).
 * Any `ClassifyNode` receiving this client will see empty content from
 * `extractContent`, interpret it as a model decline in `decodeChoice`, and
 * route to its `fallback` or `reject` port — never silently dropping the row.
 *
 * Headless behaviour: every `chat()` call resolves immediately with a `text`
 * variant response whose `content` is the empty string. No network, GPU, or
 * external calls are made. Rows handled by LLM-fallback nodes go to a
 * documented `reject-terminal` instead of a silent `skip-terminal`.
 *
 * @module
 */

import type { ChatRequestType, ChatResponseType } from '@studnicky/dagonizer/adapter';
import type { LlmClientInterface } from '@studnicky/dagonizer/patterns';

/** Minimal usage block returned for every no-op response. */
const ZERO_USAGE = { 'completionTokens': 0, 'promptTokens': 0 } as const;

export class NoopLlmClient implements LlmClientInterface {
  chat(_request: ChatRequestType): Promise<ChatResponseType> {
    const response: ChatResponseType = {
      'finishReason': 'stop',
      'message': { 'content': '', 'variant': 'text' },
      'usage': ZERO_USAGE
    };
    return Promise.resolve(response);
  }
}
