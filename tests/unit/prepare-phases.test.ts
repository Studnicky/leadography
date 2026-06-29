/**
 * prepare-phases.test.ts — ServiceContainer lifecycle without data ingestion.
 *
 * Asserts:
 *   (a) prepareLoad() constructs load services and does NOT construct or
 *       connect a graph store or embedder (guard objects remain in place).
 *   (b) prepareReify() connects the graph store (N3 + Comunica).
 *   (c) prepareEmbed() connects the embedder + vector store.
 *   (d) disposeReify() disconnects the graph store; reifyPrepared becomes false.
 *   (e) disposeEmbed() disconnects the embedder; embedder.probe() returns false.
 *   (f) disposeAll() resets all three prepare flags.
 *   (g) prepareLoad() is fast (< 2 000 ms) — no heavy I/O or WASM loading.
 *   (h) services() throws before prepareLoad(); returns the full bag after
 *       all three phases are ready (in headless/StubEmbedder mode).
 *
 * No data is ingested in any of these assertions.
 *
 * Run: npx tsx --test tests/unit/prepare-phases.test.ts
 */

import assert from 'node:assert/strict';
import { test } from 'node:test';

import { ConfigEntity } from '../../src/schemas/config/ConfigEntity.js';
import { ServiceContainer } from '../../src/orchestration/ServiceContainer.js';

// ── (h) services() throws before prepareLoad ──────────────────────────────────

test('services() throws before prepareLoad()', () => {
  const container = new ServiceContainer();
  assert.throws(
    () => { container.services(); },
    (err: unknown) => {
      assert.ok(err instanceof Error);
      assert.ok(err.message.includes('prepareLoad'), `expected 'prepareLoad' in: ${err.message}`);
      return true;
    }
  );
});

// ── (a) prepareLoad constructs load services, NO graph/embedder ──────────────

test('prepareLoad() — constructs load services only, no graph or embedder', async () => {
  const container = new ServiceContainer(); // headless (no forBrowser)
  assert.equal(container.loadPrepared, false);
  assert.equal(container.reifyPrepared, false);
  assert.equal(container.embedPrepared, false);

  await container.prepareLoad();

  assert.equal(container.loadPrepared, true, 'loadPrepared should be true after prepareLoad()');
  assert.equal(container.reifyPrepared, false, 'reifyPrepared must remain false after prepareLoad()');
  assert.equal(container.embedPrepared, false, 'embedPrepared must remain false after prepareLoad()');

  const services = container.services();

  // Load services are present and callable
  assert.ok(services.geo !== null, 'geo service should be present');
  assert.ok(services.time !== null, 'time service should be present');
  assert.ok(services.scoring !== null, 'scoring service should be present');
  assert.ok(services.coinsort !== null, 'coinsort service should be present');
  assert.ok(services.adapters !== null, 'adapters service should be present');
  assert.ok(services.config !== null, 'config should be present');
  assert.ok(services.iriMint !== null, 'iriMint should be present');

  // graphStore is a guard — accessing any method throws
  assert.throws(
    () => { services.graphStore.deleteGraph('test'); },
    (err: unknown) => {
      assert.ok(err instanceof Error);
      assert.ok(
        err.message.includes('prepareReify'),
        `expected 'prepareReify' in guard error: ${err.message}`
      );
      return true;
    },
    'graphStore guard should throw before prepareReify()'
  );

  // embedder is a guard — probe() returns false (guard probe is safe no-throw)
  const probeResult = await services.embedder.probe();
  assert.equal(probeResult, false, 'embedder guard probe() should return false');

  // embedder guard rejects on connect
  await assert.rejects(
    async () => { await services.embedder.connect(); },
    (err: unknown) => {
      assert.ok(err instanceof Error);
      assert.ok(
        err.message.includes('prepareEmbed'),
        `expected 'prepareEmbed' in guard error: ${err.message}`
      );
      return true;
    },
    'embedder guard connect() should reject before prepareEmbed()'
  );

  await container.disposeAll();
});

// ── (g) prepareLoad() timing ──────────────────────────────────────────────────

