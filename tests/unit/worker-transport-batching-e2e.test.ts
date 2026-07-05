/**
 * worker-transport-batching-e2e.test.ts — behavioral tests for two worker↔UI
 * transport-batching fixes (no mocks of our own deterministic code):
 *
 *   F-PERF-4 — `aggregate:delta` posts only the buckets a given upload
 *   actually touched, not a full re-clone of every pocket accumulated so far,
 *   PLUS (F-LIVE-1) exactly the earlier buckets whose cross-upload spend
 *   attribution was only completable once this upload's data arrived — no
 *   more, no fewer. Driven through the real worker.ts wiring via the
 *   in-process harness. Two fixtures distinguish the invariant precisely:
 *   disjoint-campaign uploads must re-post zero earlier buckets; uploads that
 *   share a campaignId (ad-spend file × affiliate-click file for the same
 *   campaign) must re-post EXACTLY the buckets that campaign's clicks landed
 *   in — verified against an independent ground truth computed via two
 *   separate `runIngest()` calls, not just "fewer than everything."
 *
 *   F-PERF-1 (worker half) — `postRejectRows` batches rejected rows into one
 *   (or a few, size-bounded) messages instead of one message per rejected
 *   row. Called directly (the real exported production function, not a
 *   generator-driven ingest) since forcing a large real reject cohort
 *   through the generators is slow and probabilistic.
 *
 * Run: npx tsx --test tests/unit/worker-transport-batching-e2e.test.ts
 */

import type { RejectCapture } from '../../src/dags/state/RejectCapture.js';
import type { Protocol } from '../../src/app/worker/protocol.js';
import type { SourcePayload } from '../../src/dags/state/SourcePayload.js';
import type { WorkerTransportInterface } from '../../src/app/runtime/WorkerTransport.js';

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { bytesBlobPart } from '../support/bytesBlobPart.js';

import { buildInProcessTransport, sendClear } from '../support/inProcessWorker.js';
import { Generators } from '../../src/generators/index.js';
import { postRejectRows } from '../../src/orchestration/postRejectRows.js';
import { runIngest } from '../../src/orchestration/runIngest.js';
import { Services } from '../../src/orchestration/Services.js';
import { SpendAttribution } from '../../src/scoring/SpendAttribution.js';

function makeReject(rowIndex: number): RejectCapture.Type {
  return {
    'detectedModel': 'everflow',
    'fileId': 'batching-test-file',
    'rawRow': { 'row': String(rowIndex) },
    'reason': 'synthetic test reject',
    'rowIndex': rowIndex,
    'stage': 'validate-canonical',
    'timestamp': Date.now()
  };
}

function toSource(exp: Awaited<ReturnType<typeof Generators.generateBundle>>[number], fileId: string): SourcePayload.Type {
  return {
    'fileId': fileId,
    'fileName': exp.filename,
    'formatHint': exp.format as SourcePayload.FormatHintType,
    'mimeType': exp.mimeType.length > 0 ? exp.mimeType : null,
    'sizeBytes': exp.bytes.byteLength,
    'source': new Blob([bytesBlobPart(exp.bytes)]),
    'uploadedAt': Date.now()
  };
}

