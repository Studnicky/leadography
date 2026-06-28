/**
 * Persistence durability tests.
 *
 * Covers InMemoryPersistenceStore, WorkerPersistence round-trip, clear,
 * and InMemoryVecStore serialize/restore.
 *
 * @module
 */

import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import type { GeoSegmentMetrics } from '../../src/dags/state/GeoSegmentMetrics.js';
import { InMemoryPersistenceStore } from '../../src/orchestration/persistence/InMemoryPersistenceStore.js';
import { WorkerPersistence } from '../../src/orchestration/persistence/WorkerPersistence.js';
import { InMemoryVecStore } from '../../src/semantic/InMemoryVecStore.js';
import type { VecStoreSnapshotType } from '../../src/semantic/types/VecStoreSnapshotType.js';

// ── Helpers ──────────────────────────────────────────────────────────────────

function makeMetrics(): GeoSegmentMetrics.FoldAccumulatorType {
  return {
    'pocket:test': {
      'clickSeries': [],
      'counters': {
        'approvalLatencyCount': 0,
        'approvalLatencyMsSum': 0,
        'approvedCount': 2,
        'clickCount': 10,
        'complaintCount': 0,
        'duplicateCount': 0,
        'leadCount': 5,
        'payout': 50,
        'postbackCount': 0,
        'refundValue': 0,
        'rejectedCount': 1,
        'reportedConversions': 0,
        'revenue': 100,
        'saleValue': 0,
        'spend': 20,
        'totalCount': 11,
        'unsubscribeCount': 0,
        'validContactCount': 5
      },
      'cplSeries': [],
      'dimensionKey': {
        'country': 'US',
        'daypart': 9,
        'device': 'mobile',
        'geohash': 'abcd',
        'offerId': 'offer1',
        'page': null,
        'platform': 'test-platform',
        'region': null
      },
      'metrics': {
        'approvedLeadRate': 0.4,
        'cpl': 4,
        'margin': 0.8,
        'revenuePerLead': 20,
        'tier': 'scale',
        'trafficQuality': 0.9
      },
      'sampleIris': ['urn:test:record:1'],
      'updatedAt': 1700000000000
    }
  };
}

function makeVecSnapshot(): VecStoreSnapshotType {
  return {
    'collections': {
      'leads': {
        'dimensions': 4,
        'items': [
          {
            'id': 'item-1',
            'metadata': { 'platform': 'test' },
            'text': 'test lead text',
            'vector': [0.1, 0.2, 0.3, 0.4]
          }
        ]
      }
    }
  };
}

// ── Test suites ───────────────────────────────────────────────────────────────

describe('InMemoryPersistenceStore', () => {
  it('connect and disconnect are no-ops', async () => {
    const store = new InMemoryPersistenceStore();
    await assert.doesNotReject(store.connect());
    await assert.doesNotReject(store.disconnect());
  });

  it('save then load returns the value', async () => {
    const store = new InMemoryPersistenceStore();
    await store.save('key1', 'value1');
    const result = await store.load('key1');
    assert.equal(result, 'value1');
  });

  it('load returns null for missing key', async () => {
    const store = new InMemoryPersistenceStore();
    const result = await store.load('nonexistent');
    assert.equal(result, null);
  });

  it('delete removes a key', async () => {
    const store = new InMemoryPersistenceStore();
    await store.save('key1', 'value1');
    await store.delete('key1');
    const result = await store.load('key1');
    assert.equal(result, null);
  });

  it('delete is a no-op for missing key', async () => {
    const store = new InMemoryPersistenceStore();
    await assert.doesNotReject(store.delete('nonexistent'));
  });
});

describe('WorkerPersistence', () => {
  it('round-trip: persist then hydrate restores all four slots', async () => {
    const store = new InMemoryPersistenceStore();
    await store.connect();

    const metrics = makeMetrics();
    const graphNQuads = '<urn:s> <urn:p> <urn:o> .\n';
    const vecSnapshot = makeVecSnapshot();
    const keywordJson = JSON.stringify({ test: true });

    await WorkerPersistence.persist(store, metrics, graphNQuads, vecSnapshot, keywordJson);

    const result = await WorkerPersistence.hydrate(store);
    assert.notEqual(result, null);
    assert.deepEqual(result!.metrics, metrics);
    assert.equal(result!.graphNQuads, graphNQuads);
    assert.deepEqual(result!.vecSnapshot, vecSnapshot);
    assert.equal(result!.keywordJson, keywordJson);
  });

  it('hydrate returns null when no data persisted', async () => {
    const store = new InMemoryPersistenceStore();
    await store.connect();
    const result = await WorkerPersistence.hydrate(store);
    assert.equal(result, null);
  });

  it('hydrate uses defaults for missing optional slots', async () => {
    const store = new InMemoryPersistenceStore();
    await store.connect();
    // Only save fold — omit graph, vec, keyword
    await store.save(WorkerPersistence.KEYS.FOLD, JSON.stringify(makeMetrics()));

    const result = await WorkerPersistence.hydrate(store);
    assert.notEqual(result, null);
    assert.equal(result!.graphNQuads, '');
    assert.deepEqual(result!.vecSnapshot, { 'collections': {} });
    assert.equal(result!.keywordJson, '{}');
  });

  it('clear wipes all keys so subsequent hydrate returns null', async () => {
    const store = new InMemoryPersistenceStore();
    await store.connect();

    await WorkerPersistence.persist(
      store,
      makeMetrics(),
      '<urn:s> <urn:p> <urn:o> .\n',
      makeVecSnapshot(),
      '{}'
    );
    await WorkerPersistence.clear(store);

    const result = await WorkerPersistence.hydrate(store);
    assert.equal(result, null);
  });
});

describe('InMemoryVecStore serialize/restore', () => {
  it('round-trip: serialize then restore reconstructs items', async () => {
    const original = new InMemoryVecStore();
    await original.connect();
    await original.createCollection('leads', 4);
    await original.upsert('leads', [
      {
        'id': 'item-1',
        'metadata': { 'platform': 'test' },
        'text': 'hello world',
        'vector': new Float32Array([0.1, 0.2, 0.3, 0.4])
      },
      {
        'id': 'item-2',
        'vector': new Float32Array([0.5, 0.6, 0.7, 0.8])
      }
    ]);

    const snapshot = original.serialize();
    const restored = InMemoryVecStore.restore(snapshot);

    // Restored store should have same count
    const count = await restored.count('leads');
    assert.equal(count, 2);

    // Query by zero vector — both items should be returned
    const results = await restored.query('leads', new Float32Array(4), 10);
    assert.equal(results.length, 2);

    const item1 = results.find((r) => { return r.id === 'item-1'; });
    assert.ok(item1, 'item-1 should be present');
    assert.equal(item1!.text, 'hello world');
    assert.deepEqual(item1!.metadata, { 'platform': 'test' });

    const item2 = results.find((r) => { return r.id === 'item-2'; });
    assert.ok(item2, 'item-2 should be present');
    assert.equal(item2!.text, undefined);
  });

  it('empty store serializes and restores to empty', async () => {
    const original = new InMemoryVecStore();
    await original.connect();
    const snapshot = original.serialize();
    const restored = InMemoryVecStore.restore(snapshot);
    const collections = await restored.collections();
    assert.deepEqual(collections, []);
  });

  it('snapshot is JSON-serializable', () => {
    const original = new InMemoryVecStore();
    const snapshot = original.serialize();
    const json = JSON.stringify(snapshot);
    const parsed = JSON.parse(json) as VecStoreSnapshotType;
    assert.deepEqual(parsed, snapshot);
  });
});
