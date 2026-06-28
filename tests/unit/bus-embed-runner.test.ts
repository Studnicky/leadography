/**
 * bus-embed-runner.test.ts — behavioral regression tests for the bus-driven,
 * off-critical-path embedding wiring (P5).
 *
 * Two contracts under test:
 *
 *   1. The `entity:settled` completion barrier — proves that awaiting the
 *      subscriber's own completion promise (the pattern BusEmbedRunner uses)
 *      waits for the async handler to FULLY complete, not merely be dequeued.
 *      Run repeatedly to rule out flakiness from microtask ordering.
 *
 *   2. BusEmbedRunner.run end-to-end — proves that an `entity:settled` batch
 *      populates the vector store and yields embed-complete semantics by the
 *      time run() resolves. This is the dependency Myrm semantic-search rests
 *      on: vecStore must be populated before the runner returns.
 *
 * Run: npx tsx --test tests/unit/bus-embed-runner.test.ts
 */

import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import type { EmbedderInterface } from '@studnicky/dagonizer/adapter';

import { EventBus } from '@studnicky/event-bus';

import type { DagServices } from '../../src/dags/services/DagServices.js';
import type { PipelineBusTopicMapType } from '../../src/dags/services/PipelineBusTopicMap.js';

import { BusEmbedRunner } from '../../src/orchestration/BusEmbedRunner.js';
import { IriMint } from '../../src/graph/IriMint.js';
import { InMemoryVecStore } from '../../src/semantic/InMemoryVecStore.js';

// ── Helpers ───────────────────────────────────────────────────────────────────

const STUB_VECTOR = [0.1, 0.2, 0.3, 0.4] as const;

function makeStubEmbedder(counter?: { 'count': number }): EmbedderInterface {
  return {
    'connect': async () => { return; },
    'dimensions': 4,
    'disconnect': async () => { return; },
    'displayName': 'Stub',
    'embed': async () => { return STUB_VECTOR; },
    'embedBatch': async (texts) => {
      if (counter !== undefined) { counter.count += texts.length; }
      return texts.map(() => { return STUB_VECTOR; });
    },
    'id': 'stub',
    'listModels': async () => { return []; },
    'probe': async () => { return true; }
  };
}

function makeServices(options: {
  'embedCounter'?: { 'count': number };
  'vecStore'?: InMemoryVecStore;
} = {}): DagServices.Interface {
  const vecStore = options.vecStore ?? new InMemoryVecStore();
  const embedder = makeStubEmbedder(options.embedCounter);
  return {
    'adapters': {
      'all': () => { return []; },
      'byId': (_args) => { return undefined; },
      'classify': (_args) => { return { 'matchedIds': [], 'model': 'unknown', 'passCount': 0 }; }
    },
    'coinsort': {
      'classify': (_row) => {
        return { 'passCount': 0, 'results': [] } as unknown as ReturnType<DagServices.CoinsortInterface['classify']>;
      }
    },
    'config': {
      'corefAmbiguousMin': 0.80,
      'corefAutoThreshold': 0.97,
      'llmConfidenceThreshold': 0.7,
      'vectorCollection': 'test-records'
    },
    'embedder': embedder,
    'geo': {
      'centroid': (_code) => { return null; },
      'countryFromLocale': (_locale) => { return null; },
      'timezoneFromCoords': (_lat, _lng) => { return null; }
    },
    'graphStore': {} as unknown as DagServices.Interface['graphStore'],
    'iriMint': {
      'forActivity': (args) => { return IriMint.forActivity(args); },
      'forRecord': (args) => { return IriMint.forRecord(args); }
    },
    'llm': {
      'decodeNumbered': (_candidates, _raw) => { return { 'error': 'stub', 'ok': false }; },
      'decodeToolCall': (_schema, _raw) => { return { 'error': 'stub', 'ok': false }; },
      'routeDeterministic': (_value, _confidence, _threshold) => { return { 'provenance': 'inferred', 'tag': 'fallback' }; }
    },
    'scoring': {
      'evaluate': (_opts) => {
        return { 'band': 'low', 'composite': 0, 'dimensions': {} } as unknown as ReturnType<DagServices.ScoringServiceInterface['evaluate']>;
      }
    },
    'time': {
      'deriveLocal': (_args) => { return { 'localHour': 0, 'weekday': 0 }; },
      'parseNumber': (_args) => { return null; }
    },
    'vecStore': vecStore
  };
}

