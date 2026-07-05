/**
 * staged-reify-embed.test.ts — Parameterized scenario×batchSize loop.
 *
 * Runs the staged reify+embed pipeline over a 3×3 cross-product of ingest
 * scenarios (seed / count / platform subset) and batch sizes (100, 500, 2000).
 * Asserts per-(scenario, batchSize) invariants:
 *   (a) Reify+embed completes; 0 < vectorCount ≤ recordCount.
 *   (b) No N+1: addTriples calls ≤ ⌈records/batchSize⌉ × GRAPH_WRITES_PER_BATCH
 *       AND addTriples calls < record count  (proving batching scales with
 *       batches, not individual records).
 *   (c) Planted rotten-subid finding detectable in fold metrics.
 *   (d) Data and provenance named graphs populated in the graph store.
 *   (e) Progress callbacks fired at least once per stage.
 *
 * Instrumentation: a transparent Proxy<TieredGraphStore> wraps the REAL store.
 * Every addTriples call is counted then forwarded to the real implementation —
 * no behaviour is replaced.
 *
 * Run: npx tsx --test tests/unit/staged-reify-embed.test.ts
 */

import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { bytesBlobPart } from '../support/bytesBlobPart.js';

import type { DagServices } from '../../src/dags/services/DagServices.js';
import type { SourcePayload } from '../../src/dags/state/SourcePayload.js';
import type { PlatformId } from '../../src/generators/types/PlatformId.js';

import { Generators } from '../../src/generators/index.js';
import { TieredGraphStore } from '../../src/graph/TieredGraphStore.js';
import { EmbedStage } from '../../src/orchestration/EmbedStage.js';
import { ReifyStage } from '../../src/orchestration/ReifyStage.js';
import { runIngest } from '../../src/orchestration/runIngest.js';
import { Services } from '../../src/orchestration/Services.js';
import { StageConfig } from '../../src/orchestration/StageConfig.js';

// ── Constants ─────────────────────────────────────────────────────────────────

/**
 * Max addTriples writes expected per batch.
 * ReifyStage writes to data graph + provenance graph per batch → 2 calls/batch.
 * Invariant: addTriplesCallCount ≤ ⌈records / batchSize⌉ × GRAPH_WRITES_PER_BATCH.
 */
const GRAPH_WRITES_PER_BATCH = 2;

// ── Parameter dimensions ──────────────────────────────────────────────────────

/** Batch sizes under test — proves the no-N+1 invariant holds at every scale. */
const BATCH_SIZES: readonly number[] = [100, 500, 2000];

// Platform IDs come from the REAL Generators.listPlatforms() — no hard-coding.
const ALL_PLATFORM_IDS = Generators.listPlatforms().map((p) => p.id);

// ── Scenario definitions ──────────────────────────────────────────────────────

type ScenarioType = {
  readonly count: number;
  readonly label: string;
  readonly platforms: readonly PlatformId.Type[];
  readonly recordClamp: number;
  readonly seed: number;
};

/**
 * Three scenarios spanning small, medium, and large ingest volumes with
 * disjoint-ish platform subsets drawn from Generators.listPlatforms().
 *
 * Platforms in registration order (alphabetical):
 *   [0] cake   [1] everflow  [2] google     [3] highlevel
 *   [4] hubspot [5] klaviyo  [6] mailchimp  [7] meta
 *   [8] redtrack [9] taboola [10] tiktok   [11] tune
 */
const SCENARIOS: readonly ScenarioType[] = [
  {
    count: 200,
    label: 'seed=42 count=200 platforms=first-4',
    // Indices 0–3: cake, everflow, google, highlevel.
    platforms: ALL_PLATFORM_IDS.slice(0, 4),
    recordClamp: 2_000,
    seed: 42
  },
  {
    count: 350,
    label: 'seed=99 count=350 platforms=mid-5',
    // Indices 4–8: hubspot, klaviyo, mailchimp, meta, redtrack.
    // Includes meta → lying-campaign finding is in scope.
    platforms: ALL_PLATFORM_IDS.slice(4, 9),
    recordClamp: 3_000,
    seed: 99
  },
  {
    count: 500,
    label: 'seed=1337 count=500 platforms=all',
    platforms: ALL_PLATFORM_IDS,
    recordClamp: 8_000,
    seed: 1337
  }
];

// ── Test suite ────────────────────────────────────────────────────────────────

