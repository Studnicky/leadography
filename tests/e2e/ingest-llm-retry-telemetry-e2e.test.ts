import type { ChatResponseType } from '@studnicky/dagonizer/adapter';
import type { LlmClientInterface } from '@studnicky/dagonizer/patterns';
import type { Protocol } from '../../src/app/worker/protocol.js';
import type { ProviderIdType } from '../../src/llm/providers/ProviderId.js';

import assert from 'node:assert/strict';
import { test } from 'node:test';

import { LlmError } from '@studnicky/dagonizer/adapter';

import { ProviderInstantiator } from '../../src/llm/providers/ProviderInstantiator.js';
import { SampleDetect } from '../../src/orchestration/sampleDetect.js';
import { buildInProcessTransport, sendClear } from '../support/inProcessWorker.js';

const SUCCESS_RESPONSE: ChatResponseType = {
  'finishReason': 'stop',
  'message': { 'content': '{"vendorModel":"everflow","recordType":"click_fact","confidence":0.99}', 'variant': 'text' },
  'usage': { 'completionTokens': 1, 'promptTokens': 1 }
};

test('worker ingest progress surfaces LLM retry telemetry for fallback classification', async () => {
  const transport = await buildInProcessTransport();
  await sendClear(transport);

  const sampleDetectMutable = SampleDetect as { 'detect': typeof SampleDetect.detect };
  const providerInstantiatorMutable = ProviderInstantiator as typeof ProviderInstantiator & {
    'instantiate': typeof ProviderInstantiator.instantiate;
  };

  const originalDetect = sampleDetectMutable.detect;
  const originalInstantiate = providerInstantiatorMutable.instantiate;
  let callCount = 0;

  sampleDetectMutable.detect = async () => {
    return { 'confidence': 1, 'model': 'everflow', 'recordType': 'click_fact' };
  };
  providerInstantiatorMutable.instantiate = (_id: ProviderIdType): LlmClientInterface => {
    return {
      async chat() {
        callCount += 1;
        if (callCount <= 2) {
          throw new LlmError('retryable upstream failure', { 'reason': 'NETWORK', 'retryAfterMs': null, 'retryable': true });
        }
        return SUCCESS_RESPONSE;
      }
    };
  };

  try {
    transport.send({
      'config': {
        'apiKeys': { 'anthropic': 'test-key' },
        'providerId': 'anthropic'
      },
      'type': 'set-llm-config'
    });

    const csvContent = [
      'widget_id,foo_metric,baz_count,qux_label,zorp_value',
      '001,42,7,alpha,0.5',
      '002,13,3,beta,1.2',
      '003,99,0,gamma,0.0'
    ].join('\n');
    const uploadId = 'llm-retry-telemetry';
    const file = new File([csvContent], 'unknown_vendor.csv', { 'type': 'text/csv' });

    const progress = await new Promise<Protocol.IngestProgressType>((resolve, reject) => {
      const timer = setTimeout(() => {
        unsubscribe();
        reject(new Error('timed out after 60 s waiting for ingest:progress'));
      }, 60_000);

      const unsubscribe = transport.onMessage((msg) => {
        if (msg.type === 'source:detected' && msg.uploadId === uploadId && !msg.autoProceeded) {
          clearTimeout(timer);
          unsubscribe();
          reject(new Error('sample detect patch failed to auto-proceed the upload'));
          return;
        }
        if (msg.type === 'ingest:error' && msg.uploadId === uploadId) {
          clearTimeout(timer);
          unsubscribe();
          reject(new Error(`unexpected ingest:error: ${msg.message}`));
          return;
        }
        if (msg.type === 'ingest:progress' && msg.progress.uploadId === uploadId) {
          clearTimeout(timer);
          unsubscribe();
          resolve(msg.progress);
        }
      });

      transport.send({ 'file': file, 'type': 'upload', 'uploadId': uploadId });
    });

    assert.deepEqual(progress.llm, { 'degradedCount': 0, 'retryCount': 2 });
    assert.ok(callCount >= 3, 'the worker should have retried through the resilient client before succeeding');
  } finally {
    sampleDetectMutable.detect = originalDetect;
    providerInstantiatorMutable.instantiate = originalInstantiate;
    await sendClear(transport);
  }
});
