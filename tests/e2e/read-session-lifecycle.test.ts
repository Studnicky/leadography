/**
 * read-session-lifecycle.test.ts — CUR-MEM-1 unit coverage for
 * GraphReadSession and VectorReadSession: immutable version marker,
 * read-only accessors, and release behavior.
 *
 * Run: npx tsx --test tests/e2e/read-session-lifecycle.test.ts
 */

import assert from 'node:assert/strict';
import { test } from 'node:test';

import { DataFactory } from 'n3';

import { GraphReadSession } from '../../src/graph/GraphReadSession.js';
import { TieredGraphStore } from '../../src/graph/TieredGraphStore.js';
import { InMemoryVecStore } from '../../src/semantic/InMemoryVecStore.js';
import { VectorReadSession } from '../../src/semantic/VectorReadSession.js';

test('GraphReadSession: pins an immutable version marker and exposes it unchanged', () => {
  const store = TieredGraphStore.oneTier();
  const session = GraphReadSession.pin(store, { 'generation': 1, 'version': 3 });
  assert.deepEqual(session.version, { 'generation': 1, 'version': 3 });
});

test('GraphReadSession: quads() reflects the store contents at pin time', () => {
  const graph = DataFactory.namedNode('urn:test:read-session:graph');
  const subject = DataFactory.namedNode('urn:test:read-session:subject');
  const predicate = DataFactory.namedNode('urn:test:read-session:predicate');
  const object = DataFactory.literal('read-session-value');
  const quad = DataFactory.quad(subject, predicate, object, graph);

  const store = TieredGraphStore.oneTier();
  store.addQuads([quad]);
  const session = GraphReadSession.pin(store, { 'generation': 1, 'version': 1 });

  const quads = session.quads();
  assert.equal(quads.length, 1);
  assert.ok(quads[0]?.subject.equals(subject));
});

test('GraphReadSession: quads() is a detached snapshot — later store mutations do not appear', () => {
  const graph = DataFactory.namedNode('urn:test:read-session:detached-graph');
  const subject = DataFactory.namedNode('urn:test:read-session:detached-subject');
  const predicate = DataFactory.namedNode('urn:test:read-session:detached-predicate');

  const store = TieredGraphStore.oneTier();
  const session = GraphReadSession.pin(store, { 'generation': 1, 'version': 1 });
  assert.equal(session.quads().length, 0);

  store.addQuads([DataFactory.quad(subject, predicate, DataFactory.literal('added-after-pin'), graph)]);
  assert.equal(session.quads().length, 0, 'session snapshot must not observe post-pin mutations');
  assert.equal(store.rawStore.getQuads(null, null, null, graph).length, 1, 'the live store itself DID mutate');
});

test('GraphReadSession: isCurrentFor matches only the exact pinned marker', () => {
  const store = TieredGraphStore.oneTier();
  const session = GraphReadSession.pin(store, { 'generation': 2, 'version': 5 });
  assert.equal(session.isCurrentFor({ 'generation': 2, 'version': 5 }), true);
  assert.equal(session.isCurrentFor({ 'generation': 2, 'version': 6 }), false);
  assert.equal(session.isCurrentFor({ 'generation': 3, 'version': 5 }), false);
});

test('GraphReadSession: release() is idempotent and every accessor throws afterward', () => {
  const store = TieredGraphStore.oneTier();
  const session = GraphReadSession.pin(store, { 'generation': 1, 'version': 1 });
  assert.equal(session.released, false);

  session.release();
  assert.equal(session.released, true);
  assert.throws(() => { session.quads(); }, /release/);

  session.release();
  assert.equal(session.released, true, 'release() must be safe to call twice');
});

test('VectorReadSession: pins an immutable version marker and exposes it unchanged', async () => {
  const store = new InMemoryVecStore();
  await store.connect();
  const session = await VectorReadSession.pin(store, { 'generation': 4, 'version': 9 });
  assert.deepEqual(session.version, { 'generation': 4, 'version': 9 });
});

test('VectorReadSession: snapshot() reflects the store contents at pin time', async () => {
  const store = new InMemoryVecStore();
  await store.connect();
  await store.createCollection('read-session-collection', 3);
  await store.upsert('read-session-collection', [
    { 'id': 'item-1', 'vector': new Float32Array([1, 0, 0]) }
  ]);

  const session = await VectorReadSession.pin(store, { 'generation': 1, 'version': 1 });
  const snapshot = session.snapshot();
  assert.equal(snapshot.collections['read-session-collection']?.items.length, 1);
  assert.equal(snapshot.collections['read-session-collection']?.items[0]?.id, 'item-1');
});

test('VectorReadSession: snapshot() is detached — later store mutations do not appear', async () => {
  const store = new InMemoryVecStore();
  await store.connect();
  await store.createCollection('detached-collection', 3);
  await store.upsert('detached-collection', [
    { 'id': 'item-a', 'vector': new Float32Array([1, 0, 0]) }
  ]);

  const session = await VectorReadSession.pin(store, { 'generation': 1, 'version': 1 });

  await store.upsert('detached-collection', [
    { 'id': 'item-b', 'vector': new Float32Array([0, 1, 0]) }
  ]);

  assert.equal(session.snapshot().collections['detached-collection']?.items.length, 1);
  assert.equal(await store.count('detached-collection'), 2, 'the live store itself DID mutate');
});

test('VectorReadSession: isCurrentFor matches only the exact pinned marker', async () => {
  const store = new InMemoryVecStore();
  await store.connect();
  const session = await VectorReadSession.pin(store, { 'generation': 2, 'version': 5 });
  assert.equal(session.isCurrentFor({ 'generation': 2, 'version': 5 }), true);
  assert.equal(session.isCurrentFor({ 'generation': 2, 'version': 6 }), false);
  assert.equal(session.isCurrentFor({ 'generation': 3, 'version': 5 }), false);
});

test('VectorReadSession: release() is idempotent and every accessor throws afterward', async () => {
  const store = new InMemoryVecStore();
  await store.connect();
  const session = await VectorReadSession.pin(store, { 'generation': 1, 'version': 1 });
  assert.equal(session.released, false);

  session.release();
  assert.equal(session.released, true);
  assert.throws(() => { session.snapshot(); }, /release/);

  session.release();
  assert.equal(session.released, true, 'release() must be safe to call twice');
});
