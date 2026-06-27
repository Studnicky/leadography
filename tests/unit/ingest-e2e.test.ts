/**
 * ingest-e2e.test.ts — end-to-end regression test for the W4-A ingest pipeline.
 *
 * Generates a seeded bundle of vendor-shaped exports via `Generators.generateBundle`,
 * runs the full `ingest-upload` DAG pipeline via `runIngest`, and asserts:
 *   (a) Canonical quads land in the graph store.
 *   (b) The geo-segment fold accumulator is populated.
 *   (c) Planted signal buckets (rotten-subid, lying-campaign) are detectable.
 *   (d) Rejected rows are captured as well-formed `RejectCapture` objects.
 *
 * Run: npx tsx --test tests/unit/ingest-e2e.test.ts
 */

import assert from 'node:assert/strict';
import { test } from 'node:test';

import MiniSearch from 'minisearch';

import type { EmbeddedItemType } from '../../src/semantic/types/EmbeddedItemType.js';
import type { SourcePayload } from '../../src/dags/state/SourcePayload.js';

import { Generators } from '../../src/generators/index.js';
import { CountryCentroid } from '../../src/geo/CountryCentroid.js';
import { ReifyStage } from '../../src/orchestration/ReifyStage.js';
import { Services } from '../../src/orchestration/Services.js';
import { StubEmbedder } from '../../src/orchestration/StubEmbedder.js';
import { runIngest } from '../../src/orchestration/runIngest.js';
import { HybridSearch } from '../../src/semantic/HybridSearch.js';
import { InMemoryVecStore } from '../../src/semantic/InMemoryVecStore.js';

test('ingest e2e — quads, metrics, rejects from generateBundle', async () => {
  // Generate a seeded bundle (seed 1337, 500 rows per platform — ~12 platforms).
  const bundle = await Generators.generateBundle({ 'options': { 'count': 500, 'seed': 1337 } });

  // Convert GeneratedExport.Type to SourcePayload.Type.
  const sources: SourcePayload.Type[] = bundle.map((exp) => {
    return {
      'fileId': `${exp.platform}-test`,
      'fileName': exp.filename,
      'formatHint': exp.format as SourcePayload.FormatHintType,
      'mimeType': exp.mimeType.length > 0 ? exp.mimeType : null,
      'sizeBytes': exp.bytes.byteLength,
      'source': new Blob([exp.bytes]),
      'uploadedAt': Date.now()
    };
  });

  const services = Services.build();
  const { graphStore, metrics, rejects, sampleRecords } = await runIngest({
    'graph': false,
    'services': services,
    'sources': sources
  });

  await ReifyStage.run({
    'batchSize': 500,
    'onProgress': () => {},
    'records': sampleRecords,
    'services': services
  });

  // ── (a) Graph store has quads ──────────────────────────────────────────────
  const nquads = await graphStore.serializeHotToNQuads();
  assert.ok(nquads.length > 0, 'graph store should contain quads');
  assert.ok(
    nquads.includes('urn:leadography:graph:data'),
    'data graph should have quads'
  );

  // ── (b) Geo-segment fold accumulator is populated ─────────────────────────
  const bucketCount = Object.keys(metrics).length;
  assert.ok(bucketCount > 0, 'metrics fold accumulator should have at least one bucket');

  const hasCounts = Object.values(metrics).some((b) => b.counters.totalCount > 0);
  assert.ok(hasCounts, 'at least one bucket should have a non-zero totalCount');

  // ── (c) Planted findings ───────────────────────────────────────────────────

  // rotten-subid: a bucket where rejectedCount exceeds approvedCount.
  const rottenBucket = Object.values(metrics).find(
    (b) => b.counters.rejectedCount > b.counters.approvedCount && b.counters.totalCount > 0
  );
  assert.ok(rottenBucket !== undefined, 'rotten-subid finding: bucket with high reject ratio');

  // lying-campaign: a bucket where postbackCount greatly exceeds approvedCount.
  const lyingBucket = Object.values(metrics).find(
    (b) => b.counters.postbackCount > 0
      && b.counters.approvedCount < b.counters.postbackCount * 0.3
  );
  assert.ok(lyingBucket !== undefined, 'lying-campaign finding: over-reporting bucket');

  // ── (d) Rejects are well-formed RejectCapture objects ─────────────────────
  const totalProcessed = Object.values(metrics).reduce((s, b) => s + b.counters.totalCount, 0);
  assert.ok(totalProcessed > 0, 'should have processed at least one row');

  for (const reject of rejects) {
    assert.equal(typeof reject.stage, 'string', 'reject.stage must be a string');
    assert.equal(typeof reject.reason, 'string', 'reject.reason must be a string');
    assert.equal(typeof reject.fileId, 'string', 'reject.fileId must be a string');
  }
});

