/**
 * WorkerStateType — the STATE-bucket fields extracted from worker.ts's 61
 * module-level free variables (Wave 0 FSM scaffold, sprout-only — worker.ts's
 * live `addEventListener('message', ...)` if-chain is untouched and remains
 * the only path real traffic takes).
 *
 * ## Categorization
 *
 * Every module-level variable in worker.ts (`workerContext` through
 * `VIEWPORT_RECORD_DATE_FIELD`) was sorted into exactly one bucket, mirroring
 * how `AppStateType` is pure data while `AppRuntime`'s private fields hold
 * service/infra instances (`src/app/machine/AppStateType.ts` /
 * `src/app/runtime/AppRuntime.ts`).
 *
 * STATE (plain, spreadable data — a field on this type):
 *   activeCampaignRuntimeState, activeConfig, activeConfigVersion,
 *   activeLlmConfig, activeLoadedDateWindow, activePendingUploads,
 *   activePipelineRuns*, activePocketRuntimeState, activeSampleRuntimeState,
 *   activeVectorCollectionReady, aggregateDeltaCache, anomaliesCache,
 *   arcAssociationCache, autoExperimentReplayCache, autoInsightReplayCache,
 *   dataGapsCache, ingestGeneration, lastDrilldownQuery, lastTimelineQuery,
 *   myrmSkillVectors, persistenceMetricsJsonCache, persistenceSampleJsonCache,
 *   pocketSemanticIndexVersion, profitDiscoveryVersion
 *   (24 fields; * `activePipelineRuns` is flagged ambiguous below.)
 *
 * CONSTANT (never mutated at runtime — stays a module-level `const`/lookup
 * table in worker.ts, not represented here):
 *   DIRECT_QUERY_SNAPSHOT_RETRY_LIMIT, GH_ALPHABET, GH_CHAR_MAP, IS_BROWSER,
 *   MAX_CONCURRENT_FINALIZE_TASKS, MAX_CONCURRENT_LOAD_TASKS,
 *   POCKET_SEMANTIC_EMBED_BATCH_SIZE, REQUIRED_GRAPH_KEYS_BY_TYPE,
 *   VIEWPORT_RECORD_DATE_FIELD, VIEWPORT_RECORD_DECODE_BATCH_SIZE,
 *   VIEWPORT_RECORD_REQUEST_CACHE_MAX, VIEWPORT_RECORD_REQUEST_TTL_MS,
 *   WORKER_LEVEL_NAME
 *   (13 constants.)
 *
 * SERVICE/INFRA (imperative objects — constructor-injected dependencies of
 * `WorkerRuntime`, never fields on this type):
 *   activeContainer, campaignStateLock, containerLifecycleLock,
 *   diagnosticsQueue, graphSyncQueue, ingestFinalizeQueue, ingestLoadQueue,
 *   keywordIndex, logger, myrmGraph, myrmStore, persistenceStore,
 *   persistQueue, pipelineDrainResolvers, pocketStateLock, registry,
 *   sampleStateLock, semanticSyncQueue, vectorMutationLock, workerContext,
 *   activeGraphRuntimeState†, activeSemanticRuntimeState†, mapQueryIndexCache†,
 *   queryStateSnapshotCache†
 *   (24 fields; † these four are cache containers that embed a live class
 *   instance or an in-flight Promise, not plain spreadable data — see
 *   "Ambiguous" below.)
 *
 * 24 + 13 + 24 = 61.
 *
 * ## Ambiguous — flagged for the next wave
 *
 * - `activeGraphRuntimeState` / `activeSemanticRuntimeState`: each bundles a
 *   plain `version` counter (STATE-shaped) with a `detached*Cache` sub-object
 *   whose `promise` field is a live in-flight `Promise` — an execution
 *   artifact, not data. `activeSemanticRuntimeState` additionally carries
 *   `keywordIndexJsonCache`, which IS plain data. Both are placed in
 *   SERVICE/INFRA wholesale for this wave because the Promise-bearing
 *   sub-cache dominates the shape; a later wave should split `version` (→
 *   STATE) and `keywordIndexJsonCache` (→ STATE) from the two Promise-bearing
 *   sub-caches (→ WorkerRuntime private fields).
 * - `mapQueryIndexCache` / `queryStateSnapshotCache`: memoization caches keyed
 *   by version numbers, but the cached value itself is either a
 *   `MapQueryIndex` class instance (query methods, not plain data) or a
 *   `Promise` — same reasoning as above, placed in SERVICE/INFRA.
 * - `activePipelineRuns`: a plain `number`, structurally STATE, but it exists
 *   solely to gate `waitForPipelineRunsToDrain()`-style async control flow
 *   alongside `pipelineDrainResolvers` (an array of Promise-resolver
 *   closures, unambiguously SERVICE/INFRA). Kept as STATE here since it is
 *   itself plain data; a later wave should confirm a reducer ever actually
 *   needs to branch on it — if not, it may belong beside
 *   `pipelineDrainResolvers` as runtime-only concurrency bookkeeping instead.
 *
 * `variant` below is a scaffold addition, not one of the 61 — required by
 * `StateMachine`'s `{ readonly 'variant': string }` constraint
 * (`@studnicky/fsm`). worker.ts has no existing lifecycle-phase concept at
 * the module level (ingest phases are per-upload, not global), so this is a
 * single-literal placeholder pending a real worker-lifecycle variant model in
 * a later wave.
 *
 * @module
 */

