/**
 * parse-upload-pool-e2e.test.ts — parity + fallback regression for the pooled
 * parse-prefix sub-worker split (ParseUploadJob / ParallelUploadParser /
 * IngestDag's `ingest-upload-from-parsed` entrypoint).
 *
 * The worker-thread SUCCESS path (GenericWorkerPool actually spawning a real
 * `?worker&url` Vite worker) cannot be exercised inside this Node `tsx --test`
 * suite: `WorkerUrl.resolve()` dynamically imports `ParseUploadWorker.ts` via
 * a Vite-only `?worker&url` suffix that only resolves under the Vite bundler
 * / a real browser runtime, not plain Node ESM. This mirrors the existing,
 * already-untested-in-Node status of `ParallelPocketRescorer`'s worker-success
 * path (no test file references it either). What IS exercised here, for real,
 * without any mocking of business logic:
 *   - `resolveWorkerCtor()` naturally returns null in this Node process (no
 *     `globalThis.Worker`), so `ParallelUploadParser.parse()` takes its real
 *     inline-fallback branch on every call below.
 *   - The AsyncIterable-source fallback branch (a source that cannot cross a
 *     `postMessage` structured-clone boundary) is exercised directly.
 *
 * Run: npx tsx --test tests/e2e/parse-upload-pool-e2e.test.ts
 */

import assert from 'node:assert/strict';
import { test } from 'node:test';

import type { GeoSegmentMetrics } from '../../src/dags/state/GeoSegmentMetrics.js';
import type { RejectCapture } from '../../src/dags/state/RejectCapture.js';
import type { SourcePayload } from '../../src/dags/state/SourcePayload.js';

import { Generators } from '../../src/generators/index.js';
import { IngestUploadState } from '../../src/nodes/detection/IngestUploadState.js';
import { IngestDag } from '../../src/orchestration/IngestDag.js';
import { ParallelUploadParser } from '../../src/orchestration/ParallelUploadParser.js';
import { ParseUploadJob } from '../../src/orchestration/ParseUploadJob.js';
import { runIngest } from '../../src/orchestration/runIngest.js';
import { Services } from '../../src/orchestration/Services.js';
import { sourcesFromBundle } from './fixtures/sourcesFromBundle.js';

// ── Comparison helpers ─────────────────────────────────────────────────────────

/** Strips the volatile `timestamp` field before deep-comparing reject arrays. */
function stripTimestamps(rejects: readonly RejectCapture.Type[]): Omit<RejectCapture.Type, 'timestamp'>[] {
  return rejects.map(({ 'timestamp': _timestamp, ...rest }) => rest);
}

/** Canonical-order copy so concurrency-driven insertion order never causes a false mismatch. */
function sortByJson<T>(items: readonly T[]): T[] {
  return [...items].sort((a, b) => JSON.stringify(a).localeCompare(JSON.stringify(b)));
}

/** Strips the volatile `updatedAt` fold-time field from every bucket before deep-comparing. */
function stripUpdatedAt(
  metrics: GeoSegmentMetrics.FoldAccumulatorType
): Record<string, Omit<GeoSegmentMetrics.Type, 'updatedAt'>> {
  const result: Record<string, Omit<GeoSegmentMetrics.Type, 'updatedAt'>> = {};
  for (const [key, bucket] of Object.entries(metrics)) {
    const { 'updatedAt': _updatedAt, ...rest } = bucket;
    result[key] = rest;
  }
  return result;
}

function asyncIterableSource(bytes: Uint8Array, fileName: string, mimeType: string, fileId: string): SourcePayload.Type {
  async function* iterate(): AsyncIterable<Uint8Array> {
    yield bytes;
  }
  return {
    'fileId': fileId,
    'fileName': fileName,
    'formatHint': null,
    'mimeType': mimeType.length > 0 ? mimeType : null,
    'sizeBytes': null,
    'source': iterate(),
    'uploadedAt': Date.now()
  };
}

