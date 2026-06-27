/**
 * load-stage-perf.test.ts — Wave 1 load-stage performance and bounded-memory proof.
 *
 * Ingests a generated bundle of ~20 000 rows through `runIngest` with the
 * load-only path (`graph: false`) and asserts:
 *
 *   (a) Completes in well under 10 seconds (target: 1–3 s; old graph/SPARQL
 *       path could not complete 5 000 rows in-browser in reasonable time).
 *   (b) The fold `GeoSegmentMetrics` is populated with at least one bucket.
 *   (c) `sampleRecords.length <= recordClamp` — memory is bounded.
 *   (d) The graph store received no writes on the load path (empty store).
 *
 * Run: npx tsx --test tests/unit/load-stage-perf.test.ts
 */

import assert from 'node:assert/strict';
import { test } from 'node:test';

import type { SourcePayload } from '../../src/dags/state/SourcePayload.js';

import { runIngest } from '../../src/orchestration/runIngest.js';
import { StageConfig } from '../../src/orchestration/StageConfig.js';

// ── Helpers ────────────────────────────────────────────────────────────────────

/**
 * Generate a RedTrack-format CSV blob with `count` click-fact rows.
 * Uses a small set of repeating campaign IDs and countries so the fold
 * produces a bounded set of geo-segment buckets.
 */
function generateClickCsv(count: number): Blob {
  const COUNTRIES = ['US', 'CA', 'GB', 'AU', 'DE'];
  const CAMPAIGNS = ['CAMP001', 'CAMP002', 'CAMP003', 'CAMP004', 'CAMP005'];
  const lines: string[] = ['campaign_id,clickid,type,datetime,country'];
  for (let i = 0; i < count; i++) {
    const country = COUNTRIES[i % COUNTRIES.length] ?? 'US';
    const campaign = CAMPAIGNS[i % CAMPAIGNS.length] ?? 'CAMP001';
    lines.push(`${campaign},CLICK${i.toString().padStart(7, '0')},click,2024-01-15T10:30:00Z,${country}`);
  }
  return new Blob([lines.join('\n')], { 'type': 'text/csv' });
}

// ── Perf proof ─────────────────────────────────────────────────────────────────

test('load stage — 20 000 rows in < 10 s with bounded memory and no graph writes', async () => {
  const ROW_COUNT = 20_000;

  // Use a low recordClamp override so the bounded-memory assertion is provable
  // with a small ceiling. A real deployment clamps at ~32k–200k.
  const stageConfig = StageConfig.resolve({ 'overrides': { 'recordClamp': 2_000 } });

  const source: SourcePayload.Type = {
    'fileId': 'perf-test-20k',
    'fileName': 'clicks-20k.csv',
    'formatHint': 'csv',
    'mimeType': 'text/csv',
    'sizeBytes': 0,
    'source': generateClickCsv(ROW_COUNT),
    'uploadedAt': Date.now()
  };

  const startMs = Date.now();

  const { graphStore, metrics, rejects, sampleRecords } = await runIngest({
    'graph': false,
    'sources': [source],
    'stageConfig': stageConfig
  });

  const elapsedMs = Date.now() - startMs;

  console.log(`  elapsed: ${elapsedMs.toLocaleString()} ms for ${ROW_COUNT.toLocaleString()} rows`);
  console.log(`  fold buckets: ${Object.keys(metrics).length}`);
  console.log(`  sampleRecords: ${sampleRecords.length} (clamp: ${stageConfig.recordClamp})`);
  console.log(`  rejects: ${rejects.length}`);

  // (a) Timing: well under 10 seconds on any modern machine.
  assert.ok(
    elapsedMs < 10_000,
    `Expected < 10 000 ms but took ${elapsedMs} ms — load path is too slow`
  );

  // (b) Fold is populated.
  const bucketCount = Object.keys(metrics).length;
  assert.ok(
    bucketCount > 0,
    `Expected at least one geo-segment bucket, got 0`
  );

  const totalAccepted = Object.values(metrics).reduce(
    (sum, b) => sum + b.counters.totalCount,
    0
  );
  assert.ok(
    totalAccepted > 0,
    `Expected totalCount > 0 across fold buckets, got 0`
  );

  console.log(`  total accepted into fold: ${totalAccepted.toLocaleString()}`);

  // (c) Sample ring is bounded.
  assert.ok(
    sampleRecords.length <= stageConfig.recordClamp,
    `sampleRecords.length=${sampleRecords.length} exceeds cap ${stageConfig.recordClamp}`
  );

  // (d) Graph store received no writes on the load path.
  let graphTripleCount = 0;
  try {
    const nquads = await graphStore.serializeHotToNQuads();
    graphTripleCount = nquads.trim().length === 0 ? 0 : nquads.split('\n').filter(Boolean).length;
  } catch {
    // serializeHotToNQuads may throw on an empty store — treat as 0 triples.
    graphTripleCount = 0;
  }
  assert.strictEqual(
    graphTripleCount,
    0,
    `Expected 0 graph triples on load-only path, got ${graphTripleCount}`
  );

  console.log(`  graph triples: ${graphTripleCount} (load-only: no writes)`);
});

// ── StageConfig resolution ─────────────────────────────────────────────────────

test('StageConfig.resolve — returns sane values on this machine', () => {
  const config = StageConfig.resolve();

  console.log(`  concurrency: ${config.concurrency}`);
  console.log(`  batchSize:   ${config.batchSize}`);
  console.log(`  recordClamp: ${config.recordClamp.toLocaleString()}`);

  assert.ok(config.concurrency >= 1, `concurrency must be >= 1`);
  assert.ok(config.batchSize >= 250 && config.batchSize <= 2000, `batchSize out of range`);
  assert.ok(
    config.recordClamp >= 10_000 && config.recordClamp <= 200_000,
    `recordClamp out of range`
  );
});