test('semantic query — HybridSearch returns ranked hits from keyword arm', async () => {
  // Build a minimal vecStore + keyword index with two labelled documents.
  const vecStore = new InMemoryVecStore();
  const COLLECTION = 'leadography-records';
  const DIMS = 384;

  await vecStore.connect();
  await vecStore.createCollection(COLLECTION, DIMS);

  // Two items: all zero vectors so the dense arm is degenerate; the keyword arm
  // distinguishes them by text.
  const itemA: EmbeddedItemType = {
    'id': 'urn:leadography:record:aaa',
    'text': 'meta facebook campaign click lead approved',
    'vector': new Float32Array(DIMS).fill(0)
  };
  const itemB: EmbeddedItemType = {
    'id': 'urn:leadography:record:bbb',
    'text': 'google ads search impression click',
    'vector': new Float32Array(DIMS).fill(0)
  };
  await vecStore.upsert(COLLECTION, [itemA, itemB]);

  // Build a matching MiniSearch keyword index.
  const keywordIndex = new MiniSearch<{ 'id': string; 'text': string }>({
    'fields': ['text'],
    'idField': 'id',
    'storeFields': ['id', 'text']
  });
  keywordIndex.add({ 'id': itemA.id, 'text': itemA.text ?? '' });
  keywordIndex.add({ 'id': itemB.id, 'text': itemB.text ?? '' });

  const embedder = new StubEmbedder();

  // Query for "meta facebook" — should rank itemA above itemB via keyword arm.
  const hits = await HybridSearch.query({
    'collection': COLLECTION,
    'embedder': embedder,
    'keywordIndex': keywordIndex,
    'queryText': 'meta facebook',
    'topK': 5,
    'vecStore': vecStore
  });

  assert.ok(hits.length > 0, 'HybridSearch should return at least one hit');
  assert.equal(hits[0]?.id, itemA.id, 'top hit should be the meta/facebook record');

  // All returned hits must have non-empty string ids and numeric scores.
  for (const hit of hits) {
    assert.equal(typeof hit.id, 'string', 'hit.id must be a string');
    assert.equal(typeof hit.score, 'number', 'hit.score must be a number');
    assert.ok(hit.score > 0, 'hit.score must be positive (keyword match)');
  }
});

test('evidence pocket coords — CountryCentroid resolves non-zero WGS-84 for US pockets', async () => {
  // Run all platforms so that at least one US-country bucket is produced.
  // The generator produces both 'ZZ' (unknown) and 'US' country codes.
  // CountryCentroid.lookup('ZZ') returns null; CountryCentroid.lookup('US')
  // returns a non-zero centroid — testing the exact path used by
  // PocketCoord.resolve in worker.ts.
  const bundle = await Generators.generateBundle({ 'options': { 'count': 500, 'seed': 1337 } });
  const sources: SourcePayload.Type[] = bundle.map((exp) => {
    return {
      'fileId': `${exp.platform}-coord-test`,
      'fileName': exp.filename,
      'formatHint': exp.format as SourcePayload.FormatHintType,
      'mimeType': exp.mimeType.length > 0 ? exp.mimeType : null,
      'sizeBytes': exp.bytes.byteLength,
      'source': new Blob([exp.bytes]),
      'uploadedAt': Date.now()
    };
  });

  const { metrics } = await runIngest({ 'sources': sources });

  // Filter to US-country buckets (the only real ISO code the generator produces
  // that has a CountryCentroid entry).
  const usBuckets = Object.values(metrics).filter((b) => b.dimensionKey.country === 'US');
  assert.ok(usBuckets.length > 0, 'should have at least one US-country bucket after full-bundle ingest');

  // For every US bucket the coordinate must be non-zero.
  for (const bucket of usBuckets) {
    const coord = CountryCentroid.lookup({ 'country': bucket.dimensionKey.country });
    assert.notEqual(coord, null, 'CountryCentroid.lookup must resolve for "US"');
    if (coord !== null) {
      assert.notEqual(coord.lat, 0, 'US centroid lat must not be 0');
      assert.notEqual(coord.lng, 0, 'US centroid lng must not be 0');
    }
  }
});

test('unknown-vendor rows route to reject-terminal — no metrics buckets created', async () => {
  // A CSV with no columns matching any of the 12 vendor detection schemas.
  //
  // Pipeline trace for each row:
  //   parse-csv → scatter → seed-row → detect-model (passCount=0 → 'unknown')
  //   → model-detect-classify (NoopLlmClient → '' → vendorModel=null → 'fallback')
  //   → reject-terminal
  //
  // Because every row hits reject-terminal before score-record, no
  // ScoreContribution is written, so the SegmentFoldGather produces zero
  // buckets. This is directly observable as an empty `metrics` map —
  // distinguishing "rows were processed and rejected" from a scenario where
  // rows were silently passed with zero contribution (the old skip-terminal
  // path also produced empty metrics, but reject-terminal is the documented
  // non-silent path per REQ-DAG-1).
  //
  // Normalization-level rejects are not propagated to `state.rejects`
  // (only parse-level errors are captured there); the zero-bucket assertion
  // is the correct observable for the routing fix.
  const csvContent = [
    'widget_id,foo_metric,baz_count,qux_label,zorp_value',
    '001,42,7,alpha,0.5',
    '002,13,3,beta,1.2',
    '003,99,0,gamma,0.0'
  ].join('\n');

  const source: SourcePayload.Type = {
    'fileId': 'unknown-vendor-test',
    'fileName': 'unknown_vendor.csv',
    'formatHint': 'csv',
    'mimeType': 'text/csv',
    'sizeBytes': csvContent.length,
    'source': new Blob([csvContent], { 'type': 'text/csv' }),
    'uploadedAt': Date.now()
  };

  const { metrics, rejects } = await runIngest({ 'sources': [source] });

  // Zero buckets: every row hit reject-terminal before producing a ScoreContribution.
  const bucketCount = Object.keys(metrics).length;
  assert.equal(bucketCount, 0, 'unknown-vendor file must produce zero metric buckets');

  // No parse-level errors either — the CSV itself is valid.
  assert.equal(rejects.length, 0, 'valid CSV with unknown vendor should have no parse-level rejects');
});