test('prepareLoad() is fast (< 2 000 ms)', async () => {
  const container = new ServiceContainer();
  const start = Date.now();
  await container.prepareLoad();
  const elapsed = Date.now() - start;
  process.stdout.write(`  prepareLoad elapsed: ${elapsed} ms\n`);
  assert.ok(elapsed < 2_000, `prepareLoad() took ${elapsed} ms — expected < 2 000 ms`);
  await container.disposeAll();
});

// ── (b) prepareReify() connects the graph store ───────────────────────────────

test('prepareReify() — constructs and connects TieredGraphStore', async () => {
  const container = new ServiceContainer();
  await container.prepareLoad();
  assert.equal(container.reifyPrepared, false);

  await container.prepareReify();

  assert.equal(container.reifyPrepared, true, 'reifyPrepared should be true after prepareReify()');
  assert.equal(container.embedPrepared, false, 'embedPrepared must still be false after prepareReify()');

  const services = container.services();

  // graphStore is real now — healthCheck should succeed
  const health = await services.graphStore.healthCheck();
  assert.equal(health.success, true, 'graphStore.healthCheck() should return success=true after prepareReify()');

  await container.disposeAll();
});

// ── (d) disposeReify() disconnects the graph store ───────────────────────────

test('disposeReify() — disconnects graphStore, sets reifyPrepared false', async () => {
  const container = new ServiceContainer();
  await container.prepareLoad();
  await container.prepareReify();
  assert.equal(container.reifyPrepared, true);

  const services = container.services();
  const graphStore = services.graphStore; // capture before dispose nulls it

  await container.disposeReify();

  assert.equal(container.reifyPrepared, false, 'reifyPrepared should be false after disposeReify()');

  // The captured graphStore instance is now disconnected
  const health = await graphStore.healthCheck();
  assert.equal(health.success, false, 'graphStore.healthCheck() should return success=false after disconnect');

  await container.disposeAll();
});

// ── (c) prepareEmbed() connects embedder + vec store ─────────────────────────

test('prepareEmbed() — constructs and connects InMemoryVecStore + StubEmbedder', async () => {
  const container = new ServiceContainer(); // headless → StubEmbedder
  await container.prepareLoad();
  await container.prepareReify();
  await container.prepareEmbed();

  assert.equal(container.embedPrepared, true, 'embedPrepared should be true after prepareEmbed()');

  const services = container.services();

  // embedder is connected — probe() returns true
  const probeResult = await services.embedder.probe();
  assert.equal(probeResult, true, 'embedder.probe() should return true after prepareEmbed()');

  // vecStore is connected — count() returns 0 (no data yet)
  const collectionName = services.config.vectorCollection;
  await services.vecStore.createCollection(collectionName, services.embedder.dimensions);
  const itemCount = await services.vecStore.count(collectionName);
  assert.equal(itemCount, 0, 'vecStore should be empty (no data ingested)');

  await container.disposeAll();
});

// ── (e) disposeEmbed() disconnects embedder ───────────────────────────────────

test('disposeEmbed() — disconnects embedder, sets embedPrepared false', async () => {
  const container = new ServiceContainer();
  await container.prepareLoad();
  await container.prepareEmbed();
  assert.equal(container.embedPrepared, true);

  const services = container.services();
  const embedder = services.embedder; // capture before dispose

  await container.disposeEmbed();

  assert.equal(container.embedPrepared, false, 'embedPrepared should be false after disposeEmbed()');

  // Captured embedder instance is now disconnected
  const probeResult = await embedder.probe();
  assert.equal(probeResult, false, 'embedder.probe() should return false after disposeEmbed()');
});

// ── (f) disposeAll() resets all flags ────────────────────────────────────────