/** Drives two sequential 'upload' messages through the real worker and returns each upload's aggregate:delta pocketIds, in order. */
async function uploadTwoFilesAndCaptureDeltas(
  transport: WorkerTransportInterface,
  files: readonly { 'bytes': Uint8Array; 'filename': string; 'mimeType': string }[],
  uploadIdPrefix: string
): Promise<string[][]> {
  const deltaPocketIdsByUpload: string[][] = [];
  let uploadIndex = -1;

  const unsubscribe = transport.onMessage((msg) => {
    if (msg.type === 'aggregate:delta') {
      const bucket = deltaPocketIdsByUpload[uploadIndex] ?? (deltaPocketIdsByUpload[uploadIndex] = []);
      bucket.push(...msg.pockets.map((p) => { return p.pocketId; }));
    }
  });

  try {
    for (const exp of files) {
      uploadIndex += 1;
      const uploadId = `${uploadIdPrefix}-${String(uploadIndex)}`;
      const file = new File([bytesBlobPart(exp.bytes)], exp.filename, { 'type': exp.mimeType });

      await new Promise<void>((resolve, reject) => {
        const timer = setTimeout(() => {
          unsub();
          reject(new Error(`ingest timed out for uploadId=${uploadId}`));
        }, 120_000);
        const unsub = transport.onMessage((msg) => {
          if (msg.type === 'source:detected' && msg.uploadId === uploadId && !msg.autoProceeded) {
            transport.send({ 'model': msg.detectedModel, 'type': 'confirm-source', 'uploadId': uploadId });
          }
          if (msg.type === 'embed:complete') {
            clearTimeout(timer);
            unsub();
            resolve();
          }
        });
        transport.send({ 'file': file, 'type': 'upload', 'uploadId': uploadId });
      });
    }
  } finally {
    unsubscribe();
  }

  return deltaPocketIdsByUpload;
}

test('aggregate:delta — disjoint-campaign uploads re-post zero earlier buckets (F-PERF-4)', async () => {
  const transport = await buildInProcessTransport();
  await sendClear(transport);

  // Different seeds → different campaign pools (verified independently:
  // zero campaignId overlap between the two files' accumulators).
  const [everflowExp] = await Generators.generateBundle({ 'options': { 'count': 150, 'seed': 111111 }, 'platforms': ['everflow'] });
  const [metaExp] = await Generators.generateBundle({ 'options': { 'count': 150, 'seed': 999999 }, 'platforms': ['meta'] });
  assert.ok(everflowExp !== undefined && metaExp !== undefined, 'sanity: both platform exports must be generated');

  const [firstUploadPocketIds = [], secondUploadPocketIds = []] = await uploadTwoFilesAndCaptureDeltas(
    transport,
    [everflowExp, metaExp],
    'disjoint-batching-test'
  );

  const firstSet = new Set(firstUploadPocketIds);
  const overlap = secondUploadPocketIds.filter((id) => { return firstSet.has(id); });

  assert.equal(
    overlap.length,
    0,
    `disjoint-campaign uploads must re-post zero of the first upload's buckets (found ${String(overlap.length)}: ${JSON.stringify(overlap)})`
  );
});