// ── (a) ParseUploadJob parity vs the full in-worker DAG's parse prefix ────────
//
// Runs the real `ingest-upload` DAG (graph: false) directly through the
// engine for a single source and reads state.parsedRows/rejects/detected*
// after the full run completes. The scatter node reads `parsedRows`
// non-destructively (`ScatterDispatch` only calls `accessor.get`, never
// mutates the source field), so those fields still hold exactly what the
// parse-prefix nodes wrote before `scatter-rows` ran. Comparing that against
// `ParseUploadJob.run()` (which stops at the same parse-prefix boundary via
// its own truncated mini-DAG) proves the split lost or duplicated nothing.
//
// Platforms cover all three formats: everflow=csv, tune=json, redtrack=ndjson.

async function buildParitySources(gzip: boolean): Promise<SourcePayload.Type[]> {
  const bundle = await Generators.generateBundle({
    'options': { 'count': 40, 'seed': 4242, ...(gzip ? { 'gzip': true } : {}) },
    'platforms': ['everflow', 'tune', 'redtrack']
  });
  return sourcesFromBundle(bundle, (exp) => `${exp.platform}-parity-${gzip ? 'gz' : 'plain'}`);
}

for (const gzip of [false, true]) {
  test(`ParseUploadJob parity vs full DAG parse-prefix — gzip=${gzip}`, async () => {
    const sources = await buildParitySources(gzip);
    const services = Services.build();
    const { engine } = IngestDag.build(services, { 'graph': false });

    for (const source of sources) {
      const fullState = new IngestUploadState();
      fullState.payload = source;
      const fullResult = await engine.execute('ingest-upload', fullState);

      const parsed = await ParseUploadJob.run(source);

      assert.equal(
        parsed.detectedContentType,
        fullResult.state.detectedContentType,
        `[${source.fileId}] detectedContentType must match`
      );
      assert.equal(
        parsed.detectedCompression,
        fullResult.state.detectedCompression,
        `[${source.fileId}] detectedCompression must match`
      );
      assert.deepStrictEqual(
        parsed.parsedRows,
        fullResult.state.parsedRows,
        `[${source.fileId}] parsedRows must be byte-identical`
      );
      assert.deepStrictEqual(
        stripTimestamps(parsed.rejects),
        stripTimestamps(fullResult.state.rejects),
        `[${source.fileId}] rejects must match modulo timestamp`
      );
    }
  });
}

// ── (b) ingest-upload-from-parsed entrypoint parity ───────────────────────────
//
// Given pre-populated parsedRows (from ParseUploadJob), the pre-parsed
// entrypoint must fold to the exact same geoSegments/sampleRecords/
// campaignAccumulators/dateWindow as the full ingest-upload DAG given the
// same raw source — proving the DAG split didn't lose or duplicate any
// stateful-phase behavior.

test('ingest-upload-from-parsed produces the same aggregated output as the full ingest-upload DAG', async () => {
  const bundle = await Generators.generateBundle({
    'options': { 'count': 60, 'seed': 909 },
    'platforms': ['everflow', 'redtrack', 'meta']
  });
  const sources = sourcesFromBundle(bundle, (exp) => `${exp.platform}-dagparity`);

  const services = Services.build();
  const { engine } = IngestDag.build(services, { 'graph': false });

  for (const source of sources) {
    const fullState = new IngestUploadState();
    fullState.payload = source;
    const fullResult = await engine.execute('ingest-upload', fullState);

    const parsed = await ParseUploadJob.run(source);
    const preState = new IngestUploadState();
    preState.payload = source;
    preState.detectedCompression = parsed.detectedCompression;
    preState.detectedContentType = parsed.detectedContentType;
    preState.parsedRows = parsed.parsedRows;
    preState.rejects = parsed.rejects;
    const preResult = await engine.execute('ingest-upload-from-parsed', preState);

    assert.deepStrictEqual(
      stripUpdatedAt(fullResult.state.geoSegments),
      stripUpdatedAt(preResult.state.geoSegments),
      `[${source.fileId}] geoSegments fold must match modulo updatedAt`
    );
    assert.deepStrictEqual(
      sortByJson(fullResult.state.sampleRecords),
      sortByJson(preResult.state.sampleRecords),
      `[${source.fileId}] sampleRecords set must match`
    );
    assert.deepStrictEqual(
      fullResult.state.campaignAccumulators,
      preResult.state.campaignAccumulators,
      `[${source.fileId}] campaignAccumulators must match`
    );
    assert.deepStrictEqual(
      fullResult.state.dateWindow,
      preResult.state.dateWindow,
      `[${source.fileId}] dateWindow must match`
    );
  }
});

