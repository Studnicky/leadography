import type { Protocol } from '../../src/app/worker/protocol.js';
import type { WorkerTransportInterface } from '../../src/app/runtime/WorkerTransport.js';

import assert from 'node:assert/strict';
import { test } from 'node:test';

import { buildInProcessTransport, ingestBundleWithPockets, sendClear } from '../support/inProcessWorker.js';

function waitForMessage<T extends Protocol.WorkerToUiMsgType['type']>(
  transport: WorkerTransportInterface,
  type: T,
  match: (msg: Extract<Protocol.WorkerToUiMsgType, { 'type': T }>) => boolean,
  timeoutMs: number
): Promise<Extract<Protocol.WorkerToUiMsgType, { 'type': T }>> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      unsubscribe();
      reject(new Error(`waitForMessage: timed out waiting for type=${type}`));
    }, timeoutMs);
    const unsubscribe = transport.onMessage((msg) => {
      if (msg.type === type) {
        const typed = msg as Extract<Protocol.WorkerToUiMsgType, { 'type': T }>;
        if (match(typed)) {
          clearTimeout(timer);
          unsubscribe();
          resolve(typed);
        }
      }
    });
  });
}

test('semantic:query after ingest returns ranked hits through the real worker path', async () => {
  const transport = await buildInProcessTransport();
  await sendClear(transport);

  await ingestBundleWithPockets(transport, { 'count': 120, 'seed': 20260705 });

  const queryId = 'semantic-e2e-1';
  const resultPromise = waitForMessage(transport, 'semantic:result', (msg) => {
    return msg.queryId === queryId;
  }, 30_000);

  transport.send({
    'queryId': queryId,
    'queryText': 'meta campaign leads',
    'topK': 5,
    'type': 'semantic:query'
  });

  const result = await resultPromise;

  assert.ok(result.hits.length > 0, 'semantic query must return at least one hit after ingest');
  for (const hit of result.hits) {
    assert.equal(typeof hit.id, 'string');
    assert.equal(typeof hit.score, 'number');
  }
});
