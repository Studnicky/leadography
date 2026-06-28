/**
 * ingest-checkpoint.test.ts — behavioral tests for DAG checkpoint-resume wiring.
 *
 * Uses `MemoryCheckpointStore` (no IndexedDB in Node.js). Tests cover:
 *   1. No store → fresh run, no throw.
 *   2. Store with no entry → fresh run, checkpoint deleted on completion.
 *   3. Deterministic interrupt → capture → recall → resume to completion with equal result.
 *      `engine.execute(dagName, state, opts)` returns an `Execution<TState>` that is both
 *      an `AsyncIterable<NodeResultType>` and a `PromiseLike<ExecutionResultType<TState>>`.
 *      Calling `[Symbol.asyncIterator]()` returns a pull-based `AsyncGenerator`; the loop
 *      calls `iter.next()` one node at a time. The `AbortController` is signalled right
 *      after the `parse-csv` node yields; the loop continues pumping until
 *      `step.done === true`. Between nodes the dispatcher checks the composed `AbortSignal`,
 *      stops early, and the generator's return value (`step.value` when `step.done === true`)
 *      carries `cursor === 'scatter-rows'` — the fold stage — with the 50 parsed rows
 *      already captured in state. The checkpoint is captured, persisted, recalled, and the
 *      resumed run continues the fold from restored state, completing with `geoSegments`
 *      equal to a fresh uninterrupted run on the same source. Fixture: one vendor-shaped
 *      export from `Generators.generateBundle` so `geoSegments` is non-empty (substantive
 *      parity assertion).
 *   4. Snapshot round-trip → `IngestUploadState.snapshot()` / `applySnapshot()` preserves
 *      the 6 serializable fields and excludes `payload` and `resolvedBlob`.
 *
 * Run: npx tsx --test tests/unit/ingest-checkpoint.test.ts
 */

import assert from 'node:assert/strict';
import { test } from 'node:test';

import type { ExecutionResultType } from '@studnicky/dagonizer';

import { Checkpoint, CheckpointRestoreAdapter, MemoryCheckpointStore } from '@studnicky/dagonizer';

import type { GeoSegmentMetrics } from '../../src/dags/state/GeoSegmentMetrics.js';
import type { SourcePayload } from '../../src/dags/state/SourcePayload.js';

import { Generators } from '../../src/generators/index.js';
import { IngestUploadState } from '../../src/nodes/detection/IngestUploadState.js';
import { IngestDag } from '../../src/orchestration/IngestDag.js';
import { Services } from '../../src/orchestration/Services.js';
import { StageConfig } from '../../src/orchestration/StageConfig.js';
import { runIngest } from '../../src/orchestration/runIngest.js';

// ── Fixtures ──────────────────────────────────────────────────────────────────

function createTestSource(id = 'test-checkpoint-source'): SourcePayload.Type {
  const csv = 'type,email,payout\nad,test@example.com,0.5\n';
  return {
    'fileId': id,
    'fileName': 'test.csv',
    'formatHint': 'csv',
    'mimeType': 'text/csv',
    'sizeBytes': csv.length,
    'source': new Blob([csv]),
    'uploadedAt': Date.now()
  };
}

/**
 * Builds a vendor-shaped source from the first export in a small generated bundle
 * (seed 1337, 50 rows). Produces non-empty geoSegments through the full pipeline.
 */
async function createVendorSource(id: string): Promise<SourcePayload.Type> {
  const bundle = await Generators.generateBundle({ 'options': { 'count': 50, 'seed': 1337 } });
  const exp = bundle[0];
  if (exp === undefined) { throw new Error('generateBundle returned empty bundle'); }
  return {
    'fileId': id,
    'fileName': exp.filename,
    'formatHint': exp.format,
    'mimeType': exp.mimeType.length > 0 ? exp.mimeType : null,
    'sizeBytes': exp.bytes.byteLength,
    'source': new Blob([exp.bytes]),
    'uploadedAt': Date.now()
  };
}

/**
 * Return a copy of a fold accumulator with `updatedAt` zeroed on every bucket.
 * The `updatedAt` field is a wall-clock epoch millisecond that varies between
 * independent runs; zeroing it enables structural parity checks.
 */
function normalizeSegments(segments: GeoSegmentMetrics.FoldAccumulatorType): GeoSegmentMetrics.FoldAccumulatorType {
  const result: GeoSegmentMetrics.FoldAccumulatorType = {};
  for (const [key, bucket] of Object.entries(segments)) {
    result[key] = { ...bucket, 'updatedAt': 0 };
  }
  return result;
}

// ── Tests ─────────────────────────────────────────────────────────────────────

test('ingest checkpoint — no store: fresh run completes without throw', async () => {
  const source = createTestSource('no-store-source');
  const { metrics } = await runIngest({
    'graph': false,
    'services': Services.build(),
    'sources': [source]
  });
  assert.ok(typeof metrics === 'object', 'metrics is an object');
});

test('ingest checkpoint — empty store: fresh run, store empty after completion', async () => {
  const source = createTestSource('empty-store-source');
  const store = new MemoryCheckpointStore();

  const { metrics } = await runIngest({
    'checkpointStore': store,
    'graph': false,
    'services': Services.build(),
    'sources': [source]
  });

  assert.ok(typeof metrics === 'object', 'metrics is an object');
  assert.strictEqual(store.size, 0, 'checkpoint deleted after completed run');
});

