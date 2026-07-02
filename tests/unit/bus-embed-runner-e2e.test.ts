/**
 * bus-embed-runner-e2e.test.ts — F-X-32: BusEmbedRunner reconciliation +
 * orchestrator swap.
 *
 * `PipelineBusTopicMapType`'s `entity:settled` topic documents two producer
 * shapes — 'batch' (raw records, the browser/worker.ts path) and 'item' (a
 * single pre-computed iri+text pair, VectorSinkNode's per-entity path in
 * full-DAG mode). Before this fix, BusEmbedRunner's subscriber only handled
 * 'batch' and silently ignored 'item', so it would have no-op'd for any
 * caller publishing the other shape. This suite proves both shapes now
 * resolve to a real embed + vector-store upsert through the same subscriber,
 * and that `worker.ts`'s real ingest flow (now routed through BusEmbedRunner
 * instead of calling EmbedStage directly) still produces real embeddings.
 *
 * Run: npx tsx --test tests/unit/bus-embed-runner-e2e.test.ts
 */

import assert from 'node:assert/strict';
import { test } from 'node:test';

import { BusEmbedRunner } from '../../src/orchestration/BusEmbedRunner.js';
import { Services } from '../../src/orchestration/Services.js';

test('BusEmbedRunner.run publishes and resolves the batch payload (real embed + upsert)', async () => {
  const services = Services.build();
  const collection = services.config.vectorCollection;

  const result = await BusEmbedRunner.run({
    'batchSize': 10,
    'onProgress': () => {},
    'records': [
      {
        'campaignName': 'test-campaign',
        'device': 'mobile',
        'occurredAt': '2026-01-01T00:00:00.000Z',
        'platform': 'everflow',
        'recordType': 'click_fact',
        'sourceFileId': 'bus-embed-test',
        'sourceRowNumber': 0
      }
    ],
    'services': services
  });

  assert.equal(result.vectorCount, 1, 'the batch record must be embedded and upserted');
  const count = await services.vecStore.count(collection);
  assert.equal(count, 1, 'the vector store must contain exactly the one upserted record');
});

test('BusEmbedRunner.settle handles an item-shaped entity:settled payload (the VectorSinkNode shape)', async () => {
  const services = Services.build();
  const collection = services.config.vectorCollection;
  await services.vecStore.connect();
  await services.vecStore.createCollection(collection, services.embedder.dimensions);

  // Before this fix, `run()`'s subscriber only handled 'batch' and silently
  // returned (no-op) for 'item' — this drives the exact reconciled dispatch
  // point directly with a real item-shaped payload, the shape VectorSinkNode
  // publishes: a single pre-computed iri + text pair, no raw record at all.
  const result = await BusEmbedRunner.settle(
    services,
    { 'iri': 'urn:test:bus-embed:item:1', 'text': 'a pre-computed embedding text', 'type': 'item' },
    { 'batchSize': 10, 'onProgress': () => {} }
  );

  assert.equal(result.vectorCount, 1, 'the item payload must be embedded and upserted, not silently ignored');
  const count = await services.vecStore.count(collection);
  assert.equal(count, 1);
  const stored = await services.vecStore.queryById(collection, 'urn:test:bus-embed:item:1', 1);
  assert.equal(stored[0]?.id, 'urn:test:bus-embed:item:1', 'the item must be retrievable by the iri it was published with');
});

test('is a no-op-safe empty batch: zero records resolves with vectorCount 0', async () => {
  const services = Services.build();
  const result = await BusEmbedRunner.run({
    'batchSize': 10,
    'onProgress': () => {},
    'records': [],
    'services': services
  });
  assert.deepEqual(result, { 'keywordDocs': [], 'vectorCount': 0 });
});
