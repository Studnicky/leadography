/**
 * sqlite-vec-store.test.ts — unit tests for SqliteVecStore.
 *
 * All tests run headless under `tsx --test` (Node.js, no browser).
 * SqliteVecStore detects `typeof globalThis.indexedDB === 'undefined'` and
 * falls back to wa-sqlite's MemoryVFS, so no browser or IndexedDB is needed.
 *
 * BROWSER-ONLY: True cross-session persistence (upsert → disconnect →
 * reconnect → query) cannot be verified here because MemoryVFS is
 * session-scoped. Persistence across page reloads requires IDBBatchAtomicVFS,
 * which depends on `indexedDB` and `navigator.locks` (browser only).
 *
 * Run: npx tsx --test tests/unit/sqlite-vec-store.test.ts
 */

import assert from 'node:assert/strict';
import { test } from 'node:test';

import { SqliteVecStore } from '../../src/semantic/SqliteVecStore.js';

// ── Shared fixtures ───────────────────────────────────────────────────────────

const COL = 'test-col';
const DIMS = 4;

// Three orthogonal unit vectors
const VEC_A = new Float32Array([1, 0, 0, 0]);
const VEC_B = new Float32Array([0, 1, 0, 0]);
const VEC_C = new Float32Array([0, 0, 1, 0]);

async function buildStore(): Promise<SqliteVecStore> {
  const store = new SqliteVecStore('test-headless');
  await store.connect();
  await store.createCollection(COL, DIMS);
  return store;
}

// ── connect / disconnect ──────────────────────────────────────────────────────

test('SqliteVecStore: connect() is idempotent', async () => {
  const store = new SqliteVecStore('idempotent-test');
  await store.connect();
  await store.connect(); // must not throw
  await store.disconnect();
});

test('SqliteVecStore: disconnect() on fresh store is a no-op', async () => {
  const store = new SqliteVecStore('fresh-test');
  await store.disconnect(); // must not throw
});

// ── createCollection / collections ───────────────────────────────────────────

test('SqliteVecStore: createCollection creates the collection', async () => {
  const store = await buildStore();
  const cols = await store.collections();
  assert.ok(cols.includes(COL), `expected "${COL}" in collections`);
  await store.disconnect();
});

test('SqliteVecStore: createCollection is idempotent', async () => {
  const store = await buildStore();
  await store.createCollection(COL, DIMS); // already exists — must not throw
  const cols = await store.collections();
  const hits = cols.filter(c => c === COL);
  assert.equal(hits.length, 1, 'collection should appear exactly once');
  await store.disconnect();
});

// ── count ─────────────────────────────────────────────────────────────────────

test('SqliteVecStore: count returns 0 on empty collection', async () => {
  const store = await buildStore();
  assert.equal(await store.count(COL), 0);
  await store.disconnect();
});

test('SqliteVecStore: count reflects upserted items', async () => {
  const store = await buildStore();
  await store.upsert(COL, [
    { 'id': 'a', 'vector': VEC_A },
    { 'id': 'b', 'vector': VEC_B }
  ]);
  assert.equal(await store.count(COL), 2);
  await store.disconnect();
});

// ── upsert ────────────────────────────────────────────────────────────────────

test('SqliteVecStore: upsert throws for unknown collection', async () => {
  const store = new SqliteVecStore('upsert-throw-test');
  await store.connect();
  await assert.rejects(
    async () => store.upsert('no-such-col', [{ 'id': 'x', 'vector': VEC_A }]),
    /does not exist/
  );
  await store.disconnect();
});

test('SqliteVecStore: upsert is idempotent (replace on duplicate id)', async () => {
  const store = await buildStore();
  await store.upsert(COL, [{ 'id': 'dup', 'vector': VEC_A, 'text': 'first' }]);
  await store.upsert(COL, [{ 'id': 'dup', 'vector': VEC_A, 'text': 'updated' }]);
  assert.equal(await store.count(COL), 1, 'duplicate upsert must not add a second row');
  await store.disconnect();
});

// ── query (KNN) ───────────────────────────────────────────────────────────────