test('ingest checkpoint — deterministic interrupt: capture, recall, resume to completion, equal result', async () => {
  const source = await createVendorSource('deterministic-resume');
  const stageConfig = StageConfig.resolve();

  // ── Baseline: uninterrupted fresh run at the engine seam ──
  const freshEngine = IngestDag.build(Services.build(), { 'graph': false, 'stageConfig': stageConfig });
  const freshState = new IngestUploadState();
  freshState.payload = source;
  const freshResult = await freshEngine.execute('ingest-upload', freshState);
  assert.strictEqual(freshResult.cursor, null, 'fresh run completes (cursor null)');
  assert.ok(Object.keys(freshResult.state.geoSegments).length > 0, 'fixture yields non-empty geoSegments (substantive parity)');
  const expectedSegments = JSON.stringify(normalizeSegments(freshResult.state.geoSegments));

  // ── Interrupted run: pump the generator until parse-csv has yielded, then
  // abort. The dispatcher checks the composed AbortSignal between nodes and
  // stops before the next node, landing the cursor on `scatter-rows` (the fold
  // stage). This is deterministic — the generator is pull-based, so the abort
  // is sequenced against node completion, not wall-clock timing. Interrupting
  // *after* parse-csv means the checkpoint captures the 50 parsed rows, so the
  // resumed run must continue the fold from restored state (a genuine mid-DAG
  // resume, not a restart from the entrypoint). ──
  const interruptEngine = IngestDag.build(Services.build(), { 'graph': false, 'stageConfig': stageConfig });
  const interruptState = new IngestUploadState();
  interruptState.payload = source;
  const ctrl = new AbortController();
  const execution = interruptEngine.execute('ingest-upload', interruptState, { 'signal': ctrl.signal });
  const iter = execution[Symbol.asyncIterator]();
  let interruptResult: ExecutionResultType<IngestUploadState> | undefined;
  let aborted = false;
  for (;;) {
    const step = await iter.next();
    if (step.done === true) { interruptResult = step.value; break; }
    if (!aborted && step.value.nodeName === 'parse-csv') { ctrl.abort(); aborted = true; }
  }
  assert.ok(interruptResult !== undefined, 'interrupt produced a result');
  assert.strictEqual(interruptResult.cursor, 'scatter-rows', 'interrupt lands the cursor on the fold stage');
  assert.ok(interruptResult.state.parsedRows.length > 0, 'parsed rows are captured in the interrupt checkpoint');

  // ── Capture + persist ──
  const store = new MemoryCheckpointStore();
  const runId = source.fileId;
  const ckpt = await Checkpoint.capture('ingest-upload', interruptResult);
  await ckpt.persist(store, runId);
  assert.ok(store.size > 0, 'checkpoint persisted on interrupt');

  // ── Recall ──
  const recalledCkpt = await Checkpoint.recall(store, runId);
  assert.ok(recalledCkpt !== null, 'recall returns a non-null checkpoint');

  // ── Restore + resume from cursor ──
  const recalled = recalledCkpt.restoreState(
    CheckpointRestoreAdapter.wrap((snap) => {
      const state = new IngestUploadState();
      state.applySnapshot(snap);
      return state;
    })
  );
  recalled.state.payload = source;
  if (source.source instanceof Blob) { recalled.state.resolvedBlob = source.source; }
  const resumeEngine = IngestDag.build(Services.build(), { 'graph': false, 'stageConfig': stageConfig });
  if (recalled.cursor === null) { throw new Error('recalled cursor must be present'); }
  const resumeResult = await resumeEngine.resume(recalled.dagName, recalled.state, recalled.cursor);
  assert.strictEqual(resumeResult.cursor, null, 'resumed run completes (cursor null)');
  assert.strictEqual(JSON.stringify(normalizeSegments(resumeResult.state.geoSegments)), expectedSegments, 'resumed segments equal fresh-run segments (updatedAt excluded)');

  // ── Delete checkpoint on completion ──
  await store.delete(runId);
  assert.strictEqual(store.size, 0, 'checkpoint deleted after completion');
});

test('IngestUploadState snapshot round-trip preserves the 6 serializable fields', () => {
  const state = new IngestUploadState();
  state.detectedCompression = 'gz';
  state.detectedContentType = 'csv';
  state.parsedRows = [{ 'type': 'ad', 'email': 'a@b.com' }];
  // rejects/geoSegments/sampleRecords: keep empty (proves carried through without error)
  state.payload = createTestSource('roundtrip');
  state.resolvedBlob = new Blob(['x']);

  const snap = state.snapshot();
  const restored = new IngestUploadState();
  restored.applySnapshot(snap);

  assert.strictEqual(restored.detectedCompression, 'gz');
  assert.strictEqual(restored.detectedContentType, 'csv');
  assert.deepStrictEqual(restored.parsedRows, state.parsedRows);
  assert.deepStrictEqual(restored.rejects, state.rejects);
  assert.deepStrictEqual(restored.geoSegments, state.geoSegments);
  assert.deepStrictEqual(restored.sampleRecords, state.sampleRecords);
  assert.strictEqual(restored.payload, null, 'payload not restored from snapshot');
  assert.strictEqual(restored.resolvedBlob, null, 'resolvedBlob not restored from snapshot');
});