test('disposeAll() — resets all three prepare flags', async () => {
  const container = new ServiceContainer();
  await container.prepareLoad();
  await container.prepareReify();
  await container.prepareEmbed();

  assert.equal(container.loadPrepared, true);
  assert.equal(container.reifyPrepared, true);
  assert.equal(container.embedPrepared, true);

  await container.disposeAll();

  assert.equal(container.loadPrepared, false, 'loadPrepared should be false after disposeAll()');
  assert.equal(container.reifyPrepared, false, 'reifyPrepared should be false after disposeAll()');
  assert.equal(container.embedPrepared, false, 'embedPrepared should be false after disposeAll()');

  // services() throws again after disposeAll()
  assert.throws(
    () => { container.services(); },
    (err: unknown) => {
      assert.ok(err instanceof Error);
      assert.ok(err.message.includes('prepareLoad'), `expected 'prepareLoad' in: ${err.message}`);
      return true;
    }
  );
});

// ── Idempotency: double-prepare is safe ──────────────────────────────────────

test('prepare methods are idempotent — double-call is a no-op', async () => {
  const container = new ServiceContainer();

  await container.prepareLoad();
  await container.prepareLoad(); // second call is a no-op
  assert.equal(container.loadPrepared, true);

  await container.prepareReify();
  await container.prepareReify(); // second call is a no-op
  assert.equal(container.reifyPrepared, true);

  await container.prepareEmbed();
  await container.prepareEmbed(); // second call is a no-op
  assert.equal(container.embedPrepared, true);

  await container.disposeAll();
});

// ── vector-store backend selection ───────────────────────────────────────────

test('prepareEmbed() default: InMemoryVecStore (vectorStore: memory)', async () => {
  const container = new ServiceContainer(); // no config → defaults to memory
  await container.prepareLoad();
  await container.prepareEmbed();

  // vecStoreInstance() returns the InMemoryVecStore instance
  const impl = container.vecStoreInstance();
  assert.ok(impl !== null, 'vecStoreInstance() should return InMemoryVecStore when backend is memory');

  // functional sanity: count() works
  const services = container.services();
  const colName = services.config.vectorCollection;
  await services.vecStore.createCollection(colName, 4);
  const cnt = await services.vecStore.count(colName);
  assert.equal(cnt, 0);

  await container.disposeAll();
});

test('prepareEmbed() sqlite backend: SqliteVecStore selected, vecStoreInstance() is null', async () => {
  const config = { ...ConfigEntity.CONFIG_DEFAULTS, 'performance': { ...ConfigEntity.CONFIG_DEFAULTS.performance, 'vectorStore': 'sqlite' as const } };
  const container = new ServiceContainer({ 'config': config });
  await container.prepareLoad();
  await container.prepareEmbed();

  // vecStoreInstance() is null — sqlite store is not InMemoryVecStore
  const impl = container.vecStoreInstance();
  assert.equal(impl, null, 'vecStoreInstance() should be null when sqlite backend is active');

  // functional sanity: vecStore interface still works
  const services = container.services();
  const colName = services.config.vectorCollection;
  await services.vecStore.createCollection(colName, 4);
  const cnt = await services.vecStore.count(colName);
  assert.equal(cnt, 0);

  await container.disposeAll();
});

// ── full services() bag is complete after all three phases ───────────────────

test('services() returns complete DagServices.Interface after all three phases', async () => {
  const container = new ServiceContainer();
  await container.prepareLoad();
  await container.prepareReify();
  await container.prepareEmbed();

  const services = container.services();

  // All fields present and non-null
  assert.ok(services.adapters !== null, 'adapters');
  assert.ok(services.coinsort !== null, 'coinsort');
  assert.ok(services.config !== null, 'config');
  assert.ok(services.embedder !== null, 'embedder');
  assert.ok(services.geo !== null, 'geo');
  assert.ok(services.graphStore !== null, 'graphStore');
  assert.ok(services.iriMint !== null, 'iriMint');
  assert.ok(services.llm !== null, 'llm');
  assert.ok(services.scoring !== null, 'scoring');
  assert.ok(services.time !== null, 'time');
  assert.ok(services.vecStore !== null, 'vecStore');

  // graphStore is the real store
  const health = await services.graphStore.healthCheck();
  assert.equal(health.success, true, 'graphStore.healthCheck() success');

  // embedder is connected
  const probeResult = await services.embedder.probe();
  assert.equal(probeResult, true, 'embedder probe()');

  await container.disposeAll();
});