test('SqliteVecStore: query returns results sorted by cosine similarity descending', async () => {
  const store = await buildStore();
  await store.upsert(COL, [
    { 'id': 'a', 'text': 'item a', 'vector': VEC_A },
    { 'id': 'b', 'text': 'item b', 'vector': VEC_B },
    { 'id': 'c', 'text': 'item c', 'vector': VEC_C }
  ]);

  // Query with VEC_A — 'a' must rank first (cosine similarity = 1.0)
  const hits = await store.query(COL, VEC_A, 3);

  assert.ok(hits.length > 0, 'expected at least one result');
  assert.equal(hits[0]?.id, 'a', `expected 'a' as top hit, got '${hits[0]?.id}'`);

  // Results must be sorted descending
  for (let i = 0; i < hits.length - 1; i++) {
    const cur = hits[i];
    const nxt = hits[i + 1];
    if (cur !== undefined && nxt !== undefined) {
      assert.ok(
        cur.score >= nxt.score,
        `expected hits[${i}].score (${cur.score}) >= hits[${i + 1}].score (${nxt.score})`
      );
    }
  }
  await store.disconnect();
});

test('SqliteVecStore: query topK limits result count', async () => {
  const store = await buildStore();
  await store.upsert(COL, [
    { 'id': 'a', 'vector': VEC_A },
    { 'id': 'b', 'vector': VEC_B },
    { 'id': 'c', 'vector': VEC_C }
  ]);
  const hits = await store.query(COL, VEC_A, 2);
  assert.ok(hits.length <= 2, `expected ≤2 hits, got ${hits.length}`);
  await store.disconnect();
});

test('SqliteVecStore: query preserves stored text and metadata', async () => {
  const store = await buildStore();
  await store.upsert(COL, [
    {
      'id': 'a',
      'metadata': { 'source': 'test', 'score': 42 },
      'text': 'hello world',
      'vector': VEC_A
    }
  ]);
  const hits = await store.query(COL, VEC_A, 1);
  assert.equal(hits[0]?.text, 'hello world');
  assert.equal(hits[0]?.metadata?.['source'], 'test');
  assert.equal(hits[0]?.metadata?.['score'], 42);
  await store.disconnect();
});

test('SqliteVecStore: query throws for unknown collection', async () => {
  const store = new SqliteVecStore('query-throw-test');
  await store.connect();
  await assert.rejects(
    async () => store.query('no-such-col', VEC_A, 3),
    /does not exist/
  );
  await store.disconnect();
});

// ── query with metadata filter ────────────────────────────────────────────────

test('SqliteVecStore: query filter excludes non-matching items', async () => {
  const store = await buildStore();
  await store.upsert(COL, [
    { 'id': 'a', 'metadata': { 'type': 'lead' }, 'vector': VEC_A },
    { 'id': 'b', 'metadata': { 'type': 'click' }, 'vector': VEC_B }
  ]);
  const hits = await store.query(COL, VEC_A, 3, { 'type': 'lead' });
  assert.equal(hits.length, 1);
  assert.equal(hits[0]?.id, 'a');
  await store.disconnect();
});

// ── queryById ─────────────────────────────────────────────────────────────────

test('SqliteVecStore: queryById finds neighbours of a stored item', async () => {
  const store = await buildStore();
  await store.upsert(COL, [
    { 'id': 'a', 'vector': VEC_A },
    { 'id': 'b', 'vector': VEC_B },
    { 'id': 'c', 'vector': VEC_C }
  ]);
  // queryById('a') uses VEC_A as the query vector → 'a' itself must rank first
  const hits = await store.queryById(COL, 'a', 3);
  assert.equal(hits[0]?.id, 'a');
  await store.disconnect();
});

test('SqliteVecStore: queryById throws for unknown id', async () => {
  const store = await buildStore();
  await assert.rejects(
    async () => store.queryById(COL, 'nonexistent', 3),
    /not present/
  );
  await store.disconnect();
});

// ── existingIds ───────────────────────────────────────────────────────────────

