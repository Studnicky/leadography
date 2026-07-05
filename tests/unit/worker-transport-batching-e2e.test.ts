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

import { buildInProcessTransport, buildQueryClient, sendClear } from '../support/inProcessWorker.js';
import { Generators } from '../../src/generators/index.js';
import { postRejectRows } from '../../src/orchestration/postRejectRows.js';
import { runIngest } from '../../src/orchestration/runIngest.js';
import { Services } from '../../src/orchestration/Services.js';
import { EntityCandidateIndex } from '../../src/semantic/EntityCandidateIndex.js';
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

function parseWorkerLogLine(msg: Protocol.WorkerLogMsgType): Record<string, unknown> {
  const parsed = JSON.parse(msg.line) as unknown;
  assert.equal(typeof parsed, 'object');
  assert.notEqual(parsed, null);
  return parsed as Record<string, unknown>;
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

test('pipeline:ready lands before deferred cross-upload reattribution finishes posting trailing deltas', async () => {
  const transport = await buildInProcessTransport();
  const queryClient = buildQueryClient(transport);
  await sendClear(transport);

  const bundle = await Generators.generateBundle({
    'options': { 'count': 150, 'seed': 555555 },
    'platforms': ['everflow', 'meta']
  });
  const everflowExp = bundle.find((b) => { return b.platform === 'everflow'; });
  const metaExp = bundle.find((b) => { return b.platform === 'meta'; });
  assert.ok(everflowExp !== undefined && metaExp !== undefined, 'sanity: bundle must contain both everflow and meta exports');

  const uploadFirst = async (exp: { 'bytes': Uint8Array; 'filename': string; 'mimeType': string }, uploadId: string): Promise<void> => {
    const file = new File([bytesBlobPart(exp.bytes)], exp.filename, { 'type': exp.mimeType });
    await new Promise<void>((resolve, reject) => {
      const timer = setTimeout(() => {
        unsubscribe();
        reject(new Error(`ingest timed out for uploadId=${uploadId}`));
      }, 120_000);
      const unsubscribe = transport.onMessage((msg) => {
        if (msg.type === 'source:detected' && msg.uploadId === uploadId && !msg.autoProceeded) {
          transport.send({ 'model': msg.detectedModel, 'type': 'confirm-source', 'uploadId': uploadId });
        }
        if (msg.type === 'embed:complete') {
          clearTimeout(timer);
          unsubscribe();
          resolve();
        }
      });
      transport.send({ 'file': file, 'type': 'upload', 'uploadId': uploadId });
    });
  };

  await uploadFirst(everflowExp, 'pipeline-ready-ordering-0');

  let sawPipelineReady = false;
  let sawReadyInsightBeforeEmbedComplete = false;
  const secondFile = new File([bytesBlobPart(metaExp.bytes)], metaExp.filename, { 'type': metaExp.mimeType });
  await new Promise<void>((resolve, reject) => {
    let pipelineProbePromise: Promise<void> | null = null;
    let settled = false;
    const finishReject = (error: Error): void => {
      if (settled) {
        return;
      }
      settled = true;
      clearTimeout(timer);
      unsubscribe();
      reject(error);
    };
    const finishResolve = (): void => {
      if (settled) {
        return;
      }
      settled = true;
      clearTimeout(timer);
      unsubscribe();
      resolve();
    };
    const timer = setTimeout(() => {
      finishReject(new Error('ingest timed out for uploadId=pipeline-ready-ordering-1'));
    }, 120_000);
    const unsubscribe = transport.onMessage((msg) => {
      if (msg.type === 'source:detected' && msg.uploadId === 'pipeline-ready-ordering-1' && !msg.autoProceeded) {
        transport.send({ 'model': msg.detectedModel, 'type': 'confirm-source', 'uploadId': 'pipeline-ready-ordering-1' });
      }
      if (msg.type === 'pipeline:ready' && pipelineProbePromise === null) {
        sawPipelineReady = true;
        pipelineProbePromise = (async () => {
          const result = await queryClient.insight({ 'preset': 'rotten-publishers' }, 15_000);
          assert.equal(result.ready, true, 'insight queries must become ready at pipeline:ready, before terminal embed:complete');
          sawReadyInsightBeforeEmbedComplete = true;
        })().catch((error: unknown) => {
          finishReject(error instanceof Error ? error : new Error(String(error)));
        });
      }
      if (msg.type === 'embed:complete') {
        Promise.resolve(pipelineProbePromise)
          .then(() => { finishResolve(); })
          .catch((error: unknown) => {
            finishReject(error instanceof Error ? error : new Error(String(error)));
          });
      }
    });
    transport.send({ 'file': secondFile, 'type': 'upload', 'uploadId': 'pipeline-ready-ordering-1' });
  });

  assert.ok(sawPipelineReady, 'worker must emit pipeline:ready once graph/vector query surfaces are usable');
  assert.ok(sawReadyInsightBeforeEmbedComplete, 'graph-backed insight queries must succeed after pipeline:ready and before embed:complete settles');
});

test('semantic:query succeeds after pipeline:ready and before embed:complete using the detached committed snapshot', async () => {
  const transport = await buildInProcessTransport();
  await sendClear(transport);

  const bundle = await Generators.generateBundle({
    'options': { 'count': 150, 'seed': 555555 },
    'platforms': ['everflow', 'meta']
  });
  const everflowExp = bundle.find((b) => { return b.platform === 'everflow'; });
  const metaExp = bundle.find((b) => { return b.platform === 'meta'; });
  assert.ok(everflowExp !== undefined && metaExp !== undefined, 'sanity: bundle must contain both everflow and meta exports');

  const uploadFirst = async (exp: { 'bytes': Uint8Array; 'filename': string; 'mimeType': string }, uploadId: string): Promise<void> => {
    const file = new File([bytesBlobPart(exp.bytes)], exp.filename, { 'type': exp.mimeType });
    await new Promise<void>((resolve, reject) => {
      const timer = setTimeout(() => {
        unsubscribe();
        reject(new Error(`ingest timed out for uploadId=${uploadId}`));
      }, 120_000);
      const unsubscribe = transport.onMessage((msg) => {
        if (msg.type === 'source:detected' && msg.uploadId === uploadId && !msg.autoProceeded) {
          transport.send({ 'model': msg.detectedModel, 'type': 'confirm-source', 'uploadId': uploadId });
        }
        if (msg.type === 'embed:complete') {
          clearTimeout(timer);
          unsubscribe();
          resolve();
        }
      });
      transport.send({ 'file': file, 'type': 'upload', 'uploadId': uploadId });
    });
  };

  await uploadFirst(everflowExp, 'semantic-ready-ordering-0');

  let sawPipelineReady = false;
  let sawSemanticBeforeEmbedComplete = false;
  const secondFile = new File([bytesBlobPart(metaExp.bytes)], metaExp.filename, { 'type': metaExp.mimeType });
  await new Promise<void>((resolve, reject) => {
    let pipelineProbePromise: Promise<void> | null = null;
    let settled = false;
    const finishReject = (error: Error): void => {
      if (settled) {
        return;
      }
      settled = true;
      clearTimeout(timer);
      unsubscribe();
      reject(error);
    };
    const finishResolve = (): void => {
      if (settled) {
        return;
      }
      settled = true;
      clearTimeout(timer);
      unsubscribe();
      resolve();
    };
    const timer = setTimeout(() => {
      finishReject(new Error('ingest timed out for uploadId=semantic-ready-ordering-1'));
    }, 120_000);
    const unsubscribe = transport.onMessage((msg) => {
      if (msg.type === 'source:detected' && msg.uploadId === 'semantic-ready-ordering-1' && !msg.autoProceeded) {
        transport.send({ 'model': msg.detectedModel, 'type': 'confirm-source', 'uploadId': 'semantic-ready-ordering-1' });
      }
      if (msg.type === 'pipeline:ready' && pipelineProbePromise === null) {
        sawPipelineReady = true;
        pipelineProbePromise = (async () => {
          const queryId = 'semantic-ready-ordering-query';
          const result = await new Promise<Protocol.SemanticResultMsgType>((resolveSemantic, rejectSemantic) => {
            const semanticTimer = setTimeout(() => {
              unsubscribeSemantic();
              rejectSemantic(new Error('semantic query timed out during pipeline:ready window'));
            }, 15_000);
            const unsubscribeSemantic = transport.onMessage((semanticMsg) => {
              if (semanticMsg.type === 'semantic:result' && semanticMsg.queryId === queryId) {
                clearTimeout(semanticTimer);
                unsubscribeSemantic();
                resolveSemantic(semanticMsg);
              }
            });
            transport.send({
              'queryId': queryId,
              'queryText': 'meta campaign leads',
              'topK': 5,
              'type': 'semantic:query'
            });
          });
          assert.ok(result.hits.length > 0, 'semantic query must be ready at pipeline:ready before terminal embed:complete');
          sawSemanticBeforeEmbedComplete = true;
        })().catch((error: unknown) => {
          finishReject(error instanceof Error ? error : new Error(String(error)));
        });
      }
      if (msg.type === 'embed:complete') {
        Promise.resolve(pipelineProbePromise)
          .then(() => { finishResolve(); })
          .catch((error: unknown) => {
            finishReject(error instanceof Error ? error : new Error(String(error)));
          });
      }
    });
    transport.send({ 'file': secondFile, 'type': 'upload', 'uploadId': 'semantic-ready-ordering-1' });
  });

  assert.ok(sawPipelineReady, 'worker must emit pipeline:ready once graph/vector query surfaces are usable');
  assert.ok(sawSemanticBeforeEmbedComplete, 'semantic queries must succeed after pipeline:ready and before embed:complete settles');
});

test('worker emits detached publisher timing stats for reify and embed after a real ingest', async () => {
  const transport = await buildInProcessTransport();
  await sendClear(transport);

  const [everflowExp] = await Generators.generateBundle({
    'options': { 'count': 150, 'seed': 123456 },
    'platforms': ['everflow']
  });
  assert.ok(everflowExp !== undefined, 'sanity: fixture export must exist');

  const logs: Record<string, unknown>[] = [];
  const file = new File([bytesBlobPart(everflowExp.bytes)], everflowExp.filename, { 'type': everflowExp.mimeType });
  await new Promise<void>((resolve, reject) => {
    let sawEmbedComplete = false;
    let sawPersistAfter = false;
    const maybeResolve = (): void => {
      if (!sawEmbedComplete || !sawPersistAfter) {
        return;
      }
      clearTimeout(timer);
      unsubscribe();
      resolve();
    };
    const timer = setTimeout(() => {
      unsubscribe();
      reject(new Error('ingest timed out while collecting worker publisher stats'));
    }, 120_000);
    const unsubscribe = transport.onMessage((msg) => {
      if (msg.type === 'log') {
        const parsed = parseWorkerLogLine(msg);
        logs.push(parsed);
        if ((parsed['data'] as Record<string, unknown> | undefined)?.['event'] === 'worker.persist-after') {
          sawPersistAfter = true;
          maybeResolve();
        }
        return;
      }
      if (msg.type === 'source:detected' && msg.uploadId === 'publisher-stats-0' && !msg.autoProceeded) {
        transport.send({ 'model': msg.detectedModel, 'type': 'confirm-source', 'uploadId': 'publisher-stats-0' });
      }
      if (msg.type === 'embed:complete') {
        sawEmbedComplete = true;
        maybeResolve();
      }
    });
    transport.send({ 'file': file, 'type': 'upload', 'uploadId': 'publisher-stats-0' });
  });

  const reifyAfter = logs.find((record) => {
    return (record['data'] as Record<string, unknown> | undefined)?.['event'] === 'worker.reify-after';
  });
  const embedAfter = logs.find((record) => {
    return (record['data'] as Record<string, unknown> | undefined)?.['event'] === 'worker.embed-after';
  });
  const finalizeStateAfter = logs.find((record) => {
    return (record['data'] as Record<string, unknown> | undefined)?.['event'] === 'worker.finalize-state-after';
  });
  const persistAfter = logs.find((record) => {
    return (record['data'] as Record<string, unknown> | undefined)?.['event'] === 'worker.persist-after';
  });
  assert.ok(reifyAfter !== undefined, 'worker must emit a reify-after log record');
  assert.ok(embedAfter !== undefined, 'worker must emit an embed-after log record');
  assert.ok(finalizeStateAfter !== undefined, 'worker must emit a finalize-state-after log record');
  assert.ok(persistAfter !== undefined, 'worker must emit a persist-after log record');

  const assertStats = (record: Record<string, unknown>, label: string): void => {
    const data = record['data'];
    assert.equal(typeof data, 'object', `${label} log must carry a data object`);
    assert.notEqual(data, null, `${label} log data must be non-null`);
    const context = (data as Record<string, unknown>)['context'];
    assert.equal(typeof context, 'object', `${label} log must carry a context object`);
    assert.notEqual(context, null, `${label} log context must be non-null`);
    const typedContext = context as Record<string, unknown>;
    for (const key of ['appendCalls', 'appendMs', 'cloneMs', 'drainMs'] as const) {
      const value = typedContext[key];
      assert.equal(typeof value, 'number', `${label} ${key} must be numeric`);
      assert.ok(Number.isFinite(value), `${label} ${key} must be finite`);
      assert.ok(value >= 0, `${label} ${key} must be non-negative`);
    }
  };

  const assertFinalizeStats = (record: Record<string, unknown>): void => {
    const data = record['data'];
    assert.equal(typeof data, 'object', 'finalize-state-after log must carry a data object');
    assert.notEqual(data, null, 'finalize-state-after log data must be non-null');
    const context = (data as Record<string, unknown>)['context'];
    assert.equal(typeof context, 'object', 'finalize-state-after log must carry a context object');
    assert.notEqual(context, null, 'finalize-state-after log context must be non-null');
    const typedContext = context as Record<string, unknown>;
    for (const key of [
      'deriveIndexPlanMs',
      'deriveIriUpdateMs',
      'deriveMs',
      'deriveRecordCommitMs',
      'patchBuildMs',
      'prepareMs',
      'rescoreMs',
      'sampleCommitMs',
      'touchedCommitMs'
    ] as const) {
      const value = typedContext[key];
      assert.equal(typeof value, 'number', `finalize-state-after ${key} must be numeric`);
      assert.ok(Number.isFinite(value), `finalize-state-after ${key} must be finite`);
      assert.ok(value >= 0, `finalize-state-after ${key} must be non-negative`);
    }
  };

  const assertPersistStats = (record: Record<string, unknown>): void => {
    const data = record['data'];
    assert.equal(typeof data, 'object', 'persist-after log must carry a data object');
    assert.notEqual(data, null, 'persist-after log data must be non-null');
    const context = (data as Record<string, unknown>)['context'];
    assert.equal(typeof context, 'object', 'persist-after log must carry a context object');
    assert.notEqual(context, null, 'persist-after log context must be non-null');
    const typedContext = context as Record<string, unknown>;
    for (const key of ['artifactWaitMs', 'keywordJsonMs', 'metricsJsonMs', 'persistWriteMs'] as const) {
      const value = typedContext[key];
      assert.equal(typeof value, 'number', `persist-after ${key} must be numeric`);
      assert.ok(Number.isFinite(value), `persist-after ${key} must be finite`);
      assert.ok(value >= 0, `persist-after ${key} must be non-negative`);
    }
  };

  assertStats(reifyAfter, 'reify-after');
  assertStats(embedAfter, 'embed-after');
  assertFinalizeStats(finalizeStateAfter);
  assertPersistStats(persistAfter);
});

test('worker streams a non-empty coref graph publish path when candidates resolve to sameAs', async () => {
  const original = EntityCandidateIndex.prototype.findCandidatesByIds;
  EntityCandidateIndex.prototype.findCandidatesByIds = function(
    iris: readonly string[]
  ): Promise<ReadonlyMap<string, readonly { 'iri': string; 'score': number }[]>> {
    const results = new Map<string, readonly { 'iri': string; 'score': number }[]>();
    const first = iris[0];
    const second = iris[1];
    if (first !== undefined && second !== undefined) {
      results.set(first, [{ 'iri': second, 'score': 0.99 }]);
      results.set(second, [{ 'iri': first, 'score': 0.99 }]);
    }
    for (const iri of iris) {
      if (!results.has(iri)) {
        results.set(iri, []);
      }
    }
    return Promise.resolve(results);
  };

  try {
    const transport = await buildInProcessTransport();
    await sendClear(transport);

    const [everflowExp] = await Generators.generateBundle({
      'options': { 'count': 30, 'seed': 424242 },
      'platforms': ['everflow']
    });
    assert.ok(everflowExp !== undefined, 'sanity: fixture export must exist');

    const logs: Record<string, unknown>[] = [];
    const file = new File([bytesBlobPart(everflowExp.bytes)], everflowExp.filename, { 'type': everflowExp.mimeType });
    await new Promise<void>((resolve, reject) => {
      let sawEmbedComplete = false;
      let sawPersistAfter = false;
      const maybeResolve = (): void => {
        if (!sawEmbedComplete || !sawPersistAfter) {
          return;
        }
        clearTimeout(timer);
        unsubscribe();
        resolve();
      };
      const timer = setTimeout(() => {
        unsubscribe();
        reject(new Error('ingest timed out while collecting non-empty coref stats'));
      }, 120_000);
      const unsubscribe = transport.onMessage((msg) => {
        if (msg.type === 'log') {
          const parsed = parseWorkerLogLine(msg);
          logs.push(parsed);
          if ((parsed['data'] as Record<string, unknown> | undefined)?.['event'] === 'worker.persist-after') {
            sawPersistAfter = true;
            maybeResolve();
          }
          return;
        }
        if (msg.type === 'source:detected' && msg.uploadId === 'publisher-stats-coref-0' && !msg.autoProceeded) {
          transport.send({ 'model': msg.detectedModel, 'type': 'confirm-source', 'uploadId': 'publisher-stats-coref-0' });
        }
        if (msg.type === 'embed:complete') {
          sawEmbedComplete = true;
          maybeResolve();
        }
      });
      transport.send({ 'file': file, 'type': 'upload', 'uploadId': 'publisher-stats-coref-0' });
    });

    const corefAfter = logs.find((record) => {
      return (record['data'] as Record<string, unknown> | undefined)?.['event'] === 'worker.coref-after';
    });
    assert.ok(corefAfter !== undefined, 'worker must emit a coref-after log record');

    const data = corefAfter['data'];
    assert.equal(typeof data, 'object', 'coref-after log must carry a data object');
    assert.notEqual(data, null, 'coref-after log data must be non-null');
    const context = (data as Record<string, unknown>)['context'];
    assert.equal(typeof context, 'object', 'coref-after log must carry a context object');
    assert.notEqual(context, null, 'coref-after log context must be non-null');
    const typedContext = context as Record<string, unknown>;
    for (const key of ['appendCalls', 'appendMs', 'cloneMs', 'drainMs'] as const) {
      const value = typedContext[key];
      assert.equal(typeof value, 'number', `coref-after ${key} must be numeric`);
      assert.ok(Number.isFinite(value), `coref-after ${key} must be finite`);
      assert.ok(value >= 0, `coref-after ${key} must be non-negative`);
    }
    assert.equal(typeof typedContext['sameAsCount'], 'number', 'coref-after sameAsCount must be numeric');
    assert.ok((typedContext['sameAsCount'] as number) > 0, 'injected coref candidates must produce at least one sameAs link');
  } finally {
    EntityCandidateIndex.prototype.findCandidatesByIds = original;
  }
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