import type { Protocol } from '../../app/worker/protocol.js';
import type { SourcePayload } from '../../dags/state/SourcePayload.js';
import type { LlmWorkerConfigType } from '../../llm/providers/ProviderId.js';
import type { MyrmSkillIndex } from '../../myrm/MyrmSkillIndex.js';
import type { ConfigEntity } from '../../schemas/config/ConfigEntity.js';
import type { AggregateDeltaCacheType } from '../AggregateDeltaCacheType.js';
import type { AnomaliesCacheType } from '../AnomaliesCacheType.js';
import type { ArcAssociationCacheType } from '../ArcAssociationCacheType.js';
import type { CampaignRuntimeStateType } from '../CampaignRuntimeStateType.js';
import type { DataGapsCacheType } from '../DataGapsCacheType.js';
import type { LoadedDateWindowType } from '../LoadedDateWindowType.js';
import type { PersistenceMetricsJsonCacheType } from '../PersistenceMetricsJsonCacheType.js';
import type { PersistenceSampleJsonCacheType } from '../PersistenceSampleJsonCacheType.js';
import type { PocketRuntimeStateType } from '../PocketRuntimeStateType.js';
import type { SampleRuntimeStateType } from '../SampleRuntimeStateType.js';

export type WorkerStateType = {
  'activeCampaignRuntimeState': CampaignRuntimeStateType;
  'activeConfig': ConfigEntity.Type;
  'activeConfigVersion': number;
  'activeLlmConfig': LlmWorkerConfigType | null;
  'activeLoadedDateWindow': LoadedDateWindowType;
  'activePendingUploads': Map<string, { 'file': File; 'generation': number; 'source': SourcePayload.Type }>;
  /** See "Ambiguous" above — plain counter, but tightly coupled to async pipeline-drain control flow. */
  'activePipelineRuns': number;
  'activePocketRuntimeState': PocketRuntimeStateType;
  'activeSampleRuntimeState': SampleRuntimeStateType;
  'activeVectorCollectionReady': boolean;
  'aggregateDeltaCache': AggregateDeltaCacheType | null;
  'anomaliesCache': AnomaliesCacheType | null;
  'arcAssociationCache': ArcAssociationCacheType | null;
  'autoExperimentReplayCache': { 'metricsVersion': number; 'sampleVersion': number } | null;
  'autoInsightReplayCache': { 'graphVersion': number } | null;
  'dataGapsCache': DataGapsCacheType | null;
  'ingestGeneration': number;
  'lastDrilldownQuery': Protocol.DrilldownQueryMsgType | null;
  'lastTimelineQuery': Protocol.TimelineQueryMsgType | null;
  'myrmSkillVectors': { 'indexHash': string; 'vectors': MyrmSkillIndex.DocumentVectorType[] } | null;
  'persistenceMetricsJsonCache': PersistenceMetricsJsonCacheType | null;
  'persistenceSampleJsonCache': PersistenceSampleJsonCacheType | null;
  'pocketSemanticIndexVersion': number;
  'profitDiscoveryVersion': number;
  /** Scaffold-only placeholder — see module doc. */
  'variant': 'active';
};
