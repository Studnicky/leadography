/**
 * Unit tests for ResilientLlmClient.
 *
 * Uses a stub LlmClientInterface that can fail a configurable number of times
 * before succeeding. All tests set baseBackoffMs: 0 to skip real delays.
 */

import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import type { ChatRequestType, ChatResponseType } from '@studnicky/dagonizer/adapter';
import type { LlmClientInterface } from '@studnicky/dagonizer/patterns';
import { LlmError } from '@studnicky/dagonizer/adapter';
import { CircuitBreaker } from '@studnicky/resilience';

import { ResilientLlmClient } from '../../src/llm/ResilientLlmClient.js';

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

const ABORT = new AbortController().signal;

const makeRequest = (): ChatRequestType => ({
  'messages': [{ 'role': 'user', 'content': 'test' }],
  'tools': [],
  'toolChoice': { 'type': 'auto' },
  'outputSchema': { 'variant': 'none' },
  'maxTokens': 256,
  'temperature': 0,
  'signal': ABORT,
});

const makeSuccessResponse = (): ChatResponseType => ({
  'finishReason': 'stop',
  'message': { 'content': 'ok', 'variant': 'text' },
  'usage': { 'completionTokens': 4, 'promptTokens': 1 },
});

const DEGRADED: ChatResponseType = {
  'finishReason': 'stop',
  'message': { 'content': '', 'variant': 'text' },
  'usage': { 'completionTokens': 0, 'promptTokens': 0 },
};

const retryableLlmError = (): LlmError =>
  new LlmError('transient', { 'reason': 'NETWORK', 'retryable': true, 'retryAfterMs': null });

const nonRetryableLlmError = (): LlmError =>
  new LlmError('auth failed', { 'reason': 'AUTH_FAILED', 'retryable': false });

/** Stub client that throws `failTimes` times then returns successResponse. */
const makeStubClient = (
  failTimes: number,
  errorFactory: () => Error = retryableLlmError,
  successResponse: ChatResponseType = makeSuccessResponse(),
): LlmClientInterface => {
  let calls = 0;
  return {
    chat(_req: ChatRequestType): Promise<ChatResponseType> {
      calls += 1;
      if (calls <= failTimes) {
        return Promise.reject(errorFactory());
      }
      return Promise.resolve(successResponse);
    },
  };
};

/** Fresh circuit breaker with default thresholds (failureThreshold=5). */
const freshCircuit = (failureThreshold = 5): CircuitBreaker =>
  CircuitBreaker.builder()
    .withFailureThreshold(failureThreshold)
    .withResetTimeoutMs(60_000)
    .build();

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe('ResilientLlmClient', () => {
  describe('retry on transient failure', () => {
    it('succeeds after 2 transient failures (3 attempts total)', async () => {
      const inner = makeStubClient(2);
      const client = new ResilientLlmClient(inner, freshCircuit(), {
        'maxAttempts': 3,
        'baseBackoffMs': 0,
      });

      const result = await client.chat(makeRequest());

      assert.equal(result.message.variant, 'text');
      // Must carry real content from the successful third attempt.
      assert.ok('content' in result.message && result.message.content === 'ok');
    });

    it('returns degraded response when all 3 attempts fail with retryable errors', async () => {
      const inner = makeStubClient(99);
      const client = new ResilientLlmClient(inner, freshCircuit(), {
        'maxAttempts': 3,
        'baseBackoffMs': 0,
      });

      const result = await client.chat(makeRequest());

      assert.deepEqual(result, DEGRADED);
    });
  });

  describe('non-retryable failure', () => {
    it('returns degraded response immediately on AUTH_FAILED (no retry)', async () => {
      let callCount = 0;
      const inner: LlmClientInterface = {
        chat(_req): Promise<ChatResponseType> {
          callCount += 1;
          return Promise.reject(nonRetryableLlmError());
        },
      };

      const client = new ResilientLlmClient(inner, freshCircuit(), {
        'maxAttempts': 3,
        'baseBackoffMs': 0,
      });

      const result = await client.chat(makeRequest());

      assert.deepEqual(result, DEGRADED);
      // Only one call must be made — no retries for non-retryable errors.
      assert.equal(callCount, 1);
    });
  });

  describe('circuit breaker', () => {
    it('returns degraded response when circuit is open', async () => {
      // failureThreshold: 2 means circuit trips after 2 consecutive failures.
      const circuit = CircuitBreaker.builder()
        .withFailureThreshold(2)
        .withResetTimeoutMs(60_000)
        .build();

      // Trip the circuit: two calls that throw non-LlmError so CircuitBreaker counts them.
      for (let i = 0; i < 2; i++) {
        try {
          await circuit.execute((): Promise<void> => Promise.reject(new Error('provider down')));
        } catch {
          // expected
        }
      }

      // Now the circuit is open — inner should never be called.
      let innerCalled = false;
      const inner: LlmClientInterface = {
        chat(_req): Promise<ChatResponseType> {
          innerCalled = true;
          return Promise.resolve(makeSuccessResponse());
        },
      };

      const client = new ResilientLlmClient(inner, circuit, {
        'maxAttempts': 3,
        'baseBackoffMs': 0,
      });

      const result = await client.chat(makeRequest());

      assert.deepEqual(result, DEGRADED);
      assert.equal(innerCalled, false, 'inner.chat must not be called when circuit is open');
    });

    it('succeeds when circuit is closed', async () => {
      const inner = makeStubClient(0);
      const client = new ResilientLlmClient(inner, freshCircuit(), {
        'maxAttempts': 3,
        'baseBackoffMs': 0,
      });

      const result = await client.chat(makeRequest());

      assert.equal(result.message.variant, 'text');
      assert.ok('content' in result.message && result.message.content === 'ok');
    });
  });

  describe('unknown error', () => {
    it('returns degraded response for unexpected thrown values', async () => {
      const inner: LlmClientInterface = {
        chat(_req): Promise<ChatResponseType> {
          return Promise.reject(new TypeError('unexpected'));
        },
      };

      const client = new ResilientLlmClient(inner, freshCircuit(), {
        'maxAttempts': 3,
        'baseBackoffMs': 0,
      });

      const result = await client.chat(makeRequest());

      assert.deepEqual(result, DEGRADED);
    });
  });
});
