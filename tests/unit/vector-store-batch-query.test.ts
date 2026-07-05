/**
 * vector-store-batch-query.test.ts — F-PERF-7: `queryByIds` must return the
 * same candidates as calling `queryById` once per id, for both backends, and
 * must not throw when some requested ids have no stored vector (it omits
 * them from the result map rather than failing the whole batch).
 *
 * Run: npx tsx --test tests/unit/vector-store-batch-query.test.ts
 */

import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import type { VectorStoreInterface } from '../../src/semantic/types/VectorStoreInterface.js';

import { InMemoryVecStore } from '../../src/semantic/InMemoryVecStore.js';
import { SqliteVecStore } from '../../src/semantic/SqliteVecStore.js';

const DIMS = 8;
const COLLECTION = 'batch-query-test';

function vec(...nonZero: readonly [number, number][]): Float32Array {
  const v = new Float32Array(DIMS);
  for (const [idx, value] of nonZero) {
    v[idx] = value;
  }
  return v;
}

async function seed(store: VectorStoreInterface): Promise<void> {
  await store.connect();
  await store.createCollection(COLLECTION, DIMS);
  await store.upsert(COLLECTION, [
    { 'id': 'a', 'vector': vec([0, 1]) },
    { 'id': 'b', 'vector': vec([0, 0.99], [1, 0.05]) },
    { 'id': 'c', 'vector': vec([DIMS - 1, 1]) },
    { 'id': 'd', 'vector': vec([2, 1]) }
  ]);
}

const BACKENDS: readonly (readonly [string, () => VectorStoreInterface])[] = [
  ['InMemoryVecStore', () => { return new InMemoryVecStore(); }],
  ['SqliteVecStore', () => { return new SqliteVecStore(`test-batch-query-${Date.now()}-${Math.random()}`); }]
];

describe('SqliteVecStore — serialize', () => {

  it('round-trips into a detached InMemoryVecStore with the same query results', async () => {
    const sqliteStore = new SqliteVecStore(`test-snapshot-${Date.now()}-${Math.random()}`);
    await seed(sqliteStore);

    const snapshot = await sqliteStore.serialize();
    const detached = InMemoryVecStore.restore(snapshot);

    const sqliteResults = await sqliteStore.queryByIds(COLLECTION, ['a', 'b', 'c'], 3);
    const detachedResults = await detached.queryByIds(COLLECTION, ['a', 'b', 'c'], 3);

    assert.equal(detachedResults.size, sqliteResults.size);
    for (const id of ['a', 'b', 'c']) {
      const expected = sqliteResults.get(id)?.map((r) => { return { 'id': r.id, 'score': r.score }; });
      const actual = detachedResults.get(id)?.map((r) => { return { 'id': r.id, 'score': r.score }; });
      assert.deepEqual(actual, expected, `detached snapshot result for "${id}" must match sqlite store`);
    }
  });

});

for (const [label, make] of BACKENDS) {
  describe(`${label} — queryByIds`, () => {

    it('returns the same candidates as one queryById call per id', async () => {
      const store = make();
      await seed(store);

      const perId = new Map<string, readonly { 'id': string; 'score': number }[]>();
      for (const id of ['a', 'b', 'c']) {
        const result = await store.queryById(COLLECTION, id, 3);
        perId.set(id, result.map((r) => { return { 'id': r.id, 'score': r.score }; }));
      }

      const batched = await store.queryByIds(COLLECTION, ['a', 'b', 'c'], 3);

      assert.equal(batched.size, 3);
      for (const id of ['a', 'b', 'c']) {
        const expected = perId.get(id);
        const actual = batched.get(id)?.map((r) => { return { 'id': r.id, 'score': r.score }; });
        assert.deepEqual(actual, expected, `queryByIds result for "${id}" must match queryById`);
      }
    });

    it('omits ids with no stored vector instead of throwing', async () => {
      const store = make();
      await seed(store);

      const batched = await store.queryByIds(COLLECTION, ['a', 'urn:not-indexed'], 3);

      assert.equal(batched.size, 1);
      assert.ok(batched.has('a'));
      assert.ok(!batched.has('urn:not-indexed'));
    });

    it('is a no-op for an empty id list', async () => {
      const store = make();
      await seed(store);

      const batched = await store.queryByIds(COLLECTION, [], 3);
      assert.equal(batched.size, 0);
    });

  });
}