// Distinct `occurredAt` per record: lead_fact mints its IRI from the required
// keys (recordType + occurredAt), so distinct timestamps yield distinct IRIs
// (and therefore distinct vecStore rows).
const LEAD_RECORDS: Record<string, unknown>[] = [
  { 'country': 'US', 'device': 'mobile', 'occurredAt': 1_700_000_001_000, 'platform': 'meta', 'recordType': 'lead_fact', 'spend': 42 },
  { 'country': 'GB', 'device': 'desktop', 'occurredAt': 1_700_000_002_000, 'platform': 'google', 'recordType': 'lead_fact', 'spend': 17 },
  { 'country': 'DE', 'device': 'mobile', 'occurredAt': 1_700_000_003_000, 'platform': 'tiktok', 'recordType': 'lead_fact', 'spend': 9 }
];

// ── Tests ─────────────────────────────────────────────────────────────────────

describe('entity:settled completion barrier', () => {

  it('awaiting the subscriber completion promise waits for the FULL async handler (50 iterations, non-flaky)', async () => {
    for (let iter = 0; iter < 50; iter++) {
      const bus = EventBus.create<PipelineBusTopicMapType>();
      const store: string[] = [];

      const completed = new Promise<void>((resolve) => {
        bus.subscribe('entity:settled', async (payload) => {
          // Simulate an async embed step: yield across multiple microtasks +
          // a macrotask, then write. If the barrier only waited for dequeue
          // (not completion), `store` would still be empty after `await completed`.
          await Promise.resolve();
          await new Promise<void>((r) => { setTimeout(r, 0); });
          if (payload.type === 'batch') {
            for (const rec of payload.records) {
              store.push(String(rec['recordType']));
            }
          }
          resolve();
        });
      });

      // Pattern under test: void publish + await the handler's completion promise.
      void bus.publish('entity:settled', { 'records': LEAD_RECORDS, 'type': 'batch' });
      await completed;

      assert.equal(store.length, LEAD_RECORDS.length,
        `iteration ${iter}: store must be fully populated once the completion promise resolves`);
      await bus.close();
    }
  });

  it('item-variant payloads are ignored by a batch-only subscriber', async () => {
    const bus = EventBus.create<PipelineBusTopicMapType>();
    let batchSeen = 0;
    const completed = new Promise<void>((resolve) => {
      bus.subscribe('entity:settled', async (payload) => {
        if (payload.type === 'batch') { batchSeen += 1; }
        resolve();
      });
    });
    void bus.publish('entity:settled', { 'iri': 'urn:test:1', 'text': 'hello', 'type': 'item' });
    // Give the item payload a chance to be (not) handled, then send a batch.
    await new Promise<void>((r) => { setTimeout(r, 0); });
    void bus.publish('entity:settled', { 'records': [], 'type': 'batch' });
    await completed;
    assert.equal(batchSeen, 1, 'only the batch payload increments the batch counter');
    await bus.close();
  });

});

describe('BusEmbedRunner.run', () => {

  it('populates the vector store and returns embed-complete result by the time it resolves', async () => {
    const vecStore = new InMemoryVecStore();
    const embedCounter = { 'count': 0 };
    const services = makeServices({ 'embedCounter': embedCounter, 'vecStore': vecStore });
    const progress: { 'processed': number; 'total': number }[] = [];

    const result = await BusEmbedRunner.run({
      'batchSize': 2,
      'onProgress': (s) => { progress.push(s); },
      'records': LEAD_RECORDS,
      'services': services
    });

    // The Myrm dependency: vecStore MUST be populated by the time run() resolves.
    const count = await vecStore.count('test-records');
    assert.equal(count, LEAD_RECORDS.length, 'vecStore must hold one vector per record after run() resolves');

    assert.equal(result.vectorCount, LEAD_RECORDS.length, 'result.vectorCount must equal record count');
    assert.equal(result.keywordDocs.length, LEAD_RECORDS.length, 'one keyword doc per embedded record');
    assert.equal(embedCounter.count, LEAD_RECORDS.length, 'embedder must be called once per record across batches');
    assert.ok(progress.length > 0, 'onProgress must fire at least once during the run');

    const last = progress[progress.length - 1];
    assert.ok(last !== undefined && last.processed === LEAD_RECORDS.length, 'final progress reaches total');
  });

  it('resolves with an empty result and does not throw when records are empty', async () => {
    const services = makeServices();
    const result = await BusEmbedRunner.run({
      'batchSize': 4,
      'onProgress': () => { return; },
      'records': [],
      'services': services
    });
    assert.equal(result.vectorCount, 0, 'no records → zero vectors');
    assert.equal(result.keywordDocs.length, 0, 'no records → no keyword docs');
  });

});