describe('staged reify+embed — parameterized scenario×batchSize loop', () => {

  for (const scenario of SCENARIOS) {
    for (const batchSize of BATCH_SIZES) {

      const testLabel = `${scenario.label} | batchSize=${batchSize}`;

      test(testLabel, async () => {

        // ── Generate bundle for this scenario ─────────────────────────────────

        const bundle = await Generators.generateBundle({
          'options': { 'count': scenario.count, 'seed': scenario.seed },
          'platforms': scenario.platforms
        });

        const sources: SourcePayload.Type[] = bundle.map((exp) => ({
          'fileId': `${exp.platform}-s${scenario.seed}-c${scenario.count}-b${batchSize}`,
          'fileName': exp.filename,
          'formatHint': exp.format as SourcePayload.FormatHintType,
          'mimeType': exp.mimeType.length > 0 ? exp.mimeType : null,
          'sizeBytes': exp.bytes.byteLength,
          'source': new Blob([bytesBlobPart(exp.bytes)]),
          'uploadedAt': Date.now()
        }));

        // ── Transparent instrumentation (Proxy over real TieredGraphStore) ────
        //
        // The Proxy wraps a real TieredGraphStore.  The `addTriples` trap counts
        // invocations then IMMEDIATELY delegates to `realAddTriples` — the bound
        // method on the real store — so all graph state lives in the real store.
        // Every other property access falls through via Reflect.get unchanged.
        // This is pass-through instrumentation, not a fake or stub.

        const realStore = TieredGraphStore.oneTier();
        let addTriplesCallCount = 0;
        const realAddTriples = realStore.addTriples.bind(realStore);

        const instrumentedStore = new Proxy(realStore, {
          get(target, prop, receiver) {
            if (prop === 'addTriples') {
              return (...args: Parameters<typeof realAddTriples>) => {
                addTriplesCallCount++;
                return realAddTriples(...args);
              };
            }
            return Reflect.get(target, prop, receiver);
          }
        });

        // Build a complete services bag, replacing only graphStore with the
        // instrumented proxy.  All other services (vecStore, embedder, etc.)
        // come from Services.build().
        const baseServices = Services.build();
        const services: DagServices.Interface = { ...baseServices, 'graphStore': instrumentedStore };

        const stageConfig = StageConfig.resolve({
          'overrides': { 'batchSize': batchSize, 'recordClamp': scenario.recordClamp }
        });

        // ── LOAD stage (graph=false — must produce zero addTriples calls) ─────

        const { metrics, sampleRecords } = await runIngest({
          'graph': false,
          'services': services,
          'sources': sources,
          'stageConfig': stageConfig
        });

        assert.ok(Object.keys(metrics).length > 0, 'load stage must produce metric buckets');
        assert.ok(sampleRecords.length > 0, 'sampleRecords must be non-empty after load');
        assert.strictEqual(addTriplesCallCount, 0, 'load-only stage must not call addTriples');
        addTriplesCallCount = 0;

        // ── REIFY stage ────────────────────────────────────────────────────────

        const progressReify: number[] = [];
        const reifyResult = await ReifyStage.run({
          'batchSize': batchSize,
          'onProgress': ({ 'processed': p }) => { progressReify.push(p); },
          'records': sampleRecords,
          'services': services
        });

        // ── EMBED stage ────────────────────────────────────────────────────────

        const progressEmbed: number[] = [];
        const embedResult = await EmbedStage.run({
          'batchSize': batchSize,
          'onProgress': ({ 'processed': p }) => { progressEmbed.push(p); },
          'records': sampleRecords,
          'services': services
        });

        // ── Derived invariant bounds ───────────────────────────────────────────

        const recordCount = sampleRecords.length;
        const expectedBatches = Math.ceil(recordCount / batchSize);
        // Invariant formula: addTriplesCallCount ≤ ⌈records/batchSize⌉ × GRAPH_WRITES_PER_BATCH
        const maxExpectedCalls = expectedBatches * GRAPH_WRITES_PER_BATCH;

        console.log(
          `  [${testLabel}]\n` +
          `  records=${recordCount} entities=${reifyResult.entityCount} ` +
          `quads=${reifyResult.quadCount} vectors=${embedResult.vectorCount}\n` +
          `  addTriples calls=${addTriplesCallCount} ` +
          `max=${maxExpectedCalls} (⌈${recordCount}/${batchSize}⌉×${GRAPH_WRITES_PER_BATCH}=${expectedBatches}×${GRAPH_WRITES_PER_BATCH})`
        );

        // (a) Completion + vector bounds.
        // EmbedStage processes all sampleRecords; unique vectors ≤ record count
        // (deduplication by IRI hash may reduce the count further).
        assert.ok(embedResult.vectorCount > 0, 'EmbedStage must upsert at least one vector');
        assert.ok(
          embedResult.vectorCount <= recordCount,
          `vectorCount (${embedResult.vectorCount}) must be ≤ record count (${recordCount})`
        );

        // (b) No N+1 — addTriples scales with batches, not records.
        // This invariant must hold for EVERY batchSize: small batches produce more
        // (but bounded) calls; large batches coalesce down to fewer calls.
        assert.ok(
          addTriplesCallCount <= maxExpectedCalls,
          `addTriples calls (${addTriplesCallCount}) must be ≤ ` +
          `⌈${recordCount}/${batchSize}⌉×${GRAPH_WRITES_PER_BATCH}=${maxExpectedCalls} (batched)`
        );
        assert.ok(
          addTriplesCallCount < recordCount,
          `addTriples calls (${addTriplesCallCount}) must be < record count (${recordCount}) — no N+1`
        );

        // (c) Planted rotten-subid finding detectable in fold metrics.
        //     The Scenario plants a rotten publisher subid (≈25% of clicks) whose
        //     rejectedCount exceeds approvedCount across all platforms with click data.
        const rottenBucket = Object.values(metrics).find(
          (b) => b.counters.rejectedCount > b.counters.approvedCount && b.counters.totalCount > 0
        );
        assert.ok(rottenBucket !== undefined, 'rotten-subid finding must be detectable in fold metrics');

        // (d) Data and provenance named graphs populated.
        const nquads = await instrumentedStore.serializeHotToNQuads();
        assert.ok(nquads.includes('urn:leadography:graph:data'), 'data named graph must have quads');
        assert.ok(nquads.includes('urn:leadography:graph:provenance'), 'provenance named graph must have quads');

        // (e) Progress callbacks fired at least once per stage.
        assert.ok(progressReify.length > 0, 'reify stage must fire onProgress at least once');
        assert.ok(progressEmbed.length > 0, 'embed stage must fire onProgress at least once');
      });

    }
  }
});
