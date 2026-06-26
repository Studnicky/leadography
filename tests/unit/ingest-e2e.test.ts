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

import { Generators } from '../../src/generators/index.js';
import type { SourcePayload } from '../../src/dags/state/SourcePayload.js';
import { runIngest } from '../../src/orchestration/runIngest.js';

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

  const { graphStore, metrics, rejects } = await runIngest({ 'sources': sources });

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