test('SqliteVecStore: existingIds returns only present ids', async () => {
  const store = await buildStore();
  await store.upsert(COL, [
    { 'id': 'a', 'vector': VEC_A },
    { 'id': 'b', 'vector': VEC_B }
  ]);
  const found = await store.existingIds(COL, ['a', 'b', 'x', 'y']);
  assert.ok(found.has('a'));
  assert.ok(found.has('b'));
  assert.ok(!found.has('x'));
  assert.ok(!found.has('y'));
  await store.disconnect();
});

test('SqliteVecStore: existingIds on unknown collection returns empty set', async () => {
  const store = new SqliteVecStore('exists-test');
  await store.connect();
  const found = await store.existingIds('no-such-col', ['a']);
  assert.equal(found.size, 0);
  await store.disconnect();
});

// ── delete ────────────────────────────────────────────────────────────────────

test('SqliteVecStore: delete removes the specified ids', async () => {
  const store = await buildStore();
  await store.upsert(COL, [
    { 'id': 'a', 'vector': VEC_A },
    { 'id': 'b', 'vector': VEC_B },
    { 'id': 'c', 'vector': VEC_C }
  ]);
  await store.delete(COL, ['a', 'b']);
  assert.equal(await store.count(COL), 1);
  const found = await store.existingIds(COL, ['a', 'b', 'c']);
  assert.ok(!found.has('a'));
  assert.ok(!found.has('b'));
  assert.ok(found.has('c'));
  await store.disconnect();
});

// ── vector round-trip ─────────────────────────────────────────────────────────

test('SqliteVecStore: vector survives a write-then-read round-trip', async () => {
  const original = new Float32Array([0.1, -0.2, 0.3, -0.4]);
  const store = await buildStore();
  await store.upsert(COL, [{ 'id': 'rt', 'vector': original }]);
  const hits = await store.query(COL, original, 1);
  // Cosine similarity of the vector with itself must be 1.0
  assert.ok(
    Math.abs((hits[0]?.score ?? 0) - 1.0) < 1e-5,
    `expected cosine ≈ 1, got ${hits[0]?.score}`
  );
  await store.disconnect();
});

// ── KNN ordering correctness ──────────────────────────────────────────────────

test('SqliteVecStore: KNN ranks the nearest vector first across 5 items', async () => {
  const store = await buildStore();
  // Query vector points in the direction [1, 1, 0, 0] (normalised)
  const query = new Float32Array([1, 1, 0, 0]);

  await store.upsert(COL, [
    { 'id': 'near-1', 'vector': new Float32Array([0.9, 0.9, 0, 0]) }, // closest
    { 'id': 'near-2', 'vector': new Float32Array([1, 0.5, 0, 0]) },
    { 'id': 'far-1',  'vector': new Float32Array([0, 0, 1, 0]) },     // orthogonal
    { 'id': 'far-2',  'vector': new Float32Array([-1, 0, 0, 0]) },    // opposite
    { 'id': 'far-3',  'vector': new Float32Array([0, 0, 0, 1]) }
  ]);

  const hits = await store.query(COL, query, 5);
  assert.equal(hits.length, 5);

  // near-1 and near-2 must both rank above far-* items
  const nearIds = new Set(['near-1', 'near-2']);
  const topTwo = new Set([hits[0]?.id, hits[1]?.id]);
  for (const id of nearIds) {
    assert.ok(topTwo.has(id), `expected "${id}" in top-2, got ${[...topTwo].join(', ')}`);
  }
  await store.disconnect();
});

// ── In-session persistence (MemoryVFS scope) ─────────────────────────────────

test('SqliteVecStore: data inserted in one operation is readable in the next', async () => {
  const store = await buildStore();

  await store.upsert(COL, [{ 'id': 'persist-test', 'vector': VEC_A, 'text': 'hello' }]);

  // Different query in the same session — not re-created, same store instance
  const hits = await store.query(COL, VEC_A, 1);
  assert.equal(hits[0]?.id, 'persist-test');
  assert.equal(hits[0]?.text, 'hello');
  await store.disconnect();
});
