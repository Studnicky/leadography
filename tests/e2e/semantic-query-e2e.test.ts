import assert from 'node:assert/strict';
import { test } from 'node:test';

import { buildInProcessTransport, ingestBundleWithPockets, sendClear, waitForMessage } from '../support/inProcessWorker.js';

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
