import type { ChatRequestType, ChatResponseType } from '@studnicky/dagonizer/adapter';
import type { LlmClientInterface } from '@studnicky/dagonizer/patterns';
import type { SourcePayload } from '../../src/dags/state/SourcePayload.js';

import assert from 'node:assert/strict';
import { test } from 'node:test';

import { LlmError } from '@studnicky/dagonizer/adapter';
import { CircuitBreaker } from '@studnicky/resilience';

import { bytesBlobPart } from '../support/bytesBlobPart.js';
import { Generators } from '../../src/generators/index.js';
import { ResilientLlmClient } from '../../src/llm/ResilientLlmClient.js';
import { Services } from '../../src/orchestration/Services.js';
import { runIngest } from '../../src/orchestration/runIngest.js';

const SUCCESS_CONTENT = '{"vendorModel":"everflow","recordType":"click_fact","confidence":0.99}';

const SUCCESS_RESPONSE: ChatResponseType = {
  'finishReason': 'stop',
  'message': { 'content': SUCCESS_CONTENT, 'variant': 'text' },
  'usage': { 'completionTokens': 1, 'promptTokens': 1 }
};

function request(): ChatRequestType {
  return {
    'messages': [{ 'content': 'detect vendor', 'role': 'user' }],
    'signal': new AbortController().signal
  } as ChatRequestType;
}

test('ResilientLlmClient retries transient LLM failures and returns the eventual success response', async () => {
  let callCount = 0;
  const retryEvents: Array<{ 'attemptNumber': number; 'backoffMs': number }> = [];
  const inner: LlmClientInterface = {
    async chat(_request) {
      callCount += 1;
      if (callCount < 3) {
        throw new LlmError('network retry', { 'reason': 'NETWORK', 'retryAfterMs': null, 'retryable': true });
      }
      return SUCCESS_RESPONSE;
    }
  };

  const client = new ResilientLlmClient(
    inner,
    CircuitBreaker.builder().withFailureThreshold(5).withResetTimeoutMs(60_000).build(),
    {
      'baseBackoffMs': 1,
      'maxAttempts': 3,
      'maxBackoffMs': 1,
      'onRetry': (event) => {
        retryEvents.push({ 'attemptNumber': event.attemptNumber, 'backoffMs': event.backoffMs });
      }
    }
  );

  const response = await client.chat(request());
  assert.equal(response.message.variant, 'text');
  const responseContent = response.message.variant === 'text' ? response.message.content : null;

  assert.equal(callCount, 3);
  assert.equal(responseContent, SUCCESS_CONTENT);
  assert.deepEqual(retryEvents, [
    { 'attemptNumber': 2, 'backoffMs': 1 },
    { 'attemptNumber': 3, 'backoffMs': 1 }
  ]);
});

test('ResilientLlmClient degrades after exhausting the bounded retry budget', async () => {
  let callCount = 0;
  const retryReasons: string[] = [];
  const degradeEvents: string[] = [];
  const inner: LlmClientInterface = {
    async chat(_request) {
      callCount += 1;
      throw new LlmError('upstream still unavailable', { 'reason': 'NETWORK', 'retryAfterMs': null, 'retryable': true });
    }
  };

  const client = new ResilientLlmClient(
    inner,
    CircuitBreaker.builder().withFailureThreshold(5).withResetTimeoutMs(60_000).build(),
    {
      'baseBackoffMs': 1,
      'maxAttempts': 3,
      'maxBackoffMs': 1,
      'onDegrade': (event) => {
        degradeEvents.push(event.reason);
      },
      'onRetry': (event) => {
        retryReasons.push(event.reason);
      }
    }
  );

  const response = await client.chat(request());
  assert.equal(response.message.variant, 'text');
  const responseContent = response.message.variant === 'text' ? response.message.content : null;

  assert.equal(callCount, 3);
  assert.equal(responseContent, '');
  assert.deepEqual(retryReasons, ['retryable-error', 'retryable-error']);
  assert.deepEqual(degradeEvents, ['attempts-exhausted']);
});

test('runIngest keeps deterministic detection first and never calls the LLM fallback on a known-good source', async () => {
  let llmCallCount = 0;
  const llm: LlmClientInterface = {
    async chat(_request) {
      llmCallCount += 1;
      return SUCCESS_RESPONSE;
    }
  };

  const bundle = await Generators.generateBundle({
    'options': { 'count': 20, 'seed': 4242 },
    'platforms': ['everflow']
  });
  const exportFile = bundle[0];
  assert.ok(exportFile !== undefined, 'expected the generator to produce an everflow export');

  const source: SourcePayload.Type = {
    'fileId': 'deterministic-bypass-everflow',
    'fileName': exportFile.filename,
    'formatHint': exportFile.format as SourcePayload.FormatHintType,
    'mimeType': exportFile.mimeType.length > 0 ? exportFile.mimeType : null,
    'sizeBytes': exportFile.bytes.byteLength,
    'source': new Blob([bytesBlobPart(exportFile.bytes)]),
    'uploadedAt': Date.now()
  };

  const { metrics } = await runIngest({
    'graph': false,
    'llmClient': llm,
    'services': Services.build(),
    'sources': [source]
  });

  assert.equal(llmCallCount, 0, 'deterministic adapter detection should bypass the LLM fallback entirely');
  assert.ok(Object.keys(metrics).length > 0, 'the known-good source should still ingest into real metric buckets');
});
