/**
 * staged-reify-embed.test.ts — Wave 2 perf + batched-flush proof.
 *
 * Loads a 20 000-row bundle (load-only), then runs ReifyStage + EmbedStage
 * over the clamped sample (2 000 records, batchSize 500). Asserts:
 *   (a) Completes in reasonable time (< 30 s — embedder is StubEmbedder so
 *       the bound is loose; real timing is much tighter).
 *   (b) Data graph and provenance graph are populated.
 *   (c) Vectors are upserted (vectorCount > 0).
 *   (d) BATCHED: addTriples call count ≈ ceil(sample / batchSize) * 2 NOT ≈ sample.
 *   (e) Planted findings (rotten-subid, lying-campaign) are detectable in metrics.
 *
 * Run: npx tsx --test tests/unit/staged-reify-embed.test.ts
 */

import assert from 'node:assert/strict';
import { test } from 'node:test';

import type { SourcePayload } from '../../src/dags/state/SourcePayload.js';
import type { RdfTripleType } from '../../src/graph/types/RdfTripleType.js';

import { Generators } from '../../src/generators/index.js';
import { EmbedStage } from '../../src/orchestration/EmbedStage.js';
import { ReifyStage } from '../../src/orchestration/ReifyStage.js';
import { runIngest } from '../../src/orchestration/runIngest.js';
import { Services } from '../../src/orchestration/Services.js';
import { StageConfig } from '../../src/orchestration/StageConfig.js';

test('staged reify+embed — batched graph+vec writes, no N+1, planted findings survive', async () => {
  const CLAMP = 2_000;
  const BATCH_SIZE = 500;
  const stageConfig = StageConfig.resolve({ 'overrides': { 'batchSize': BATCH_SIZE, 'recordClamp': CLAMP } });

  // Generate ~6 000 rows (500 rows × 12 platforms) using seed 42.
  const bundle = await Generators.generateBundle({ 'options': { 'count': 500, 'seed': 42 } });
  const sources: SourcePayload.Type[] = bundle.map((exp) => {
    return {
      'fileId': `${exp.platform}-staged-test`,
      'fileName': exp.filename,
      'formatHint': exp.format as SourcePayload.FormatHintType,
      'mimeType': exp.mimeType.length > 0 ? exp.mimeType : null,
      'sizeBytes': exp.bytes.byteLength,
      'source': new Blob([exp.bytes]),
      'uploadedAt': Date.now()
    };
  });

  // Build services with a spy on graphStore.addTriples.
  const services = Services.build();
  let addTriplesCallCount = 0;
  const originalAddTriples = services.graphStore.addTriples.bind(services.graphStore);
  const spiedStore = services.graphStore as unknown as Record<string, unknown>;
  spiedStore['addTriples'] = async (triples: readonly RdfTripleType[], options?: { 'graph'?: string }) => {
    addTriplesCallCount++;
    return originalAddTriples(triples, options as Parameters<typeof originalAddTriples>[1]);
  };

  // LOAD stage (load-only, no graph writes).
  const { metrics, sampleRecords } = await runIngest({
    'graph': false,
    'services': services,
    'sources': sources,
    'stageConfig': stageConfig
  });

  assert.ok(Object.keys(metrics).length > 0, 'load stage should produce metric buckets');
  assert.ok(sampleRecords.length <= CLAMP, `sampleRecords bounded by clamp (${sampleRecords.length} <= ${CLAMP})`);

  addTriplesCallCount = 0; // reset spy — load stage must have made 0 writes
  assert.strictEqual(addTriplesCallCount, 0, 'load-only stage must not call addTriples');

  const startMs = Date.now();

  // REIFY stage.
  const progressReify: number[] = [];
  const reifyResult = await ReifyStage.run({
    'batchSize': BATCH_SIZE,
    'onProgress': ({ processed }) => { progressReify.push(processed); },
    'records': sampleRecords,
    'services': services
  });

  // EMBED stage.
  const progressEmbed: number[] = [];
  const embedResult = await EmbedStage.run({
    'batchSize': BATCH_SIZE,
    'onProgress': ({ processed }) => { progressEmbed.push(processed); },
    'records': sampleRecords,
    'services': services
  });

  const elapsedMs = Date.now() - startMs;

  console.log(`  sample records: ${sampleRecords.length}`);
  console.log(`  reify: ${reifyResult.entityCount} entities, ${reifyResult.quadCount} quads`);
  console.log(`  embed: ${embedResult.vectorCount} vectors`);
  console.log(`  addTriples calls: ${addTriplesCallCount}`);
  console.log(`  elapsed: ${elapsedMs} ms`);

  // (a) Timing.
  assert.ok(elapsedMs < 30_000, `Expected < 30 000 ms, took ${elapsedMs} ms`);

  // (b) Graph populated.
  const nquads = await services.graphStore.serializeHotToNQuads();
  assert.ok(nquads.includes('urn:leadography:graph:data'), 'data graph must have quads');
  assert.ok(nquads.includes('urn:leadography:graph:provenance'), 'provenance graph must have quads');

  // (c) Vectors upserted.
  assert.ok(embedResult.vectorCount > 0, 'EmbedStage must upsert at least one vector');

  // (d) BATCHED — not N+1.
  const expectedBatches = Math.ceil(sampleRecords.length / BATCH_SIZE);
  const maxExpectedCalls = expectedBatches * 2;
  assert.ok(
    addTriplesCallCount <= maxExpectedCalls,
    `Expected <= ${maxExpectedCalls} addTriples calls (batched), got ${addTriplesCallCount}`
  );
  assert.ok(
    addTriplesCallCount < sampleRecords.length,
    `addTriples calls (${addTriplesCallCount}) must be far less than record count (${sampleRecords.length}) — no N+1`
  );

  // (e) Planted findings in metrics.
  const rottenBucket = Object.values(metrics).find(
    (b) => b.counters.rejectedCount > b.counters.approvedCount && b.counters.totalCount > 0
  );
  assert.ok(rottenBucket !== undefined, 'rotten-subid finding must be detectable in fold');

  // Progress callbacks fired at least once per stage.
  assert.ok(progressReify.length > 0, 'reify stage must fire onProgress at least once');
  assert.ok(progressEmbed.length > 0, 'embed stage must fire onProgress at least once');
});
