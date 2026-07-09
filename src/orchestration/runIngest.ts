/**
 * runIngest — top-level orchestration entry point for the ingest pipeline.
 *
 * Accepts one or more `SourcePayload.Type` descriptors, executes the
 * `ingest-upload` DAG for each, and returns the merged result:
 *   - `graphStore`    — the `TieredGraphStore` from the services instance.
 *     Populated with canonical quads when `graph !== false` (default). Empty
 *     when running the load-only path (`graph: false`).
 *   - `metrics`       — merged `GeoSegmentMetrics.FoldAccumulatorType` from all files.
 *   - `sampleRecords` — capped FIFO ring of canonical records from the gather
 *     strategy; bounded to `stageConfig.recordClamp`.
 *   - `rejects`       — all parse-level `RejectCapture.Type` records from all files.
 *
 * Pass `graph: false` (and optionally `stageConfig`) for the browser load path:
 * no RDF quad projection, no graphio chain, no SPARQL — pure stream → enrich
 * → bounded fold at full throughput.
 *
 * Omit `graph` (or pass `graph: true`) for the full pipeline (default used by
 * tests and the Wave 2 graphio stage).
 *
 * @module
 */

import type { ExecutionResultType } from '@studnicky/dagonizer';
import type { CheckpointStoreInterface, ExecuteOptionsType } from '@studnicky/dagonizer/contracts';
import type { LlmClientInterface } from '@studnicky/dagonizer/patterns';
import type { Logger } from '@studnicky/logger';
import type { TimingInterface } from '@studnicky/timing/interfaces';

import { Checkpoint, CheckpointRestoreAdapter } from '@studnicky/dagonizer';

import type { DagServices } from '../dags/services/DagServices.js';
import type { GeoSegmentMetrics } from '../dags/state/GeoSegmentMetrics.js';
import type { RejectCapture } from '../dags/state/RejectCapture.js';
import type { SourcePayload } from '../dags/state/SourcePayload.js';
import type { TieredGraphStore } from '../graph/TieredGraphStore.js';

import { RejectsGraph } from '../graph/RejectsGraph.js';
import { IngestUploadState } from '../nodes/detection/IngestUploadState.js';
import { ConfigEntity } from '../schemas/config/ConfigEntity.js';
import { BucketScore } from '../scoring/BucketScore.js';
import { SpendAttribution } from '../scoring/SpendAttribution.js';
import { TrafficQuality } from '../scoring/TrafficQuality.js';
import { IngestDag } from './IngestDag.js';
import { Log } from './Log.js';
import { ParallelUploadParser } from './ParallelUploadParser.js';
import { Services } from './Services.js';
import { StageConfig } from './StageConfig.js';

const MAX_CONCURRENT_SOURCE_INGEST = (() => {
  const defaultConcurrency = 2;
  const maxConcurrency = 6;
  if (typeof navigator === 'undefined' || !('hardwareConcurrency' in navigator)) {
    return defaultConcurrency;
  }
  const cpus = typeof navigator.hardwareConcurrency === 'number' ? navigator.hardwareConcurrency : defaultConcurrency;
  return Math.min(maxConcurrency, Math.max(1, Math.floor(cpus / 2)));
})();

// ── Return type (unexported — callers use ReturnType<typeof runIngest>) ───────

type RunIngestResultType = {
  /**
   * Merged campaign-level spend/click accumulators from every source in this
   * call. A caller that persists state across multiple `runIngest()`
   * invocations (e.g. one call per uploaded file) needs this to merge across
   * calls too — attribution only produces a nonzero result once an ad-spend
   * accumulator and an affiliate-click accumulator for the same campaign have
   * been combined, which may span calls, not just sources within one call.
   */
  'campaignAccumulators': GeoSegmentMetrics.CampaignAccumulatorsType;
  /** Absolute occurredAt window discovered across every loaded source. */
  'dateWindow': { 'end': number | null; 'start': number | null } | null;
  /** Graph store from the services instance; may be empty in load-only mode. */
  'graphStore': TieredGraphStore;
  /** Merged geo-segment fold accumulator from all ingested files. */
  'metrics': GeoSegmentMetrics.FoldAccumulatorType;
  /** All captured parse/pipeline rejects from all files. */
  'rejects': RejectCapture.Type[];
  /**
   * Capped FIFO ring of decoded canonical records from all files (bounded to
   * stageConfig.recordClamp). For the deferred reify + embed stage (Wave 2).
   */
  'sampleRecords': GeoSegmentMetrics.SampleRecordsType;
};