test('aggregate:delta — overlapping-campaign uploads re-post EXACTLY the buckets that campaign\'s clicks landed in, not more or fewer (F-PERF-4 + F-LIVE-1)', async () => {
  const transport = await buildInProcessTransport();
  await sendClear(transport);

  // Same seed for both platforms → shared campaignIds by generator design
  // (Meta's ad-spend campaigns are the same campaigns Everflow's clicks are
  // attributed to). This is the real-world case F-LIVE-1 fixes.
  const bundle = await Generators.generateBundle({
    'options': { 'count': 150, 'seed': 555555 },
    'platforms': ['everflow', 'meta']
  });
  const everflowExp = bundle.find((b) => { return b.platform === 'everflow'; });
  const metaExp = bundle.find((b) => { return b.platform === 'meta'; });
  assert.ok(everflowExp !== undefined && metaExp !== undefined, 'sanity: bundle must contain both everflow and meta exports');

  // Independent ground truth: ingest each file alone (mirroring the real
  // per-upload worker path) via two separate runIngest() calls, merge their
  // campaign accumulators exactly as SpendReattribution does, and compute
  // which of the first file's OWN buckets receive nonzero attribution once
  // the second file's campaign data is available. This is computed entirely
  // independently of the worker's internal rescoreAll — it does not import or
  // call worker.ts's private class, so the test cannot tautologically agree
  // with its own implementation.
  const groundTruthFirst = await runIngest({
    'graph': false, 'services': Services.build(), 'sources': [toSource(everflowExp, 'truth-everflow')]
  });
  const groundTruthSecond = await runIngest({
    'graph': false, 'services': Services.build(), 'sources': [toSource(metaExp, 'truth-meta')]
  });
  const mergedTruthAcc: { 'campaignCellClicks': Record<string, Record<string, number>>; 'campaignSpend': Record<string, number> } =
    { 'campaignCellClicks': {}, 'campaignSpend': {} };
  SpendAttribution.mergeAccumulators(mergedTruthAcc, groundTruthFirst.campaignAccumulators);
  SpendAttribution.mergeAccumulators(mergedTruthAcc, groundTruthSecond.campaignAccumulators);
  const expectedReScoredPocketIds = new Set(
    Object.keys(groundTruthFirst.metrics).filter((pocketId) => {
      return SpendAttribution.attribute(mergedTruthAcc, pocketId) > 0;
    })
  );
  assert.ok(expectedReScoredPocketIds.size > 0, 'sanity: this fixture must produce at least one genuinely re-scored bucket');

  // Now drive the real worker, sequentially, and compare.
  const [firstUploadPocketIds = [], secondUploadPocketIds = []] = await uploadTwoFilesAndCaptureDeltas(
    transport,
    [everflowExp, metaExp],
    'overlap-batching-test'
  );
  const firstSet = new Set(firstUploadPocketIds);
  const actualReScoredPocketIds = new Set(
    secondUploadPocketIds.filter((id) => { return firstSet.has(id); })
  );

  assert.deepStrictEqual(
    [...actualReScoredPocketIds].sort(),
    [...expectedReScoredPocketIds].sort(),
    'the second upload must re-post EXACTLY the first upload\'s buckets whose attribution genuinely changed — no more (over-flagging), no fewer (silent stale tiers)'
  );

  // And the second upload's own new buckets must still be present too — the
  // re-score buckets are additive to, not a replacement for, its own delta.
  const secondUploadOwnPocketIds = secondUploadPocketIds.filter((id) => { return !firstSet.has(id); });
  assert.ok(secondUploadOwnPocketIds.length > 0, 'the second upload must also post its own newly-touched buckets, not just re-scored ones');
});

// F-PERF-1 (worker half): postRejectRows is the real, exported production
// function worker.ts calls at both its load-stage and reify-stage reject
// sites — driven directly here (rather than through a full generator-driven
// ingest) since actually forcing a large, real reject cohort through the
// generators is slow and probabilistic; this is deterministic and fast while
// still exercising the real batching code, not a stand-in for it.
test('postRejectRows batches rejects into size-bounded messages instead of one per row (F-PERF-1)', () => {
  const posted: Protocol.RejectRowMsgType[] = [];
  const ctx = { 'addEventListener': () => {}, 'postMessage': (msg: unknown) => { posted.push(msg as Protocol.RejectRowMsgType); } };

  const rejects = Array.from({ 'length': 1200 }, (_, i) => { return makeReject(i); });
  postRejectRows(ctx, rejects, () => { return 'upload-batching-test'; });

  // 1200 rows at a 500-row flush size must produce exactly 3 messages
  // (500 + 500 + 200), not 1200 individual messages.
  assert.equal(posted.length, 3, `expected 3 batched messages for 1200 rejects, got ${String(posted.length)}`);
  const totalRows = posted.reduce((sum, msg) => { return sum + msg.rows.length; }, 0);
  assert.equal(totalRows, 1200, 'every row must be preserved across the batched messages');
  for (const msg of posted) {
    assert.ok(msg.rows.length <= 500, 'no single message may exceed the flush size');
    assert.ok(msg.rows.length >= 1, 'every reject:row message must carry at least one row');
    for (const row of msg.rows) {
      assert.equal(row.uploadId, 'upload-batching-test');
    }
  }

  // A single reject still gets a real message (not silently dropped).
  posted.length = 0;
  postRejectRows(ctx, [makeReject(0)], () => { return 'single'; });
  assert.equal(posted.length, 1);
  assert.equal(posted[0]?.rows.length, 1);

  // An empty reject list posts nothing.
  posted.length = 0;
  postRejectRows(ctx, [], () => { return 'empty'; });
  assert.equal(posted.length, 0);
});
