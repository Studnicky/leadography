/**
 * worker-persistence.test.ts — worker snapshot metadata and TTL behavior.
 *
 * Run: npx tsx --test tests/unit/worker-persistence.test.ts
 */

import assert from 'node:assert/strict';
import { test } from 'node:test';

import { InMemoryPersistenceStore } from '../../src/orchestration/persistence/InMemoryPersistenceStore.js';
import { WorkerPersistence } from '../../src/orchestration/persistence/WorkerPersistence.js';

const DAY_MS = 24 * 60 * 60 * 1000;
const EMPTY_VEC_SNAPSHOT = { 'collections': {} };

test('persist writes worker snapshot metadata with a 24 hour expiry', async () => {
  const store = new InMemoryPersistenceStore();
  await WorkerPersistence.persist(store, {}, 'graph', EMPTY_VEC_SNAPSHOT, '{}', { 'nowMs': 1_000 });

  const rawMetadata = await store.load(WorkerPersistence.KEYS.META);
  assert.notEqual(rawMetadata, null);
  assert.deepEqual(JSON.parse(rawMetadata ?? '{}'), {
    'expiresAt': 1_000 + DAY_MS,
    'savedAt': 1_000
  });
});

test('persist writes the optional state version into snapshot metadata when provided', async () => {
  const store = new InMemoryPersistenceStore();
  await WorkerPersistence.persist(store, {}, 'graph', EMPTY_VEC_SNAPSHOT, '{}', {
    'nowMs': 1_000,
    'stateVersion': 42
  });

  const rawMetadata = await store.load(WorkerPersistence.KEYS.META);
  assert.notEqual(rawMetadata, null);
  assert.deepEqual(JSON.parse(rawMetadata ?? '{}'), {
    'expiresAt': 1_000 + DAY_MS,
    'savedAt': 1_000,
    'stateVersion': 42
  });
});

test('persistSnapshot stores a pre-serialized vec snapshot without re-shaping it', async () => {
  const store = new InMemoryPersistenceStore();
  const vecJson = '{"collections":{"demo":{"items":[{"id":"1"}]}}}';

  await WorkerPersistence.persistSnapshot(store, {
    'graphNQuads': 'graph',
    'keywordJson': '{}',
    'metricsJson': '{}',
    'vecJson': vecJson
  }, { 'nowMs': 1_000 });

  assert.equal(await store.load(WorkerPersistence.KEYS.VEC), vecJson);
});

test('hydrate returns unexpired worker snapshots before the 24 hour boundary', async () => {
  const store = new InMemoryPersistenceStore();
  await WorkerPersistence.persist(store, {}, 'graph', EMPTY_VEC_SNAPSHOT, '{}', { 'nowMs': 1_000 });

  const hydrated = await WorkerPersistence.hydrate(store, { 'nowMs': 1_000 + DAY_MS - 1 });

  assert.notEqual(hydrated, null);
  assert.equal(hydrated?.graphNQuads, 'graph');
});

test('hydrate clears and ignores worker snapshots at the 24 hour boundary', async () => {
  const store = new InMemoryPersistenceStore();
  await WorkerPersistence.persist(store, {}, 'graph', EMPTY_VEC_SNAPSHOT, '{}', { 'nowMs': 1_000 });

  const hydrated = await WorkerPersistence.hydrate(store, { 'nowMs': 1_000 + DAY_MS });

  assert.equal(hydrated, null);
  assert.equal(await store.load(WorkerPersistence.KEYS.FOLD), null);
  assert.equal(await store.load(WorkerPersistence.KEYS.GRAPH), null);
  assert.equal(await store.load(WorkerPersistence.KEYS.VEC), null);
  assert.equal(await store.load(WorkerPersistence.KEYS.KEYWORD), null);
  assert.equal(await store.load(WorkerPersistence.KEYS.META), null);
});

test('hydrate clears worker snapshots with malformed metadata', async () => {
  const store = new InMemoryPersistenceStore();
  await WorkerPersistence.persist(store, {}, 'graph', EMPTY_VEC_SNAPSHOT, '{}', { 'nowMs': 1_000 });
  await store.save(WorkerPersistence.KEYS.META, '{"expiresAt":"bad","savedAt":1000}');

  const hydrated = await WorkerPersistence.hydrate(store, { 'nowMs': 1_001 });

  assert.equal(hydrated, null);
  assert.equal(await store.load(WorkerPersistence.KEYS.GRAPH), null);
});

test('hydrate clears worker snapshots without metadata', async () => {
  const store = new InMemoryPersistenceStore();
  await WorkerPersistence.persist(store, {}, 'graph', EMPTY_VEC_SNAPSHOT, '{}', { 'nowMs': 1_000 });
  await store.delete(WorkerPersistence.KEYS.META);

  const hydrated = await WorkerPersistence.hydrate(store, { 'nowMs': 1_001 });

  assert.equal(hydrated, null);
  assert.equal(await store.load(WorkerPersistence.KEYS.FOLD), null);
  assert.equal(await store.load(WorkerPersistence.KEYS.GRAPH), null);
  assert.equal(await store.load(WorkerPersistence.KEYS.VEC), null);
  assert.equal(await store.load(WorkerPersistence.KEYS.KEYWORD), null);
});