// ── (c) ParallelUploadParser fallback correctness ─────────────────────────────

test('ParallelUploadParser falls back to inline ParseUploadJob.run when no Worker global is available (Node test env)', async () => {
  assert.equal(
    typeof (globalThis as { 'Worker'?: unknown }).Worker,
    'undefined',
    'this suite runs under plain Node — resolveWorkerCtor() must see no Worker global'
  );

  const bundle = await Generators.generateBundle({
    'options': { 'count': 25, 'seed': 606 },
    'platforms': ['everflow']
  });
  const [source] = sourcesFromBundle(bundle, (exp) => `${exp.platform}-fallback`);
  assert.ok(source !== undefined);

  const viaParser = await ParallelUploadParser.parse(source);
  const viaJob = await ParseUploadJob.run(source);

  assert.deepStrictEqual(viaParser.parsedRows, viaJob.parsedRows);
  assert.deepStrictEqual(stripTimestamps(viaParser.rejects), stripTimestamps(viaJob.rejects));
  assert.equal(viaParser.detectedContentType, viaJob.detectedContentType);
  assert.equal(viaParser.detectedCompression, viaJob.detectedCompression);
});

test('ParallelUploadParser falls back to inline for AsyncIterable sources (not structured-clone-safe across postMessage)', async () => {
  const bundle = await Generators.generateBundle({
    'options': { 'count': 20, 'seed': 707 },
    'platforms': ['tune']
  });
  const [exp] = bundle;
  assert.ok(exp !== undefined);

  const viaParser = await ParallelUploadParser.parse(
    asyncIterableSource(exp.bytes, exp.filename, exp.mimeType, `${exp.platform}-asynciter-a`)
  );
  const viaJob = await ParseUploadJob.run(
    asyncIterableSource(exp.bytes, exp.filename, exp.mimeType, `${exp.platform}-asynciter-b`)
  );

  assert.deepStrictEqual(viaParser.parsedRows, viaJob.parsedRows);
  assert.equal(viaParser.detectedContentType, viaJob.detectedContentType);
  assert.equal(viaParser.detectedCompression, viaJob.detectedCompression);
});

// ── (d) runIngest({ parseInWorker: true }) end-to-end parity ──────────────────
//
// Exercises the public opt-in surface: the same seeded bundle processed via
// the default path and via `parseInWorker: true` must fold to the same
// merged metrics/campaignAccumulators/dateWindow, and the same sampleRecords
// set. Sources are Blob-backed (re-readable), so the same `sources` array is
// safely reused across both independent runIngest calls.

test('runIngest with parseInWorker: true produces the same merged output as the default path', async () => {
  const bundle = await Generators.generateBundle({
    'options': { 'count': 80, 'seed': 3030 },
    'platforms': ['everflow', 'redtrack', 'tune']
  });
  const sources = sourcesFromBundle(bundle, (exp) => `${exp.platform}-runingest-parity`);

  const defaultResult = await runIngest({ 'graph': false, 'services': Services.build(), 'sources': sources });
  const parsedResult = await runIngest({
    'graph': false,
    'parseInWorker': true,
    'services': Services.build(),
    'sources': sources
  });

  assert.deepStrictEqual(stripUpdatedAt(defaultResult.metrics), stripUpdatedAt(parsedResult.metrics));
  assert.deepStrictEqual(sortByJson(defaultResult.sampleRecords), sortByJson(parsedResult.sampleRecords));
  assert.deepStrictEqual(defaultResult.campaignAccumulators, parsedResult.campaignAccumulators);
  assert.deepStrictEqual(defaultResult.dateWindow, parsedResult.dateWindow);
  assert.deepStrictEqual(
    sortByJson(stripTimestamps(defaultResult.rejects)),
    sortByJson(stripTimestamps(parsedResult.rejects))
  );
});
