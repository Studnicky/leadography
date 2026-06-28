/**
 * ResilientLlmClient — LlmClientInterface decorator that adds retry-with-
 * exponential-backoff, circuit-breaking, and optional token-bucket rate
 * limiting to any inner LlmClientInterface.
 *
 * Degradation contract: on exhausted retries, open circuit, or non-retryable
 * failure the client returns an empty-text response structurally identical to
 * NoopLlmClient — no exception escapes the chat() boundary. The DAG node
 * receives empty content, interprets it as a model decline, and routes to its
 * `fallback` or `reject` port rather than crashing the pipeline.
 *
 * @module
 */

import type { ChatRequestType, ChatResponseType } from '@studnicky/dagonizer/adapter';
import type { LlmClientInterface } from '@studnicky/dagonizer/patterns';
import type { CircuitBreaker, TokenBucket } from '@studnicky/resilience';

import { LlmError } from '@studnicky/dagonizer/adapter';
import { CircuitBreakerOpenError } from '@studnicky/resilience';

type RetryOptions = {
  /** Base exponential-backoff delay in ms. Default: 200. */
  readonly 'baseBackoffMs'?: number;
  /** Maximum number of chat() attempts including the first. Default: 3. */
  readonly 'maxAttempts'?: number;
  /** Cap on backoff delay in ms. Default: 5 000. */
  readonly 'maxBackoffMs'?: number;
  /** Optional TokenBucket rate limiter; awaited before each call attempt. */
  readonly 'tokenBucket'?: TokenBucket;
};

/** Sentinel returned by attemptCall when the caller should retry. */
type AttemptResult =
  | { readonly 'outcome': 'success'; readonly 'response': ChatResponseType }
  | { readonly 'outcome': 'retry' }
  | { readonly 'outcome': 'degrade' };

/** Minimal usage block for every degraded response. */
const ZERO_USAGE = { 'completionTokens': 0, 'promptTokens': 0 } as const;

/** Empty-text response returned on graceful degradation (matches NoopLlmClient). */
const DEGRADED_RESPONSE: ChatResponseType = {
  'finishReason': 'stop',
  'message': { 'content': '', 'variant': 'text' },
  'usage': ZERO_USAGE
};

const DEFAULT_MAX_ATTEMPTS = 3;
const DEFAULT_BASE_BACKOFF_MS = 200;
const DEFAULT_MAX_BACKOFF_MS = 5_000;

/**
 * Promise that resolves after `ms` milliseconds.
 * Rejects with an AbortError if `signal` fires first.
 * Extracted from the loop to satisfy v8Optimization/tryCatchInLoops.
 */
const sleep = (ms: number, signal: AbortSignal): Promise<void> =>
{return new Promise<void>((resolve, reject) => {
  if (signal.aborted) {
    reject(new DOMException('Aborted', 'AbortError'));
    return;
  }
  const id = setTimeout(resolve, ms);
  signal.addEventListener('abort', () => {
    clearTimeout(id);
    reject(new DOMException('Aborted', 'AbortError'));
  }, { 'once': true });
});};

/**
 * Await exponential backoff. Returns true when the sleep completes normally;
 * returns false when the AbortSignal fires (caller should degrade).
 * Wrapper exists to keep try-catch out of the retry loop.
 */
const tryBackoff = async (ms: number, signal: AbortSignal): Promise<boolean> => {
  try {
    await sleep(ms, signal);
    return true;
  } catch {
    return false;
  }
};

/**
 * Consume a token from the bucket if one is provided. Returns true on success
 * or when no bucket is configured; returns false when the signal aborts.
 * Wrapper exists to keep try-catch out of the retry loop.
 */
const tryConsumeToken = async (
  bucket: TokenBucket | undefined,
  signal: AbortSignal
): Promise<boolean> => {
  if (bucket === undefined) {
    return true;
  }
  try {
    await bucket.waitForToken({ 'signal': signal });
    return true;
  } catch {
    return false;
  }
};

/**
 * Dispatch one chat attempt through the circuit breaker.
 * Returns an AttemptResult discriminated on `outcome`:
 *   'success' — response is ready.
 *   'retry'   — transient failure; caller may try again after backoff.
 *   'degrade' — non-retryable failure or open circuit; caller must degrade.
 * Wrapper exists to keep try-catch out of the retry loop.
 */
const tryDispatch = async (
  circuit: CircuitBreaker,
  inner: LlmClientInterface,
  request: ChatRequestType
): Promise<AttemptResult> => {
  try {
    const response = await circuit.execute(() => { const result = inner.chat(request); return result; });
    return { 'outcome': 'success', 'response': response };
  } catch (err) {
    if (err instanceof CircuitBreakerOpenError) {
      return { 'outcome': 'degrade' };
    }
    if (err instanceof LlmError) {
      return err.classification.retryable
        ? { 'outcome': 'retry' }
        : { 'outcome': 'degrade' };
    }
    return { 'outcome': 'degrade' };
  }
};

/**
 * Decorator that wraps any LlmClientInterface with:
 *   - Per-provider CircuitBreaker (trips on repeated failures)
 *   - Exponential-backoff retry loop for transient / rate-limit errors
 *   - Optional TokenBucket rate limiter (awaited before each attempt)
 *   - Graceful degradation to empty-text on exhaustion or open circuit
 */
export class ResilientLlmClient implements LlmClientInterface {
  readonly #inner: LlmClientInterface;
  readonly #circuit: CircuitBreaker;
  readonly #tokenBucket: TokenBucket | undefined;
  readonly #maxAttempts: number;
  readonly #baseBackoffMs: number;
  readonly #maxBackoffMs: number;

  constructor(
    inner: LlmClientInterface,
    circuit: CircuitBreaker,
    options: RetryOptions = {}
  ) {
    this.#inner = inner;
    this.#circuit = circuit;
    this.#tokenBucket = options.tokenBucket;
    this.#maxAttempts = options.maxAttempts ?? DEFAULT_MAX_ATTEMPTS;
    this.#baseBackoffMs = options.baseBackoffMs ?? DEFAULT_BASE_BACKOFF_MS;
    this.#maxBackoffMs = options.maxBackoffMs ?? DEFAULT_MAX_BACKOFF_MS;
  }

  async chat(request: ChatRequestType): Promise<ChatResponseType> {
    for (let attempt = 0; attempt < this.#maxAttempts; attempt++) {
      // Exponential backoff before every retry (not the first attempt).
      if (attempt > 0) {
        const backoffMs = Math.min(
          this.#baseBackoffMs * 2 ** (attempt - 1),
          this.#maxBackoffMs
        );
        const slept = await tryBackoff(backoffMs, request.signal);
        if (!slept) {
          return DEGRADED_RESPONSE;
        }
      }

      // Rate-limit: consume a token before the call (blocks until one is available).
      const tokenOk = await tryConsumeToken(this.#tokenBucket, request.signal);
      if (!tokenOk) {
        return DEGRADED_RESPONSE;
      }

      const result = await tryDispatch(this.#circuit, this.#inner, request);
      if (result.outcome === 'success') {
        return result.response;
      }
      if (result.outcome === 'degrade') {
        return DEGRADED_RESPONSE;
      }
      // outcome === 'retry' — continue loop
    }

    // All attempts exhausted — return degraded response.
    return DEGRADED_RESPONSE;
  }
}