// ── Implementation ────────────────────────────────────────────────────────────

export async function runIngest(
  options: {
    /**
     * When provided, the pipeline captures a checkpoint on interruption and
     * recalls it on restart, enabling transparent resume from the last
     * completed node. Uses `source.fileId` as the checkpoint key.
     */
    'checkpointStore'?: CheckpointStoreInterface;
    /**
     * When provided, forces the given adapter model id as the detected model
     * for all sources, bypassing the coin-sort classifier. Used by the
     * FE-5a confirm-source flow when the user overrides the detected type.
     */
    'forcedModel'?: string;
    /**
     * When `false`, the load-only pipeline runs: no RDF quad projection,
     * no graphio chain. The default full path builds graph state.
     */
    'graph'?: boolean;
    /**
     * LLM client for `ModelDetectClassifyNode`. Falls back to `NoopLlmClient`
     * when absent (headless / no configured backend).
     */
    'llmClient'?: LlmClientInterface;
    /** Optional logger for pipeline observability. */
    'logger'?: Logger;
    /**
     * When `true`, the stateless parse-prefix (`identify-format` through
     * `parse-csv`/`parse-json`/`parse-ndjson`) runs via `ParallelUploadParser`
     * (a pooled sub-worker when available, else inline) before the stateful
     * `ingest-upload-from-parsed` DAG entrypoint runs the scatter/normalize
     * phase. Defaults to `false`/undefined, which runs the existing single-
     * threaded `ingest-upload` DAG unchanged.
     */
    'parseInWorker'?: boolean;
    /** Shared services instance. Created via `Services.build()` when absent. */
    'services'?: DagServices.Interface;
    /** Abort signal forwarded to the DAG executor for cooperative cancellation. */
    'signal'?: AbortSignal;
    /**
     * Forwarded to `IngestDag.build()` — only `baselineMax` is threaded live
     * into `SegmentFoldGather` (F-X-30); every other field is informational
     * here and currently unused by the DAG build.
     */
    'sourceEval'?: ConfigEntity.Type['sourceEval'];
    /** One or more source file descriptors to ingest. */
    'sources': SourcePayload.Type[];
    /**
     * Pre-resolved stage config (concurrency, batchSize, recordClamp).
     * Derived from `StageConfig.resolve()` when absent.
     */
    'stageConfig'?: StageConfig.ResolvedType;
    /** Optional timing tracker for pipeline span recording. */
    'timing'?: TimingInterface;
  }
): Promise<RunIngestResultType> {
  const services = options.services ?? Services.build();
  const config = options.stageConfig ?? StageConfig.resolve();
  const dagOpts: {
    'forcedModel'?: string;
    'graph': boolean;
    'llmClient'?: LlmClientInterface;
    'logger'?: Logger;
    'sourceEval'?: ConfigEntity.Type['sourceEval'];
    'stageConfig': StageConfig.ResolvedType;
    'timing'?: TimingInterface;
  } = {
    'graph': options.graph !== false,
    'stageConfig': config
  };
  if (options.forcedModel !== undefined) {
    dagOpts.forcedModel = options.forcedModel;
  }
  if (options.llmClient !== undefined) {
    dagOpts.llmClient = options.llmClient;
  }
  if (options.logger !== undefined) {
    dagOpts.logger = options.logger;
  }
  if (options.sourceEval !== undefined) {
    dagOpts.sourceEval = options.sourceEval;
  }
  if (options.timing !== undefined) {
    dagOpts.timing = options.timing;
  }
  const { engine, geoNode } = IngestDag.build(services, dagOpts);

  const allRejects: RejectCapture.Type[] = [];
  const allSampleRecords: GeoSegmentMetrics.SampleRecordsType = [];
  const metrics: GeoSegmentMetrics.FoldAccumulatorType = {};

  // Global campaign accumulators merged across all per-file ingest cycles.
  // Campaign spend (ad platform) and click distribution (affiliate platform)
  // arrive in different files; the cross-file join is performed here after all
  // files are merged, then SpendAttribution computes per-cell attributed spend.
  const globalCampaignAcc: GeoSegmentMetrics.CampaignAccumulatorsType = {
    'campaignCellClicks': {},
    'campaignSpend': {}
  };

  const executeOpts: ExecuteOptionsType | undefined =
    options.signal !== undefined ? { 'signal': options.signal } : undefined;

  const sourceCount = options.sources.length;
  const perSourceResults: Awaited<ReturnType<typeof runSourceIngest>>[] = [];

  const runSourceIngest = async (source: SourcePayload.Type, sourceIndex: number): Promise<{
    'campaignAccumulators': GeoSegmentMetrics.CampaignAccumulatorsType;
    'dateWindow': { 'end': number | null; 'start': number | null } | null;
    'geoSegments': GeoSegmentMetrics.FoldAccumulatorType;
    'rejects': RejectCapture.Type[];
    'sampleRecords': GeoSegmentMetrics.SampleRecordsType;
  }> => {
    options.logger?.debug(Log.entry({
      'component': 'run-ingest',
      'context': { 'source': source.fileId, 'sourceIndex': sourceIndex },
      'message': `ingest source ${source.fileId ?? '?'} start`,
      'operation': 'source'
    }));

    let result: ExecutionResultType<IngestUploadState>;

    // Opt-in pre-parse: the stateless parse-prefix runs via ParallelUploadParser
    // (pooled sub-worker when available, else inline) before the DAG runs, and
    // the DAG entrypoint skips straight to the stateful scatter/normalize phase.
    // Default (parseInWorker unset/false): unchanged single-threaded `ingest-upload`.
    const dagName = options.parseInWorker === true ? 'ingest-upload-from-parsed' : 'ingest-upload';
    const buildFreshUploadState = async (): Promise<IngestUploadState> => {
      const uploadState = new IngestUploadState();
      uploadState.payload = source;
      if (options.parseInWorker === true) {
        const parsed = await ParallelUploadParser.parse(source);
        uploadState.detectedCompression = parsed.detectedCompression;
        uploadState.detectedContentType = parsed.detectedContentType;
        uploadState.parsedRows = parsed.parsedRows;
        uploadState.rejects = parsed.rejects;
      }
      return uploadState;
    };

    if (options.checkpointStore !== undefined) {
      const runId = source.fileId;
      const ckpt = await Checkpoint.recall(options.checkpointStore, runId);
      if (ckpt !== null) {
        const recalled = ckpt.restoreState(
          CheckpointRestoreAdapter.wrap((snap) => {
            const state = new IngestUploadState();
            state.applySnapshot(snap);
            return state;
          })
        );
        // Re-inject the live blob — Blob is excluded from snapshots.
        recalled.state.payload = source;
        if (source.source instanceof Blob) {
          recalled.state.resolvedBlob = source.source;
        }
        result = await engine.resume(recalled.dagName, recalled.state, recalled.cursor, executeOpts);
      } else {
        const uploadState = await buildFreshUploadState();
        result = await engine.execute(dagName, uploadState, executeOpts);
      }

      // Save checkpoint on interruption; delete on completion.
      if (result.cursor !== null) {
        const savedCkpt = await Checkpoint.capture(dagName, result);
        await savedCkpt.persist(options.checkpointStore, runId);
      } else {
        await options.checkpointStore.delete(runId);
      }
    } else {
      const uploadState = await buildFreshUploadState();
      result = await engine.execute(dagName, uploadState, executeOpts);
    }

    const dateWindow = result.state.dateWindow.start === null && result.state.dateWindow.end === null
      ? null
      : { ...result.state.dateWindow };
    return {
      'campaignAccumulators': result.state.campaignAccumulators,
      'dateWindow': dateWindow,
      'geoSegments': result.state.geoSegments,
      'rejects': result.state.rejects,
      'sampleRecords': result.state.sampleRecords
    };
  };

  const mergeBound = (
    currentValue: number | null,
    nextValue: number | null,
    combine: (a: number, b: number) => number
  ): number | null => {
    if (currentValue === null) {
      return nextValue;
    }
    if (nextValue === null) {
      return currentValue;
    }
    return combine(currentValue, nextValue);
  };

  const mergeDateWindow = (
    current: { 'end': number | null; 'start': number | null } | null,
    next: { 'end': number | null; 'start': number | null } | null
  ): { 'end': number | null; 'start': number | null } | null => {
    if (next === null) {
      return current;
    }
    if (current === null) {
      return { ...next };
    }
    const merged = {
      'end': mergeBound(current.end, next.end, Math.max),
      'start': mergeBound(current.start, next.start, Math.min)
    };
    return merged.start === null && merged.end === null ? null : merged;
  };

  let mergedDateWindow: { 'end': number | null; 'start': number | null } | null = null;
  let nextSourceIndex = 0;
  const workers = Array.from({ 'length': Math.min(MAX_CONCURRENT_SOURCE_INGEST, Math.max(1, sourceCount)) }, async () => {
    while (nextSourceIndex < sourceCount) {
      const sourceIndex = nextSourceIndex;
      nextSourceIndex += 1;
      const source = options.sources[sourceIndex];
      if (source === undefined) {
        continue;
      }
      perSourceResults[sourceIndex] = await runSourceIngest(source, sourceIndex);
    }
  });

  await Promise.all(workers);

  for (const sourceResult of perSourceResults) {
    mergedDateWindow = mergeDateWindow(mergedDateWindow, sourceResult.dateWindow);

    // Collect parse-level rejects from this file.
    for (const reject of sourceResult.rejects) {
      allRejects.push(reject);
    }

    // Merge the per-file sample ring into the cross-file ring (capped).
    allSampleRecords.push(...sourceResult.sampleRecords);
    const overflow = allSampleRecords.length - config.recordClamp;
    if (overflow > 0) {
      allSampleRecords.splice(0, overflow);
    }

    // Merge the per-file geo-segment fold accumulator into the global one.
    const fileMetrics = sourceResult.geoSegments;
    for (const key of Object.keys(fileMetrics)) {
      const bucket = fileMetrics[key];
      if (bucket === undefined) {
        continue;
      }
      const existing = metrics[key];
      if (existing === undefined) {
        metrics[key] = { ...bucket, 'sampleIris': [...bucket.sampleIris], 'sourceRows': [...(bucket.sourceRows ?? [])] };
      } else {
        existing.sourceRows ??= [];
        existing.counters.approvedCount += bucket.counters.approvedCount;
        existing.counters.clickCount += bucket.counters.clickCount;
        existing.counters.leadCount += bucket.counters.leadCount;
        existing.counters.postbackCount += bucket.counters.postbackCount;
        existing.counters.rejectedCount += bucket.counters.rejectedCount;
        existing.counters.spend += bucket.counters.spend;
        existing.counters.totalCount += bucket.counters.totalCount;
        const remaining = 20 - existing.sampleIris.length;
        if (remaining > 0) {
          existing.sampleIris.push(...bucket.sampleIris.slice(0, remaining));
        }
        const sourceRowRemaining = 20 - existing.sourceRows.length;
        if (sourceRowRemaining > 0) {
          existing.sourceRows.push(...(bucket.sourceRows ?? []).slice(0, sourceRowRemaining));
        }
        existing.updatedAt = Math.max(existing.updatedAt, bucket.updatedAt);
      }
    }

    // Merge per-file campaign accumulators into the global maps.
    // campaign spend (ad platform files) and click distribution (affiliate
    // platform files) arrive in separate files; the cross-file join is
    // deferred to the post-merge attribution pass below.
    SpendAttribution.mergeAccumulators(globalCampaignAcc, sourceResult.campaignAccumulators);
  }

  // ── Post-merge spend attribution ─────────────────────────────────────────────
  // Now that all files are merged, run SpendAttribution once on the combined
  // campaign accumulators. Campaign spend (from Google/Meta spend_fact files)
  // and click distribution (from Everflow/Redtrack click_fact files) are now
  // in the same globalCampaignAcc map, enabling the cross-platform join.
  const campaignTotalClicks = SpendAttribution.buildCampaignTotalClicks(globalCampaignAcc);
  for (const [bucketKey, bucket] of Object.entries(metrics)) {
    const attributedSpend = SpendAttribution.attributeWithTotals(globalCampaignAcc, campaignTotalClicks, bucketKey);
    bucket.attributedSpend = attributedSpend > 0 ? attributedSpend : null;
    if (attributedSpend > 0) {
      // Re-derive through the shared BucketScore path so the score baked into
      // bucket.metrics matches every downstream re-derivation (worker re-tune).
      bucket.metrics = BucketScore.derive(bucket, {
        'signals': ConfigEntity.CONFIG_DEFAULTS.signals,
        'sourceEval': ConfigEntity.CONFIG_DEFAULTS.sourceEval,
        'tierThresholds': TrafficQuality.DEFAULT_THRESHOLDS
      });
    }
  }

  // Emit geo enrichment summary — single line covering all processed sources.
  geoNode.logSummary();

  // Persist all parse-level rejects collected across all files to the dead-letter graph.
  await RejectsGraph.write(allRejects, services.graphStore);

  return {
    'campaignAccumulators': globalCampaignAcc,
    'dateWindow': mergedDateWindow,
    'graphStore': services.graphStore,
    'metrics': metrics,
    'rejects': allRejects,
    'sampleRecords': allSampleRecords
  };
}
