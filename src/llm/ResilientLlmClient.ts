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
  /** Optional observer invoked before each retry attempt. */
  readonly 'onRetry'?: (event: RetryObservedEventType) => void;
  /** Optional observer invoked when the wrapper degrades instead of throwing. */
  readonly 'onDegrade'?: (event: DegradeObservedEventType) => void;
  /** Optional TokenBucket rate limiter; awaited before each call attempt. */
  readonly 'tokenBucket'?: TokenBucket;
};

type RetryReasonType = 'retryable-error';
type DegradeReasonType = 'aborted' | 'attempts-exhausted' | 'circuit-open' | 'non-retryable-error' | 'unknown-error';

type RetryObservedEventType = {
  readonly 'attemptNumber': number;
  readonly 'backoffMs': number;
  readonly 'maxAttempts': number;
  readonly 'reason': RetryReasonType;
};

type DegradeObservedEventType = {
  readonly 'attemptCount': number;
  readonly 'maxAttempts': number;
  readonly 'reason': DegradeReasonType;
};

/** Sentinel returned by attemptCall when the caller should retry. */
type AttemptResult =
  | { readonly 'outcome': 'success'; readonly 'response': ChatResponseType }
  | { readonly 'outcome': 'retry'; readonly 'reason': RetryReasonType }
  | { readonly 'outcome': 'degrade'; readonly 'reason': DegradeReasonType };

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
  readonly #onRetry: ((event: RetryObservedEventType) => void) | undefined;
  readonly #onDegrade: ((event: DegradeObservedEventType) => void) | undefined;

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
    this.#onRetry = options.onRetry;
    this.#onDegrade = options.onDegrade;
  }

  /**
   * Dispatch one chat attempt through the circuit breaker.
   * Returns an AttemptResult discriminated on `outcome`:
   *   'success' — response is ready.
   *   'retry'   — transient failure; caller may try again after backoff.
   *   'degrade' — non-retryable failure or open circuit; caller must degrade.
   * Extracted from the retry loop to avoid V8 try-catch-in-loop deoptimisation.
   */
  static async #attempt(
    circuit: CircuitBreaker,
    inner: LlmClientInterface,
    request: ChatRequestType
  ): Promise<AttemptResult> {
    try {
      const response = await circuit.execute(() => { const result = inner.chat(request); return result; });
      return { 'outcome': 'success', 'response': response };
    } catch (err) {
      if (err instanceof CircuitBreakerOpenError) {
        return { 'outcome': 'degrade', 'reason': 'circuit-open' };
      }
      if (err instanceof LlmError) {
        return err.classification.retryable
          ? { 'outcome': 'retry', 'reason': 'retryable-error' }
          : { 'outcome': 'degrade', 'reason': 'non-retryable-error' };
      }
      return { 'outcome': 'degrade', 'reason': 'unknown-error' };
    }
  }

  async chat(request: ChatRequestType): Promise<ChatResponseType> {
    let attemptsUsed = 0;
    try {
      for (let attempt = 0; attempt < this.#maxAttempts; attempt++) {
        attemptsUsed = attempt + 1;
        // Exponential backoff before every retry (not the first attempt).
        // Throws AbortError when signal fires — caught by the method-level catch.
        if (attempt > 0) {
          const backoffMs = Math.min(
            this.#baseBackoffMs * 2 ** (attempt - 1),
            this.#maxBackoffMs
          );
          await sleep(backoffMs, request.signal);
        }

        // Rate-limit: consume a token before the call (blocks until one is available).
        // Throws when signal fires — caught by the method-level catch.
        if (this.#tokenBucket !== undefined) {
          await this.#tokenBucket.waitForToken({ 'signal': request.signal });
        }

        // LLM HTTP dispatch — all network exceptions are handled inside #attempt.
        const result = await ResilientLlmClient.#attempt(this.#circuit, this.#inner, request);
        if (result.outcome === 'success') {
          return result.response;
        }
        if (result.outcome === 'degrade') {
          this.#onDegrade?.({
            'attemptCount': attemptsUsed,
            'maxAttempts': this.#maxAttempts,
            'reason': result.reason
          });
          return DEGRADED_RESPONSE;
        }
        const nextAttempt = attempt + 2;
        if (nextAttempt <= this.#maxAttempts) {
          const backoffMs = Math.min(
            this.#baseBackoffMs * 2 ** attempt,
            this.#maxBackoffMs
          );
          this.#onRetry?.({
            'attemptNumber': nextAttempt,
            'backoffMs': backoffMs,
            'maxAttempts': this.#maxAttempts,
            'reason': result.reason
          });
        }
      }
    } catch {
      // Signal aborted during backoff or token wait — degrade gracefully.
      this.#onDegrade?.({
        'attemptCount': attemptsUsed,
        'maxAttempts': this.#maxAttempts,
        'reason': 'aborted'
      });
      return DEGRADED_RESPONSE;
    }

    // All attempts exhausted — return degraded response.
    this.#onDegrade?.({
      'attemptCount': attemptsUsed,
      'maxAttempts': this.#maxAttempts,
      'reason': 'attempts-exhausted'
    });
    return DEGRADED_RESPONSE;
  }
}
