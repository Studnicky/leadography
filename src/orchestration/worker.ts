/**
 * worker — Web Worker entry for the ingest pipeline (browser-only).
 *
 * Listens for messages from the UI, runs the pipeline, and posts back
 * `aggregate:delta`, `reject:row`, `query:result`, `semantic:result`,
 * `insight:result`, `insight:catalog`, `cleared`, and `prepare:phase` messages.
 *
 * ## Service lifecycle (Wave 4 prepare-phases)
 *
 * `activeContainer` is a `ServiceContainer` that builds services in three
 * explicit phases, deferred until each phase is actually needed:
 *
 *   prepare:load  → load stage (geo, time, scoring, adapters, coinsort)
 *   prepare:reify → reify stage (TieredGraphStore + Comunica; first heavy import)
 *   prepare:embed → embed stage (InMemoryVecStore + embedder; WASM load)
 *
 * Prepare events are only emitted the first time a phase is set up. The
 * container is idempotent — subsequent uploads skip prepare and go straight
 * to the work stage. `disposeAll()` is called on `clear`.
 *
 * Graph and vector stores are kept alive after their phases because drilldown
 * queries (Query.handle) and semantic search (SemanticQuery.handle) need them.
 *
 * ## Wave 2 accumulation behaviour
 *
 * `activeContainer`, `activePocketRuntimeState`, `keywordIndex`, and `registry` persist
 * across uploads so re-uploads ACCUMULATE into the same graph.
 * `Clear.handle` fully resets all persistent state.
 *
 * @module
 */

import type { CheckpointStoreInterface } from '@studnicky/dagonizer/contracts';
import type { LlmClientInterface } from '@studnicky/dagonizer/patterns';
import type { QuadInterface } from '@studnicky/json-tology/interfaces';
import type { RdfTripleType } from '../graph/types/RdfTripleType.js';

import { FunctionTransport, Logger, safeStringify } from '@studnicky/logger';
import { CircuitBreaker } from '@studnicky/resilience';
import MiniSearch from 'minisearch';
import { DataFactory, type Quad, Store } from 'n3';

import type { Protocol } from '../app/worker/protocol.js';
import type { DagServices } from '../dags/services/DagServices.js';
import type { GeoSegmentMetrics } from '../dags/state/GeoSegmentMetrics.js';
import type { RejectCapture } from '../dags/state/RejectCapture.js';
import type { SourcePayload } from '../dags/state/SourcePayload.js';
import type { DataRecordType, DrillDownAnalysisType, GroupNodeType } from '../drilldown/types/index.js';
import type { LlmWorkerConfigType } from '../llm/providers/ProviderId.js';
import type { DataGap } from '../schemas/analysis/DataGap.js';
import type { TrafficJoinRecord } from '../schemas/analysis/TrafficJoinRecord.js';
import type { PersistenceStoreInterface } from './persistence/PersistenceStoreInterface.js';
import type { SnapshotMetadataType } from './persistence/WorkerPersistence.js';

import { ProfitActions } from '../app/ops/ProfitActions.js';
import { AnomalyDetector } from '../alerts/AnomalyDetector.js';
import { DrillDown } from '../drilldown/modules/DrillDown.js';
import { filterEngine } from '../drilldown/modules/rules/filterEngine.js';
import { CreativeAngleCorrelator } from '../experiments/CreativeAngleCorrelator.js';
import { HoldoutSuggester } from '../experiments/HoldoutSuggester.js';
import { LandingPageDiff } from '../experiments/LandingPageDiff.js';
import { CountryCentroid } from '../geo/CountryCentroid.js';
import { RejectsGraph } from '../graph/RejectsGraph.js';
import { TieredGraphStore } from '../graph/TieredGraphStore.js';
import { Insights } from '../insights/Insights.js';
import { NoopLlmClient } from '../llm/NoopLlmClient.js';
import { ProviderInstantiator } from '../llm/providers/ProviderInstantiator.js';
import { ResilientLlmClient } from '../llm/ResilientLlmClient.js';
import { MyrmSkillIndex } from '../myrm/MyrmSkillIndex.js';
import { DrilldownSignalMetrics } from '../nodes/score/DrilldownSignalMetrics.js';
import { ScoreRecordDeltas } from '../nodes/score/ScoreRecordDeltas.js';
import { CanonicalDateField } from '../interfaces/CanonicalDateField.js';
import { EntitySchemaByType } from '../ontology/EntitySchemaByType.js';
import { LeadographyIris } from '../ontology/LeadographyIris.js';
import { LeadographyRegistry } from '../ontology/LeadographyRegistry.js';
import { RequiredKeysByType } from '../ontology/RequiredKeysByType.js';
import { TrafficJoinProjector } from '../schemas/analysis/TrafficJoinProjector.js';
import { ConfigEntity } from '../schemas/config/ConfigEntity.js';
import { BucketScore } from '../scoring/BucketScore.js';
import { SpendAttribution } from '../scoring/SpendAttribution.js';
import { EntityCandidateIndex } from '../semantic/EntityCandidateIndex.js';
import { HybridSearch } from '../semantic/HybridSearch.js';
import { InMemoryVecStore } from '../semantic/InMemoryVecStore.js';
import { SqliteVecStore } from '../semantic/SqliteVecStore.js';
import type { EmbeddedItemType } from '../semantic/types/EmbeddedItemType.js';
import type { VecStoreSnapshotType } from '../semantic/types/VecStoreSnapshotType.js';
import type { VectorStoreInterface } from '../semantic/types/VectorStoreInterface.js';
import { openCheckpointStore } from './checkpoint/openCheckpointStore.js';
import { ArcAssociationIndex } from './ArcAssociationIndex.js';
import { ComposeSparqlHandler } from './ComposeSparqlHandler.js';
import { ComputeDataGaps } from './computeDataGaps.js';
import { CorefStage } from './CorefStage.js';
import { DrilldownQuery } from './DrilldownQuery.js';
import { EmbedStage } from './EmbedStage.js';
import { GraphQuery } from './GraphQuery.js';
import { InducedAdapter } from './InducedAdapter.js';
import { InductionPass } from './inductionPass.js';
import { LineageQuery } from './lineageQuery.js';
import { Log } from './Log.js';
import { MapQueryIndex } from './MapQueryIndex.js';
import { IndexedDbPersistenceStore } from './persistence/IndexedDbPersistenceStore.js';
import { InMemoryPersistenceStore } from './persistence/InMemoryPersistenceStore.js';
import { ParallelCampaignCommitPlanner } from './ParallelCampaignCommitPlanner.js';
import { ParallelFinalizeDeriver } from './ParallelFinalizeDeriver.js';
import { ParallelPocketRescorer } from './ParallelPocketRescorer.js';
import { WorkerPersistence } from './persistence/WorkerPersistence.js';
import { postRejectRows } from './postRejectRows.js';
import { QueryGraphHandler } from './QueryGraphHandler.js';
import { RecordRegistry } from './RecordRegistry.js';
import { ReifyStage } from './ReifyStage.js';
import { RejectsQuery } from './rejectsQuery.js';
import { RetryBudget } from './RetryBudget.js';
import { runIngest } from './runIngest.js';
import { SampleDetect } from './sampleDetect.js';
import { ServiceContainer } from './ServiceContainer.js';
import { StageConfig } from './StageConfig.js';
import { TimelineQuery } from './timelineQuery.js';
import { WindowedPocketsQuery } from './windowedPocketsQuery.js';

// ── Worker global type (no dom lib; declare minimal surface used here) ───────

type WorkerContextType = {
  addEventListener(type: 'message', handler: (event: MessageEvent) => void): void;
  postMessage(msg: unknown): void;
};

const workerContext = globalThis as unknown as WorkerContextType;

// ── Headless-mode detection ───────────────────────────────────────────────────
// True when running inside a real browser context (main thread or Web Worker),
// where indexedDB is available on the global scope. False in Node.js / headless
// test environments, which use StubEmbedder instead of TransformersEmbedder.
const IS_BROWSER = 'indexedDB' in globalThis;

// ── Module-level shared logger ────────────────────────────────────────────────
// A single FunctionTransport forwards every record to the main thread as a
// `log` message. The main thread is the sole output point — there is no
// in-worker ConsoleTransport so each line appears exactly once.
//
// Logger level is 'trace' so all records (including trace-level per-node spans
// from PipelineObserver) reach the transport; the main thread applies its own
// configurable threshold (default: info).

// Numeric LogLevel → level name string (LogLevel values: 0=trace…4=error).
const WORKER_LEVEL_NAME: Readonly<Partial<Record<number, string>>> = {
  '0': 'trace', '1': 'debug', '2': 'info', '3': 'warn', '4': 'error'
};

const logger = Logger.create({
  'level': 'trace',
  'transports': [
    FunctionTransport.create((record) => {
      workerContext.postMessage({ 'level': WORKER_LEVEL_NAME[record.level] ?? 'info', 'line': safeStringify(record), 'type': 'log' });
    })
  ]
});

// Boot breadcrumb: fires at worker module-load time. If this never reaches the
// main thread, the worker module itself failed to load/execute.
logger.info(Log.entry({ 'component': 'worker', 'message': 'worker module loaded' }));

// ── Geohash-4 decoder ────────────────────────────────────────────────────────

const GH_ALPHABET = '0123456789bcdefghjkmnpqrstuvwxyz';
const GH_CHAR_MAP: Record<string, number> = {};
for (let i = 0; i < GH_ALPHABET.length; i++) {
  const ch = GH_ALPHABET[i];
  if (ch !== undefined) {
    GH_CHAR_MAP[ch] = i;
  }
}

// ── CSV sample parser for schema induction ────────────────────────────────────

class SampleCsv {
  static parse(text: string, maxRows: number): Record<string, string>[] {
    const lines = text.split(/\r?\n/);
    if (lines.length < 2) { return []; }
    const headers = (lines[0] ?? '').split(',').map(h => { const result = h.trim().replace(/^"|"$/g, ''); return result; });
    const rows: Record<string, string>[] = [];
    for (let i = 1; i < lines.length && rows.length < maxRows; i++) {
      const line = lines[i] ?? '';
      if (line.trim().length === 0) { continue; }
      const values = line.split(',').map(v => { const result = v.trim().replace(/^"|"$/g, ''); return result; });
      const row: Record<string, string> = {};
      for (let j = 0; j < headers.length; j++) {
        const key = headers[j];
        if (key !== undefined && key.length > 0) {
          row[key] = values[j] ?? '';
        }
      }
      rows.push(row);
    }
    return rows;
  }
}

class Geohash3 {
  // Precision-3 geohash: 3 chars × 5 bits = 15 bits total.
  // Lon bits occupy even positions (MSB-first): 14, 12, 10, 8, 6, 4, 2, 0 → 8 bits.
  // Lat bits occupy odd positions:              13, 11,  9, 7, 5, 3, 1    → 7 bits.
  // Cell center: lng = −180 + (lonInt + 0.5) × (360/256)
  //              lat =  −90 + (latInt + 0.5) × (180/128)
  static decode(gh: string): { 'lat': number; 'lng': number } | null {
    if (gh.length !== 3) { return null; }
    let bits = 0;
    for (let i = 0; i < 3; i++) {
      const ch = gh[i];
      if (ch === undefined) { return null; }
      const val = GH_CHAR_MAP[ch];
      if (val === undefined) { return null; }
      bits = (bits << 5) | val;
    }
    let lonInt = 0;
    let latInt = 0;
    for (let i = 0; i < 8; i++) {
      lonInt = (lonInt << 1) | ((bits >>> (14 - 2 * i)) & 1);
    }
    for (let i = 0; i < 7; i++) {
      latInt = (latInt << 1) | ((bits >>> (13 - 2 * i)) & 1);
    }
    return {
      'lat': -90 + (latInt + 0.5) * (180 / 128),
      'lng': -180 + (lonInt + 0.5) * (360 / 256)
    };
  }
}

// ── Pocket coordinate resolution ─────────────────────────────────────────────

type PocketCoordType = { 'geoType': Protocol.GeoType; 'lat': number; 'lng': number };

class PocketCoord {
  static resolve(country: string, geohash: string): PocketCoordType {
    // A real geohash-3 cell (not the '000' no-geo sentinel) comes from the
    // record's own coordinates → derived geo at cell precision. Prefer it over
    // the coarser country centroid.
    if (geohash !== '000') {
      const gh3 = Geohash3.decode(geohash);
      if (gh3 !== null) {
        return { 'geoType': 'derived', 'lat': gh3.lat, 'lng': gh3.lng };
      }
    }
    // No usable cell: fall back to the country centroid — inferred, country-level.
    const centroid = CountryCentroid.lookup({ 'country': country });
    if (centroid !== null) {
      return { 'geoType': 'inferred', 'lat': centroid.lat, 'lng': centroid.lng };
    }
    // No geohash and no country centroid — geo is unresolvable. Return 'none'
    // so map layers can exclude this pocket without dropping it from state.
    return { 'geoType': 'none', 'lat': 0, 'lng': 0 };
  }
}


// ── Myrm session graph ────────────────────────────────────────────────────────

class MyrmGraph {
  readonly #store: Store;
  readonly #graph: ReturnType<typeof DataFactory.namedNode>;
  #seq: number;

  constructor(store: Store) {
    this.#store = store;
    this.#graph = DataFactory.namedNode('urn:leadography:graph:myrm:session');
    this.#seq = 0;
  }

  saveTurn(turn: { 'role': 'assistant' | 'user'; 'text': string; 'ts': number }): void {
    const id = DataFactory.namedNode(`urn:leadography:myrm:turn:${this.#seq++}`);
    const role = DataFactory.namedNode('urn:leadography:myrm#role');
    const textPred = DataFactory.namedNode('urn:leadography:myrm#text');
    const tsPred = DataFactory.namedNode('urn:leadography:myrm#ts');
    this.#store.addQuad(DataFactory.quad(id, role, DataFactory.literal(turn.role), this.#graph));
    this.#store.addQuad(DataFactory.quad(id, textPred, DataFactory.literal(turn.text), this.#graph));
    this.#store.addQuad(DataFactory.quad(id, tsPred, DataFactory.literal(String(turn.ts), DataFactory.namedNode('http://www.w3.org/2001/XMLSchema#integer')), this.#graph));
  }

  loadContext(): { 'role': 'assistant' | 'user'; 'text': string; 'ts': number }[] {
    const subjects = [...new Set(
      this.#store.getQuads(null, null, null, this.#graph).map(q => { const result = q.subject.value; return result; })
    )];
    const rolePred = DataFactory.namedNode('urn:leadography:myrm#role');
    const textPred = DataFactory.namedNode('urn:leadography:myrm#text');
    const tsPred = DataFactory.namedNode('urn:leadography:myrm#ts');
    const turns = subjects.map(s => {
      const sNode = DataFactory.namedNode(s);
      const roleVal = this.#store.getObjects(sNode, rolePred, this.#graph)[0]?.value ?? 'assistant';
      const textVal = this.#store.getObjects(sNode, textPred, this.#graph)[0]?.value ?? '';
      const tsVal = parseInt(this.#store.getObjects(sNode, tsPred, this.#graph)[0]?.value ?? '0', 10);
      return { 'role': roleVal as 'assistant' | 'user', 'text': textVal, 'ts': tsVal };
    });
    return turns.sort((a, b) => {return a.ts - b.ts;});
  }

  clear(): void {
    this.#store.removeMatches(null, null, null, this.#graph);
    this.#seq = 0;
  }
}

// ── Module-level retained state ──────────────────────────────────────────────

/**
 * Persistent service container. Null until the first upload.
 * Phases are prepared lazily: prepareLoad runs at upload start, prepareReify
 * after load completes, prepareEmbed after reify completes. All three phases
 * persist across uploads for accumulation. disposeAll() is called on clear.
 */
let activeContainer: ServiceContainer | null = null;

/**
 * Fold accumulator: populated from the in-memory fold on the load path.
 * Persists across uploads (never reset on re-upload).
 */
let activePocketRuntimeState: PocketRuntimeStateType = createEmptyPocketRuntimeState();

/**
 * Campaign-level spend/click accumulator, persisted across uploads (F-LIVE-1).
 * Each upload's own `runIngest()` call only ever sees that one file's data,
 * so a single upload can never itself join an ad-spend campaign to its
 * affiliate-click traffic when the two arrive in separate upload messages —
 * only this cross-upload accumulator can. Companion indexes track which
 * pockets each campaign touches and each campaign's total click volume so the
 * worker can re-derive only the buckets actually affected by new campaign
 * spend or click distribution.
 */
let activeCampaignRuntimeState: CampaignRuntimeStateType = createEmptyCampaignRuntimeState();

/**
 * Capped FIFO sample ring of decoded canonical records from all uploads.
 * Bounded to the resolved `recordClamp`. Retained for the deferred reify
 * and embed stages (Wave 2). Not written to the graph on the load path.
 */
let activeSampleRuntimeState: SampleRuntimeStateType = createEmptySampleRuntimeState();
let activeLoadedDateWindow: LoadedDateWindowType = null;

type MapQueryIndexCacheType = {
  readonly 'generation': IngestGeneration;
  readonly 'index': MapQueryIndex;
  readonly 'metricsVersion': number;
  readonly 'sampleVersion': number;
};

let mapQueryIndexCache: MapQueryIndexCacheType | null = null;

type ArcAssociationCacheType = {
  readonly 'campaignVersionKey': string;
  readonly 'generation': IngestGeneration;
  readonly 'result': Pick<Protocol.ArcAssociationsResultMsgType, 'associations' | 'summary'>;
};

let arcAssociationCache: ArcAssociationCacheType | null = null;

function currentMapQueryIndex(): MapQueryIndex {
  const cached = mapQueryIndexCache;
  if (
    cached !== null
    && cached.generation === ingestGeneration
    && cached.metricsVersion === activePocketRuntimeState.metricsVersion
    && cached.sampleVersion === activeSampleRuntimeState.version
  ) {
    return cached.index;
  }

  const index = MapQueryIndex.build({
    'projections': activePocketRuntimeState.projections,
    'sampleRecordsByPocket': activeSampleRuntimeState.recordPocketRecordsIndex
  });
  mapQueryIndexCache = {
    'generation': ingestGeneration,
    'index': index,
    'metricsVersion': activePocketRuntimeState.metricsVersion,
    'sampleVersion': activeSampleRuntimeState.version
  };
  return index;
}

function campaignVersionKey(): string {
  return [...activeCampaignRuntimeState.versions.entries()]
    .sort(([left], [right]) => { return left.localeCompare(right); })
    .map(([campaignId, version]) => { return `${campaignId}:${version}`; })
    .join('|');
}
type DetachedGraphStoreCacheType = {
  readonly 'generation': IngestGeneration;
  readonly 'graphVersion': number;
  readonly 'promise': Promise<TieredGraphStore | null>;
};

type DetachedSemanticSnapshotCacheType = {
  readonly 'generation': IngestGeneration;
  readonly 'semanticVersion': number;
  readonly 'promise': Promise<SemanticQuerySnapshotType | null>;
};

type QueryStateSnapshotCacheType = {
  readonly 'configVersion': number;
  readonly 'generation': IngestGeneration;
  readonly 'metricsVersion': number;
  readonly 'promise': Promise<QueryStateSnapshotType>;
  readonly 'sampleVersion': number;
};

let queryStateSnapshotCache: QueryStateSnapshotCacheType | null = null;

type AggregateDeltaCacheType = {
  readonly 'metricsVersion': number;
  readonly 'pockets': Protocol.GeoSegmentMetricsType[];
};

type DataGapsCacheType = {
  readonly 'gaps': DataGap.Type[];
  readonly 'globalWarnings': string[];
  readonly 'lowSamplePocketIds': string[];
  readonly 'metricsVersion': number;
  readonly 'minBaselineSamples': number;
};

type AnomaliesCacheType = {
  readonly 'anomalies': ReturnType<typeof AnomalyDetector.detect>;
  readonly 'metricsVersion': number;
};

type PersistenceMetricsJsonCacheType = {
  readonly 'metricsJson': string;
  readonly 'stateVersion': number;
};

type PersistenceSampleJsonCacheType = {
  readonly 'sampleJson': string;
  readonly 'sampleVersion': number;
};

type LoadedDateWindowType = { 'end': number | null; 'start': number | null } | null;

type KeywordIndexJsonCacheType = {
  readonly 'keywordJson': string;
  readonly 'semanticVersion': number;
};

type GraphRuntimeStateType = {
  'detachedGraphStoreCache': DetachedGraphStoreCacheType | null;
  'version': number;
};

type SemanticRuntimeStateType = {
  'detachedSemanticSnapshotCache': DetachedSemanticSnapshotCacheType | null;
  'keywordIndexJsonCache': KeywordIndexJsonCacheType | null;
  'version': number;
};

type GraphRuntimeCommitSnapshotType = {
  readonly 'detachedGraphStoreCache': DetachedGraphStoreCacheType | null;
  readonly 'generation': IngestGeneration;
  readonly 'version': number;
};

type SemanticRuntimeCommitSnapshotType = {
  readonly 'detachedSemanticSnapshotCache': DetachedSemanticSnapshotCacheType | null;
  readonly 'generation': IngestGeneration;
  readonly 'version': number;
};

function createEmptyGraphRuntimeState(): GraphRuntimeStateType {
  return {
    'detachedGraphStoreCache': null,
    'version': 0
  };
}

function createEmptySemanticRuntimeState(): SemanticRuntimeStateType {
  return {
    'detachedSemanticSnapshotCache': null,
    'keywordIndexJsonCache': null,
    'version': 0
  };
}

let activeGraphRuntimeState: GraphRuntimeStateType = createEmptyGraphRuntimeState();
let activeSemanticRuntimeState: SemanticRuntimeStateType = createEmptySemanticRuntimeState();

let aggregateDeltaCache: AggregateDeltaCacheType | null = null;
let dataGapsCache: DataGapsCacheType | null = null;
let anomaliesCache: AnomaliesCacheType | null = null;
let autoExperimentReplayCache: { 'metricsVersion': number; 'sampleVersion': number } | null = null;
let autoInsightReplayCache: { 'graphVersion': number } | null = null;
let persistenceMetricsJsonCache: PersistenceMetricsJsonCacheType | null = null;
let persistenceSampleJsonCache: PersistenceSampleJsonCacheType | null = null;

/**
 * Monotonic projection version.
 *
 * Bumps whenever `activePocketRuntimeState.metrics` is structurally mutated.
 * Query-result caches and in-flight dedupe keys include this version so
 * stale analytical projections are not replayed after metric mutations.
 */
function captureScopedVersions(ids: ReadonlySet<string>, versions: ReadonlyMap<string, number>): ReadonlyMap<string, number> {
  const snapshot = new Map<string, number>();
  for (const id of ids) {
    snapshot.set(id, versions.get(id) ?? 0);
  }
  return snapshot;
}

function captureBumpedScopedVersions(ids: ReadonlySet<string>, versions: ReadonlyMap<string, number>): ReadonlyMap<string, number> {
  const snapshot = new Map<string, number>();
  for (const id of ids) {
    snapshot.set(id, (versions.get(id) ?? 0) + 1);
  }
  return snapshot;
}


function areScopedVersionsCurrent(
  expected: ReadonlyMap<string, number>,
  current: ReadonlyMap<string, number>
): boolean {
  for (const [id, version] of expected) {
    if ((current.get(id) ?? 0) !== version) {
      return false;
    }
  }
  return true;
}

function bumpScopedVersions(ids: ReadonlySet<string>, versions: Map<string, number>): void {
  for (const id of ids) {
    versions.set(id, (versions.get(id) ?? 0) + 1);
  }
}

type ProjectionReplayGuardType = {
  readonly 'configVersion': number;
  readonly 'generation': IngestGeneration;
  readonly 'metricsVersion': number;
  readonly 'sampleVersion': number;
};

type GraphReplayGuardType = {
  readonly 'generation': IngestGeneration;
  readonly 'graphVersion': number;
};

type QueryStateSnapshotType = {
  readonly 'config': ConfigEntity.Type;
  readonly 'configVersion': number;
  readonly 'fingerprint': string;
  readonly 'generation': IngestGeneration;
  readonly 'metrics': GeoSegmentMetrics.FoldAccumulatorType;
  readonly 'metricsVersion': number;
  readonly 'sampleRecordsByPocket': ReadonlyMap<string, GeoSegmentMetrics.SampleRecordsType>;
  readonly 'sampleVersion': number;
};

const DIRECT_QUERY_SNAPSHOT_RETRY_LIMIT = 3;

function buildProjectionFingerprint(
  config: ConfigEntity.Type,
  metricsVersion: number,
  sampleVersion: number
): string {
  return JSON.stringify({
    'signals': config.signals,
    'sourceEval': {
      'driftSigma': config.sourceEval.driftSigma,
      'minBaselineSamples': config.sourceEval.minBaselineSamples
    },
    'tiers': config.tierThresholds,
    'metricsVersion': metricsVersion,
    'sampleVersion': sampleVersion
  });
}

function captureProjectionReplayGuard(): ProjectionReplayGuardType {
  return {
    'configVersion': activeConfigVersion,
    'generation': ingestGeneration,
    'metricsVersion': activePocketRuntimeState.metricsVersion,
    'sampleVersion': activeSampleRuntimeState.version
  };
}

function isProjectionReplayGuardCurrent(guard: ProjectionReplayGuardType): boolean {
  return guard.generation === ingestGeneration
    && guard.metricsVersion === activePocketRuntimeState.metricsVersion
    && guard.configVersion === activeConfigVersion
    && guard.sampleVersion === activeSampleRuntimeState.version;
}

function captureGraphReplayGuard(): GraphReplayGuardType {
  return {
    'generation': ingestGeneration,
    'graphVersion': activeGraphRuntimeState.version
  };
}

function isGraphReplayGuardCurrent(guard: GraphReplayGuardType): boolean {
  return guard.generation === ingestGeneration
    && guard.graphVersion === activeGraphRuntimeState.version;
}

function captureGraphRuntimeCommitSnapshot(): GraphRuntimeCommitSnapshotType {
  return {
    'detachedGraphStoreCache': activeGraphRuntimeState.detachedGraphStoreCache,
    'generation': ingestGeneration,
    'version': activeGraphRuntimeState.version
  };
}

function captureSemanticRuntimeCommitSnapshot(): SemanticRuntimeCommitSnapshotType {
  return {
    'detachedSemanticSnapshotCache': activeSemanticRuntimeState.detachedSemanticSnapshotCache,
    'generation': ingestGeneration,
    'version': activeSemanticRuntimeState.version
  };
}

function captureGraphHotQuads(): readonly Quad[] | null {
  const container = activeContainer;
  const liveStore = container?.graphStoreInstance() ?? null;
  if (liveStore === null) {
    return null;
  }
  return liveStore.snapshotHotQuads();
}

async function captureGraphNQuads(): Promise<string | null> {
  const generation = ingestGeneration;
  const graphVersion = activeGraphRuntimeState.version;
  const detachedSnapshotCache = activeGraphRuntimeState.detachedGraphStoreCache;
  const detachedSnapshot = detachedSnapshotCache !== null
    && detachedSnapshotCache.generation === generation
    && detachedSnapshotCache.graphVersion === graphVersion
    ? await detachedSnapshotCache.promise
    : null;
  const quads = detachedSnapshot !== null ? detachedSnapshot.snapshotHotQuads() : captureGraphHotQuads();
  if (quads === null) {
    return null;
  }
  return await TieredGraphStore.serializeQuadsToNQuads(quads);
}

async function captureQueryStateSnapshot(): Promise<QueryStateSnapshotType> {
  const cached = queryStateSnapshotCache;
  if (
    cached !== null
    && cached.generation === ingestGeneration
    && cached.metricsVersion === activePocketRuntimeState.metricsVersion
    && cached.configVersion === activeConfigVersion
    && cached.sampleVersion === activeSampleRuntimeState.version
  ) {
    return await cached.promise;
  }
  const generation = ingestGeneration;
  const metricsVersion = activePocketRuntimeState.metricsVersion;
  const configVersion = activeConfigVersion;
  const sampleVersion = activeSampleRuntimeState.version;
  const config = activeConfig;
  const snapshot = {
    'config': config,
    'configVersion': configVersion,
    'fingerprint': buildProjectionFingerprint(config, metricsVersion, sampleVersion),
    'generation': generation,
    'metrics': cloneAllMetricBuckets(activePocketRuntimeState.metrics),
    'metricsVersion': metricsVersion,
    'sampleRecordsByPocket': activeSampleRuntimeState.recordPocketRecordsIndex,
    'sampleVersion': sampleVersion
  };
  const promise = Promise.resolve(snapshot);
  queryStateSnapshotCache = {
    'configVersion': configVersion,
    'generation': generation,
    'metricsVersion': metricsVersion,
    'promise': promise,
    'sampleVersion': sampleVersion
  };
  return await promise;
}

async function captureQueryStateSnapshotForPocketIds(
  pocketIds: ReadonlySet<string> | null
): Promise<QueryStateSnapshotType> {
  if (pocketIds === null) {
    return await captureQueryStateSnapshot();
  }
  const generation = ingestGeneration;
  const metricsVersion = activePocketRuntimeState.metricsVersion;
  const configVersion = activeConfigVersion;
  const sampleVersion = activeSampleRuntimeState.version;
  const config = activeConfig;
  return {
    'config': config,
    'configVersion': configVersion,
    'fingerprint': buildProjectionFingerprint(config, metricsVersion, sampleVersion),
    'generation': generation,
    'metrics': cloneMetricBucketsForPocketIds(activePocketRuntimeState.metrics, pocketIds),
    'metricsVersion': metricsVersion,
    'sampleRecordsByPocket': activeSampleRuntimeState.recordPocketRecordsIndex,
    'sampleVersion': sampleVersion
  };
}

function isQueryStateSnapshotCurrent(snapshot: QueryStateSnapshotType): boolean {
  return snapshot.generation === ingestGeneration
    && snapshot.metricsVersion === activePocketRuntimeState.metricsVersion
    && snapshot.configVersion === activeConfigVersion
    && snapshot.sampleVersion === activeSampleRuntimeState.version;
}

async function captureDetachedGraphStore(): Promise<TieredGraphStore | null> {
  const cached = activeGraphRuntimeState.detachedGraphStoreCache;
  if (
    cached !== null
    && cached.generation === ingestGeneration
    && cached.graphVersion === activeGraphRuntimeState.version
  ) {
    return await cached.promise;
  }
  const generation = ingestGeneration;
  const graphVersion = activeGraphRuntimeState.version;
  const promise = (async () => {
    const quads = captureGraphHotQuads();
    return quads === null ? null : await TieredGraphStore.fromSnapshotQuads(quads, logger);
  })();
  activeGraphRuntimeState.detachedGraphStoreCache = {
    'generation': generation,
    'graphVersion': graphVersion,
    'promise': promise
  };
  return await promise;
}

function captureLiveCommittedGraphStore(): TieredGraphStore | null {
  if (activeGraphRuntimeState.version === 0) {
    return null;
  }
  return activeContainer?.graphStoreInstance() ?? null;
}

async function captureQueryableGraphStore(): Promise<TieredGraphStore | null> {
  const detached = await captureDetachedGraphStore();
  if (detached !== null) {
    return detached;
  }
  return captureLiveCommittedGraphStore();
}

async function cloneDetachedGraphStore(
  snapshot: TieredGraphStore
): Promise<TieredGraphStore> {
  return await TieredGraphStore.fromSnapshotQuads(snapshot.snapshotHotQuads(), logger);
}

async function appendTriplesToDetachedGraphStore(
  snapshot: TieredGraphStore,
  triples: readonly RdfTripleType[]
): Promise<TieredGraphStore> {
  if (triples.length > 0) {
    await snapshot.addTriples(triples);
  }
  return snapshot;
}

function scheduleLiveGraphStoreSync(
  graphStore: TieredGraphStore,
  generation: IngestGeneration,
  graphVersion: number,
  nextSnapshotPromise: Promise<TieredGraphStore | null>
): void {
  enqueueGraphSync(async () => {
    const detachedSnapshot = await nextSnapshotPromise;
    if (
      detachedSnapshot === null
      || !isCurrentGeneration(generation)
      || activeGraphRuntimeState.version !== graphVersion
    ) {
      return;
    }
    graphStore.replaceHotWithSnapshotQuads(detachedSnapshot.snapshotHotQuads());
  }, `graph-sync-${graphVersion}`);
}

function scheduleLiveSemanticSync(
  vecStore: VectorStoreInterface,
  collection: string,
  generation: IngestGeneration,
  semanticVersion: number,
  items: readonly EmbeddedItemType[],
  keywordDocs: readonly { 'id': string; 'text': string }[]
): void {
  enqueueSemanticSync(async () => {
    if (!isCurrentGeneration(generation) || activeSemanticRuntimeState.version !== semanticVersion) {
      return;
    }
    if (items.length > 0) {
      await runVecStoreMutation(vecStore, async () => {
        await vecStore.upsert(collection, items);
      });
    }
    if (!isCurrentGeneration(generation) || activeSemanticRuntimeState.version !== semanticVersion) {
      return;
    }
    if (keywordDocs.length > 0) {
      KeywordIndex.upsertAll(keywordIndex, keywordDocs);
    }
  }, `semantic-sync-${semanticVersion}`);
}

async function captureVecStoreSnapshot(): Promise<VecStoreSnapshotType | null> {
  const container = activeContainer;
  const liveVecStore = container?.vecStoreRuntimeInstance() ?? null;
  if (liveVecStore === null) {
    return null;
  }
  if (liveVecStore instanceof InMemoryVecStore) {
    return liveVecStore.serialize();
  }
  return await vectorMutationLock.run(async () => {
    if (liveVecStore instanceof SqliteVecStore) {
      return await liveVecStore.serialize();
    }
    return null;
  });
}

async function captureVecSnapshotJson(): Promise<{ readonly 'semanticVersion': number; readonly 'vecJson': string; } | null> {
  const semanticVersion = activeSemanticRuntimeState.version;
  const detachedSnapshotCache = activeSemanticRuntimeState.detachedSemanticSnapshotCache;
  const detachedSnapshot = detachedSnapshotCache !== null
    && detachedSnapshotCache.generation === ingestGeneration
    && detachedSnapshotCache.semanticVersion === semanticVersion
    ? await detachedSnapshotCache.promise
    : null;
  const vecSnapshot = detachedSnapshot !== null
    ? detachedSnapshot.vecStore.serialize()
    : await captureVecStoreSnapshot();
  if (vecSnapshot === null) {
    return null;
  }
  const vecJson = JSON.stringify(vecSnapshot);
  return { 'semanticVersion': semanticVersion, 'vecJson': vecJson };
}

async function runVecStoreMutation<T>(
  vecStore: VectorStoreInterface,
  operation: () => Promise<T>
): Promise<T> {
  if (vecStore instanceof InMemoryVecStore) {
    return await operation();
  }
  return await vectorMutationLock.run(operation);
}

type SemanticQuerySnapshotType = {
  readonly 'keywordIndex': MiniSearch<{ 'id': string; 'text': string }>;
  readonly 'vecStore': InMemoryVecStore;
};

async function cloneSemanticQuerySnapshot(
  snapshot: SemanticQuerySnapshotType
): Promise<SemanticQuerySnapshotType> {
  return {
    'keywordIndex': MiniSearch.loadJSON(
      JSON.stringify(snapshot.keywordIndex.toJSON()),
      createKeywordIndexOptions()
    ),
    'vecStore': InMemoryVecStore.restore(snapshot.vecStore.serialize())
  };
}

async function appendToSemanticQuerySnapshot(
  snapshot: SemanticQuerySnapshotType,
  collection: string,
  items: readonly EmbeddedItemType[],
  keywordDocs: readonly { 'id': string; 'text': string }[]
): Promise<SemanticQuerySnapshotType> {
  if (keywordDocs.length > 0) {
    KeywordIndex.upsertAll(snapshot.keywordIndex, keywordDocs);
  }
  if (items.length > 0) {
    await snapshot.vecStore.upsert(collection, items);
  }
  return snapshot;
}

async function captureDetachedSemanticSnapshot(): Promise<SemanticQuerySnapshotType | null> {
  const cached = activeSemanticRuntimeState.detachedSemanticSnapshotCache;
  if (
    cached !== null
    && cached.generation === ingestGeneration
    && cached.semanticVersion === activeSemanticRuntimeState.version
  ) {
    return await cached.promise;
  }
  const generation = ingestGeneration;
  const semanticVersion = activeSemanticRuntimeState.version;
  const promise = (async () => {
    const keywordSnapshot = captureKeywordIndexJson();
    const [keywordJson, vecSnapshot] = await Promise.all([
      Promise.resolve(keywordSnapshot.keywordJson),
      captureVecStoreSnapshot()
    ]);
    if (vecSnapshot === null) {
      return null;
    }
    return {
      'keywordIndex': MiniSearch.loadJSON(keywordJson, createKeywordIndexOptions()),
      'vecStore': InMemoryVecStore.restore(vecSnapshot)
    };
  })();
  activeSemanticRuntimeState.detachedSemanticSnapshotCache = {
    'generation': generation,
    'promise': promise,
    'semanticVersion': semanticVersion
  };
  return await promise;
}

async function captureDetachedVecStore(): Promise<InMemoryVecStore | null> {
  const cached = activeSemanticRuntimeState.detachedSemanticSnapshotCache;
  if (
    cached !== null
    && cached.generation === ingestGeneration
    && cached.semanticVersion === activeSemanticRuntimeState.version
  ) {
    const snapshot = await cached.promise;
    if (snapshot === null) {
      return null;
    }
    return snapshot.vecStore;
  }
  const vecSnapshot = await captureVecStoreSnapshot();
  if (vecSnapshot === null) {
    return null;
  }
  return InMemoryVecStore.restore(vecSnapshot);
}

function sampleRecordId(record: Record<string, unknown>): string | null {
  const sourceFileId = typeof record['sourceFileId'] === 'string' ? record['sourceFileId'] : null;
  const sourceRowNumber = typeof record['sourceRowNumber'] === 'number' ? record['sourceRowNumber'] : null;
  if (sourceFileId === null || sourceRowNumber === null) {
    return null;
  }
  return `${sourceFileId}:${sourceRowNumber}`;
}

function buildSampleRecordIdSet(
  records: GeoSegmentMetrics.SampleRecordsType
): ReadonlySet<string> {
  const ids = new Set<string>();
  for (const record of records) {
    const id = sampleRecordId(record);
    if (id !== null) {
      ids.add(id);
    }
  }
  return ids;
}

function mergeLoadedDateWindow(current: LoadedDateWindowType, next: LoadedDateWindowType): LoadedDateWindowType {
  if (current === null) { return next; }
  if (next === null) { return current; }
  return {
    'end': current.end === null ? next.end : next.end === null ? current.end : Math.max(current.end, next.end),
    'start': current.start === null ? next.start : next.start === null ? current.start : Math.min(current.start, next.start)
  };
}

function withDefaultGraph(
  triples: readonly RdfTripleType[],
  graphIri: string
): readonly RdfTripleType[] {
  const graph = DataFactory.namedNode(graphIri);
  return triples.map((triple) => {
    if ('graph' in triple) {
      return triple;
    }
    return { ...triple, 'graph': graph };
  });
}

function monotonicNowMs(): number {
  if (typeof performance !== 'undefined' && typeof performance.now === 'function') {
    return performance.now();
  }
  return Date.now();
}

type DetachedPublisherStatsType = {
  'appendCalls': number;
  'appendMs': number;
  'cloneMs': number;
  'drainMs': number;
};

type GraphPublishHandoffType = {
  readonly 'graphSnapshot': GraphRuntimeCommitSnapshotType;
  readonly 'nextDetachedSnapshotPromise': Promise<TieredGraphStore | null>;
};

type SemanticPublishHandoffType = {
  readonly 'nextDetachedSnapshotPromise': Promise<SemanticQuerySnapshotType | null>;
  readonly 'publishedItems': readonly EmbeddedItemType[];
  readonly 'publishedKeywordDocs': readonly { 'id': string; 'text': string }[];
  readonly 'semanticSnapshot': SemanticRuntimeCommitSnapshotType;
  readonly 'stats': DetachedPublisherStatsType;
};

type FinalizeCommitStatsType = {
  'deriveMs': number;
  'patchBuildMs': number;
  'prepareMs': number;
  'rescoreMs': number;
  'sampleCommitMs': number;
  'touchedCommitMs': number;
};

type WorkerPersistenceStatsType = {
  'artifactWaitMs': number;
  'keywordJsonMs': number;
  'metricsJsonMs': number;
  'persistWriteMs': number;
};

function createDetachedPublisherStats(): DetachedPublisherStatsType {
  return {
    'appendCalls': 0,
    'appendMs': 0,
    'cloneMs': 0,
    'drainMs': 0
  };
}

function createFinalizeCommitStats(): FinalizeCommitStatsType {
  return {
    'deriveMs': 0,
    'patchBuildMs': 0,
    'prepareMs': 0,
    'rescoreMs': 0,
    'sampleCommitMs': 0,
    'touchedCommitMs': 0
  };
}

function createWorkerPersistenceStats(): WorkerPersistenceStatsType {
  return {
    'artifactWaitMs': 0,
    'keywordJsonMs': 0,
    'metricsJsonMs': 0,
    'persistWriteMs': 0
  };
}

class AppendOnlyGraphPublisher {
  readonly #graphStore: TieredGraphStore;
  #commitSnapshot: GraphRuntimeCommitSnapshotType | null = null;
  #hasPendingCommit = false;
  #ownsDetachedSnapshot = false;
  #nextDetachedSnapshotPromise: Promise<TieredGraphStore | null> | null = null;
  readonly #stats = createDetachedPublisherStats();

  constructor(
    graphStore: TieredGraphStore,
    handoff?: GraphPublishHandoffType
  ) {
    this.#graphStore = graphStore;
    this.#commitSnapshot = handoff?.graphSnapshot ?? null;
    this.#hasPendingCommit = handoff !== undefined;
    this.#ownsDetachedSnapshot = handoff !== undefined;
    this.#nextDetachedSnapshotPromise = handoff?.nextDetachedSnapshotPromise ?? null;
  }

  #captureDetachedBase(snapshot: GraphRuntimeCommitSnapshotType): Promise<TieredGraphStore | null> {
    return snapshot.detachedGraphStoreCache !== null
      && snapshot.detachedGraphStoreCache.generation === snapshot.generation
      && snapshot.detachedGraphStoreCache.graphVersion === snapshot.version
      ? snapshot.detachedGraphStoreCache.promise
      : captureDetachedGraphStore();
  }

  async #cloneDetachedSnapshot(snapshot: TieredGraphStore): Promise<TieredGraphStore> {
    const startMs = monotonicNowMs();
    const nextSnapshot = await cloneDetachedGraphStore(snapshot);
    this.#stats.cloneMs += monotonicNowMs() - startMs;
    return nextSnapshot;
  }

  async #appendTriples(snapshot: TieredGraphStore, triples: readonly RdfTripleType[]): Promise<TieredGraphStore> {
    const startMs = monotonicNowMs();
    const nextSnapshot = await appendTriplesToDetachedGraphStore(snapshot, triples);
    this.#stats.appendCalls += 1;
    this.#stats.appendMs += monotonicNowMs() - startMs;
    return nextSnapshot;
  }

  publish(triples: readonly RdfTripleType[]): void {
    if (triples.length === 0) {
      return;
    }
    if (this.#commitSnapshot === null) {
      this.#commitSnapshot = captureGraphRuntimeCommitSnapshot();
      this.#hasPendingCommit = true;
      this.#ownsDetachedSnapshot = true;
      this.#nextDetachedSnapshotPromise = this.#captureDetachedBase(this.#commitSnapshot).then(async (snapshot) => {
        if (snapshot === null) {
          return null;
        }
        return await this.#appendTriples(
          await this.#cloneDetachedSnapshot(snapshot),
          triples
        );
      });
    } else {
      const appendToOwnedSnapshot = this.#ownsDetachedSnapshot;
      this.#nextDetachedSnapshotPromise = (
        this.#nextDetachedSnapshotPromise
        ?? this.#captureDetachedBase(this.#commitSnapshot).then(async (snapshot) => {
          if (snapshot === null) {
            return null;
          }
          return await this.#cloneDetachedSnapshot(snapshot);
        })
      ).then(async (snapshot) => {
        if (snapshot === null) {
          return null;
        }
        if (appendToOwnedSnapshot) {
          return await this.#appendTriples(snapshot, triples);
        }
        return await this.#appendTriples(
          await this.#cloneDetachedSnapshot(snapshot),
          triples
        );
      });
    }
  }

  pendingCommittedVersion(): null | number {
    return this.#commitSnapshot === null ? null : this.#commitSnapshot.version + 1;
  }

  captureDetachedGraphSnapshotPromise(): Promise<TieredGraphStore | null> {
    return this.#nextDetachedSnapshotPromise ?? captureDetachedGraphStore();
  }

  async captureDetachedGraphNQuads(): Promise<string | null> {
    const detachedSnapshot = await this.captureDetachedGraphSnapshotPromise();
    if (detachedSnapshot === null) {
      return null;
    }
    return await TieredGraphStore.serializeQuadsToNQuads(detachedSnapshot.snapshotHotQuads());
  }

  handoff(): GraphPublishHandoffType | null {
    if (
      !this.#hasPendingCommit
      || this.#commitSnapshot === null
      || this.#nextDetachedSnapshotPromise === null
    ) {
      return null;
    }
    const handoff = {
      'graphSnapshot': this.#commitSnapshot,
      'nextDetachedSnapshotPromise': this.#nextDetachedSnapshotPromise
    } satisfies GraphPublishHandoffType;
    this.#commitSnapshot = null;
    this.#hasPendingCommit = false;
    this.#ownsDetachedSnapshot = false;
    this.#nextDetachedSnapshotPromise = null;
    return handoff;
  }

  async drain(): Promise<boolean> {
    const wasCommitted = this.#hasPendingCommit;
    if (!wasCommitted) {
      return false;
    }
    const drainStartMs = monotonicNowMs();
    const handoff = this.handoff();
    if (handoff === null) {
      return false;
    }
    const committedGraphVersion = commitGraphRuntimeState(
      handoff.graphSnapshot,
      handoff.nextDetachedSnapshotPromise
    );
    if (committedGraphVersion !== null) {
      scheduleLiveGraphStoreSync(
        this.#graphStore,
        handoff.graphSnapshot.generation,
        committedGraphVersion,
        handoff.nextDetachedSnapshotPromise
      );
    }
    this.#stats.drainMs += monotonicNowMs() - drainStartMs;
    return true;
  }

  stats(): Readonly<DetachedPublisherStatsType> {
    return this.#stats;
  }
}

class AppendOnlyVectorPublisher {
  readonly #collection: string;
  readonly #vecStore: VectorStoreInterface;
  #commitSnapshot: SemanticRuntimeCommitSnapshotType | null = null;
  #hasPendingCommit = false;
  #ownsDetachedSnapshot = false;
  #nextDetachedSnapshotPromise: Promise<SemanticQuerySnapshotType | null> | null = null;
  #publishedItems: EmbeddedItemType[] = [];
  #publishedKeywordDocs: { 'id': string; 'text': string }[] = [];
  readonly #stats: DetachedPublisherStatsType;

  constructor(
    vecStore: VectorStoreInterface,
    collection: string,
    handoff?: SemanticPublishHandoffType
  ) {
    this.#vecStore = vecStore;
    this.#collection = collection;
    this.#commitSnapshot = handoff?.semanticSnapshot ?? null;
    this.#hasPendingCommit = handoff !== undefined;
    this.#ownsDetachedSnapshot = handoff !== undefined;
    this.#nextDetachedSnapshotPromise = handoff?.nextDetachedSnapshotPromise ?? null;
    this.#publishedItems = handoff !== undefined ? [...handoff.publishedItems] : [];
    this.#publishedKeywordDocs = handoff !== undefined ? [...handoff.publishedKeywordDocs] : [];
    this.#stats = handoff?.stats ?? createDetachedPublisherStats();
  }

  #captureDetachedBase(snapshot: SemanticRuntimeCommitSnapshotType): Promise<SemanticQuerySnapshotType | null> {
    return snapshot.detachedSemanticSnapshotCache !== null
      && snapshot.detachedSemanticSnapshotCache.generation === snapshot.generation
      && snapshot.detachedSemanticSnapshotCache.semanticVersion === snapshot.version
      ? snapshot.detachedSemanticSnapshotCache.promise
      : captureDetachedSemanticSnapshot();
  }

  async #cloneDetachedSnapshot(snapshot: SemanticQuerySnapshotType): Promise<SemanticQuerySnapshotType> {
    const startMs = monotonicNowMs();
    const nextSnapshot = await cloneSemanticQuerySnapshot(snapshot);
    this.#stats.cloneMs += monotonicNowMs() - startMs;
    return nextSnapshot;
  }

  async #appendSnapshot(
    snapshot: SemanticQuerySnapshotType,
    items: readonly EmbeddedItemType[],
    keywordDocs: readonly { 'id': string; 'text': string }[]
  ): Promise<SemanticQuerySnapshotType> {
    const startMs = monotonicNowMs();
    const nextSnapshot = await appendToSemanticQuerySnapshot(
      snapshot,
      this.#collection,
      items,
      keywordDocs
    );
    this.#stats.appendCalls += 1;
    this.#stats.appendMs += monotonicNowMs() - startMs;
    return nextSnapshot;
  }

  publish(
    items: readonly EmbeddedItemType[],
    keywordDocs: readonly { 'id': string; 'text': string }[]
  ): void {
    if (items.length === 0 && keywordDocs.length === 0) {
      return;
    }
    if (this.#commitSnapshot === null) {
      this.#commitSnapshot = captureSemanticRuntimeCommitSnapshot();
      this.#hasPendingCommit = true;
      this.#ownsDetachedSnapshot = true;
      this.#nextDetachedSnapshotPromise = this.#captureDetachedBase(this.#commitSnapshot).then(async (snapshot) => {
        if (snapshot === null) {
          return null;
        }
        return await this.#appendSnapshot(
          await this.#cloneDetachedSnapshot(snapshot),
          items,
          keywordDocs
        );
      });
    } else {
      const appendToOwnedSnapshot = this.#ownsDetachedSnapshot;
      this.#nextDetachedSnapshotPromise = (
        this.#nextDetachedSnapshotPromise
        ?? this.#captureDetachedBase(this.#commitSnapshot).then(async (snapshot) => {
          if (snapshot === null) {
            return null;
          }
          return await this.#cloneDetachedSnapshot(snapshot);
        })
      ).then(async (snapshot) => {
        if (snapshot === null) {
          return null;
        }
        if (appendToOwnedSnapshot) {
          return await this.#appendSnapshot(snapshot, items, keywordDocs);
        }
        return await this.#appendSnapshot(
          await this.#cloneDetachedSnapshot(snapshot),
          items,
          keywordDocs
        );
      });
    }
    this.#publishedItems.push(...items);
    this.#publishedKeywordDocs.push(...keywordDocs);
  }

  async captureDetachedVecStore(): Promise<InMemoryVecStore | null> {
    if (this.#nextDetachedSnapshotPromise === null) {
      return await captureDetachedVecStore();
    }
    const detachedSnapshot = await this.#nextDetachedSnapshotPromise;
    if (detachedSnapshot === null) {
      return null;
    }
    return detachedSnapshot.vecStore;
  }

  pendingCommittedVersion(): null | number {
    return this.#commitSnapshot === null ? null : this.#commitSnapshot.version + 1;
  }

  captureDetachedSemanticSnapshotPromise(): Promise<SemanticQuerySnapshotType | null> {
    return this.#nextDetachedSnapshotPromise ?? captureDetachedSemanticSnapshot();
  }

  async captureDetachedVecSnapshotJson(semanticVersion: number): Promise<{ readonly 'semanticVersion': number; readonly 'vecJson': string; } | null> {
    const detachedSnapshot = await this.captureDetachedSemanticSnapshotPromise();
    if (detachedSnapshot === null) {
      return null;
    }
    return {
      'semanticVersion': semanticVersion,
      'vecJson': JSON.stringify(detachedSnapshot.vecStore.serialize())
    };
  }

  handoff(): SemanticPublishHandoffType | null {
    if (
      !this.#hasPendingCommit
      || this.#commitSnapshot === null
      || this.#nextDetachedSnapshotPromise === null
    ) {
      return null;
    }
    const handoff = {
      'nextDetachedSnapshotPromise': this.#nextDetachedSnapshotPromise,
      'publishedItems': this.#publishedItems,
      'publishedKeywordDocs': this.#publishedKeywordDocs,
      'semanticSnapshot': this.#commitSnapshot,
      'stats': this.#stats
    } satisfies SemanticPublishHandoffType;
    this.#publishedItems = [];
    this.#publishedKeywordDocs = [];
    this.#commitSnapshot = null;
    this.#hasPendingCommit = false;
    this.#ownsDetachedSnapshot = false;
    this.#nextDetachedSnapshotPromise = null;
    return handoff;
  }

  async drain(): Promise<boolean> {
    const wasCommitted = this.#hasPendingCommit;
    if (!wasCommitted) {
      return false;
    }
    const drainStartMs = monotonicNowMs();
    const handoff = this.handoff();
    if (handoff === null) {
      return false;
    }
    const committedSemanticVersion = commitSemanticRuntimeState(
      handoff.semanticSnapshot,
      handoff.nextDetachedSnapshotPromise,
      undefined
    );
    if (committedSemanticVersion !== null) {
      scheduleLiveSemanticSync(
        this.#vecStore,
        this.#collection,
        handoff.semanticSnapshot.generation,
        committedSemanticVersion,
        handoff.publishedItems,
        handoff.publishedKeywordDocs
      );
    }
    this.#stats.drainMs += monotonicNowMs() - drainStartMs;
    return true;
  }

  stats(): Readonly<DetachedPublisherStatsType> {
    return this.#stats;
  }
}

type ScopedDrilldownRecordType = {
  readonly 'bucket': GeoSegmentMetrics.Type;
  readonly 'pocketId': string;
  readonly 'record': DataRecordType;
  readonly 'retainedIndex': number;
  readonly 'sourceRecord': DataRecordType;
};

type ScopedBucketType = {
  readonly 'bucket': GeoSegmentMetrics.Type;
  readonly 'pocketId': string;
};

type ScopedQueryFreshnessType = {
  readonly 'configVersion': number;
  readonly 'pocketVersionSnapshot': ReadonlyMap<string, number>;
  readonly 'scopedPocketIds': ReadonlySet<string>;
};

type GraphRecordFilterType = {
  readonly 'allowedRecordIris': ReadonlySet<string> | null;
};

type DrilldownRecordFilterMsgType = {
  readonly 'drilldownConfig': Protocol.GraphQueryMsgType['drilldownConfig'];
  readonly 'scope': Protocol.DrilldownScopeType;
};

// Must compute the EXACT same required-key set ReifyStage.ts used to mint
// each record's graph IRI, or Query.recordIriFor recomputes a different IRI
// than records were actually reified under, silently dropping them from every
// scoped graph:query result. See RequiredKeysByType's module doc.
const REQUIRED_GRAPH_KEYS_BY_TYPE = RequiredKeysByType.build(EntitySchemaByType.map);

/**
 * Latest applied scoring config. Starts at `ConfigEntity.CONFIG_DEFAULTS` (the
 * config every ingest uses, since `activeContainer` is always constructed
 * without an override) and is overwritten by `Recalc.fromConfig` — the single
 * path reached by `SetConfig.handle` and `Retune.handle` — so it always
 * reflects the last-applied `tierThresholds`/`signals`/`sourceEval`.
 */
let activeConfig: ConfigEntity.Type = ConfigEntity.CONFIG_DEFAULTS;
let activeConfigVersion = 0;

/**
 * The most recently issued `timeline:query`, retained so config-driven recalc
 * can re-run the same drilldown-scoped timeline projection.
 */
let lastTimelineQuery: Protocol.TimelineQueryMsgType | null = null;

/**
 * The most recently issued drilldown `query` message, retained for the same
 * reason as `lastTimelineQuery` — Drilldown is pull-based too. Null until
 * the first drilldown query arrives; reset to null on `clear`.
 */
let lastDrilldownQuery: Protocol.DrilldownQueryMsgType | null = null;

function createKeywordIndexOptions(): {
  'fields': string[];
  'idField': 'id';
  'storeFields': string[];
} {
  return {
    'fields': ['text'],
    'idField': 'id',
    'storeFields': ['id', 'text']
  };
}

class KeywordIndex {
  static upsertAll(
    index: MiniSearch<{ 'id': string; 'text': string }>,
    docs: readonly { 'id': string; 'text': string }[]
  ): void {
    const byId = new Map<string, { 'id': string; 'text': string }>();
    for (const doc of docs) {
      byId.set(doc.id, doc);
    }
    for (const doc of byId.values()) {
      if (index.has(doc.id)) {
        index.replace(doc);
      } else {
        index.add(doc);
      }
    }
  }
}

/**
 * MiniSearch keyword index — populated from vecStore items after each upload
 * and rebuilt after eviction.
 */
let keywordIndex = new MiniSearch<{ 'id': string; 'text': string }>({
  ...createKeywordIndexOptions()
});

let myrmSkillVectors: {
  'indexHash': string;
  'vectors': readonly MyrmSkillIndex.DocumentVectorType[];
} | null = null;

/** FIFO record IRI registry for cap-based eviction. Default cap: 10 000. */
const registry = new RecordRegistry();

/** Blobs retained for low-confidence uploads pending user confirmation. */
const activePendingUploads = new Map<string, { 'file': File; 'generation': IngestGeneration; 'source': SourcePayload.Type }>();

type IngestTaskType = () => Promise<void>;
type IngestStage = Protocol.IngestErrorMsgType['stage'];
type IngestGeneration = number;
type IngestTaskErrorHandlerType = (error: Error, stage: IngestStage | undefined) => void;

type IngestLoadResultType = {
  'campaignAccumulators': GeoSegmentMetrics.CampaignAccumulatorsType;
  'dateWindow': { 'end': number | null; 'start': number | null } | null;
  'geoSegments': GeoSegmentMetrics.FoldAccumulatorType;
  'rejects': RejectCapture.Type[];
  'sampleRecords': GeoSegmentMetrics.SampleRecordsType;
  'elapsedMs': number;
};

type IngestLoadTaskType = () => Promise<void>;


/**
 * Bounded async queue for pipeline work while keeping shared mutable state safe.
 */
class AsyncTaskQueue {
  readonly #label: string;
  readonly #maxConcurrent: number;
  readonly #queue: IngestLoadTaskType[] = [];
  #running = 0;

  constructor(label: string, maxConcurrent: number) {
    this.#label = label;
    this.#maxConcurrent = Math.max(1, maxConcurrent);
  }

  enqueue(task: IngestLoadTaskType, uploadId: string): void {
    const queued = this.#queue.length;
    const taskId = queued + 1;
    this.#queue.push(async () => {
      logger.info(Log.entry({
        'component': 'worker',
        'context': { 'label': this.#label, 'queueLength': queued, 'taskId': taskId, 'uploadId': uploadId },
        'message': `${this.#label} task queued uploadId=${uploadId}`,
        'operation': `${this.#label}-queued`
      }));
      await task();
      logger.info(Log.entry({
        'component': 'worker',
        'context': { 'label': this.#label, 'uploadId': uploadId },
        'message': `${this.#label} task done uploadId=${uploadId}`,
        'operation': `${this.#label}-done`
      }));
    });
    this.#runNext();
  }

  #runNext(): void {
    while (this.#running < this.#maxConcurrent && this.#queue.length > 0) {
      const next = this.#queue.shift();
      if (next === undefined) {
        continue;
      }
      this.#running += 1;
      const safeTask = next()
        .catch((err: unknown) => {
          const error = err instanceof Error ? err : new Error(String(err));
          logger.error(Log.entry({
            'component': 'worker',
            'context': { 'error': error.message, 'label': this.#label },
            'message': `${this.#label} task threw: ${error.message}`,
            'operation': `${this.#label}-crash`
          }));
        })
        .finally(() => {
          this.#running -= 1;
          this.#runNext();
        });
      void safeTask;
    }
  }
}

/**
 * Single-flight queue that keeps only the most recent pending task.
 *
 * Persistence snapshots are superseded by newer state, so draining every
 * queued snapshot just burns time and contends with live graph/vector access.
 */
class LatestOnlyTaskQueue {
  readonly #label: string;
  #nextTaskId = 0;
  #pending: { 'task': IngestLoadTaskType; 'taskId': number; 'uploadId': string } | null = null;
  #running = false;

  constructor(label: string) {
    this.#label = label;
  }

  enqueue(task: IngestLoadTaskType, uploadId: string): void {
    this.#nextTaskId += 1;
    this.#pending = { 'task': task, 'taskId': this.#nextTaskId, 'uploadId': uploadId };
    this.#runNext();
  }

  #runNext(): void {
    if (this.#running || this.#pending === null) {
      return;
    }

    const next = this.#pending;
    this.#pending = null;
    this.#running = true;

    logger.info(Log.entry({
      'component': 'worker',
      'context': { 'label': this.#label, 'taskId': next.taskId, 'uploadId': next.uploadId },
      'message': `${this.#label} task queued uploadId=${next.uploadId}`,
      'operation': `${this.#label}-queued`
    }));

    const safeTask = next.task()
      .catch((err: unknown) => {
        const error = err instanceof Error ? err : new Error(String(err));
        logger.error(Log.entry({
          'component': 'worker',
          'context': { 'error': error.message, 'label': this.#label },
          'message': `${this.#label} task threw: ${error.message}`,
          'operation': `${this.#label}-crash`
        }));
      })
      .finally(() => {
        logger.info(Log.entry({
          'component': 'worker',
          'context': { 'label': this.#label, 'uploadId': next.uploadId },
          'message': `${this.#label} task done uploadId=${next.uploadId}`,
          'operation': `${this.#label}-done`
        }));
        this.#running = false;
        this.#runNext();
      });
    void safeTask;
  }
}

const computeIngestConcurrency = (base = 2, max = 6): number => {
  if (typeof navigator === 'undefined' || !('hardwareConcurrency' in navigator)) {
    return base;
  }
  const cpus = typeof navigator.hardwareConcurrency === 'number' ? navigator.hardwareConcurrency : base;
  return Math.min(max, Math.max(1, Math.floor(cpus / 2)));
};

class AsyncLock {
  #chain: Promise<void> = Promise.resolve();

  run<T>(operation: () => Promise<T>): Promise<T> {
    const next = this.#chain.then(() => operation());
    this.#chain = next.then(() => undefined).catch(() => undefined);
    return next;
  }
}

class ScopedAsyncLock {
  readonly #chains = new Map<string, Promise<void>>();

  async run<T>(keys: Iterable<string>, operation: () => Promise<T>): Promise<T> {
    const normalizedKeys = [...new Set(keys)].sort();
    if (normalizedKeys.length === 0) {
      return await operation();
    }
    const waits = normalizedKeys.map((key) => { return this.#chains.get(key) ?? Promise.resolve(); });
    const ready = Promise.all(waits).then(() => undefined);
    let release: (() => void) | undefined;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const nextChain = ready.then(() => gate);
    for (const key of normalizedKeys) {
      this.#chains.set(key, nextChain);
    }
    void nextChain.finally(() => {
      for (const key of normalizedKeys) {
        if (this.#chains.get(key) === nextChain) {
          this.#chains.delete(key);
        }
      }
    });
    await ready;
    try {
      return await operation();
    } finally {
      release?.();
    }
  }
}

/**
 * Bounded parallelism for load-only ingest jobs.
 *
 * A single worker process can parse multiple files at once, then defer shared-state
 * work through bounded queue lanes.
 */
const MAX_CONCURRENT_LOAD_TASKS = computeIngestConcurrency(2, 4);

const MAX_CONCURRENT_FINALIZE_TASKS = computeIngestConcurrency(2, 4);

const ingestLoadQueue = new AsyncTaskQueue('load', MAX_CONCURRENT_LOAD_TASKS);
const ingestFinalizeQueue = new AsyncTaskQueue('finalize', MAX_CONCURRENT_FINALIZE_TASKS);
const graphSyncQueue = new LatestOnlyTaskQueue('graph-sync');
const semanticSyncQueue = new LatestOnlyTaskQueue('semantic-sync');
const persistQueue = new LatestOnlyTaskQueue('persist');
const diagnosticsQueue = new LatestOnlyTaskQueue('diagnostics');
const sampleStateLock = new AsyncLock();
const campaignStateLock = new ScopedAsyncLock();
const pocketStateLock = new ScopedAsyncLock();
const vectorMutationLock = new AsyncLock();
const containerLifecycleLock = new AsyncLock();
let activePipelineRuns = 0;
let pipelineDrainResolvers: (() => void)[] = [];
let activeVectorCollectionReady = false;

let ingestGeneration: IngestGeneration = 0;

function nextIngestGeneration(): IngestGeneration {
  ingestGeneration += 1;
  return ingestGeneration;
}

function bumpActiveMetricsVersion(): void {
  activePocketRuntimeState.metricsVersion += 1;
  // Read-side caches are version-keyed and naturally age out on the next read.
  // Keep commit-time work narrow here and let the next consumer rebuild lazily.
  persistenceMetricsJsonCache = null;
}

function bumpActiveSampleVersion(): void {
  activeSampleRuntimeState.version += 1;
  persistenceSampleJsonCache = null;
}

function bumpActiveGraphVersion(): void {
  activeGraphRuntimeState.version += 1;
  activeGraphRuntimeState.detachedGraphStoreCache = null;
}

function commitGraphRuntimeState(
  snapshot: GraphRuntimeCommitSnapshotType,
  nextSnapshotPromise: Promise<TieredGraphStore | null> | null
): number | null {
  if (ingestGeneration !== snapshot.generation || activeGraphRuntimeState.version !== snapshot.version) {
    bumpActiveGraphVersion();
    return null;
  }
  activeGraphRuntimeState.version += 1;
  activeGraphRuntimeState.detachedGraphStoreCache = nextSnapshotPromise === null ? null : {
    'generation': snapshot.generation,
    'graphVersion': activeGraphRuntimeState.version,
    'promise': nextSnapshotPromise
  };
  return activeGraphRuntimeState.version;
}

function bumpActiveSemanticVersion(): void {
  activeSemanticRuntimeState.version += 1;
  activeSemanticRuntimeState.detachedSemanticSnapshotCache = null;
  activeSemanticRuntimeState.keywordIndexJsonCache = null;
}

function commitSemanticRuntimeState(
  snapshot: SemanticRuntimeCommitSnapshotType,
  nextSnapshotPromise: Promise<SemanticQuerySnapshotType | null> | null,
  applyLiveMutation?: () => void
): number | null {
  if (ingestGeneration !== snapshot.generation || activeSemanticRuntimeState.version !== snapshot.version) {
    applyLiveMutation?.();
    bumpActiveSemanticVersion();
    return null;
  }
  applyLiveMutation?.();
  activeSemanticRuntimeState.version += 1;
  activeSemanticRuntimeState.keywordIndexJsonCache = null;
  activeSemanticRuntimeState.detachedSemanticSnapshotCache = nextSnapshotPromise === null ? null : {
    'generation': snapshot.generation,
    'promise': nextSnapshotPromise,
    'semanticVersion': activeSemanticRuntimeState.version
  };
  return activeSemanticRuntimeState.version;
}

function bumpActiveConfigVersion(): void {
  activeConfigVersion += 1;
}

function isCurrentGeneration(generation: IngestGeneration): boolean {
  return generation === ingestGeneration;
}

function invalidateIngestGeneration(): IngestGeneration {
  return nextIngestGeneration();
}

async function beginPipelineRun(
  container: ServiceContainer,
  generation: IngestGeneration
): Promise<boolean> {
  return await containerLifecycleLock.run(async () => {
    if (!isCurrentGeneration(generation) || activeContainer !== container) {
      return false;
    }
    activePipelineRuns += 1;
    return true;
  });
}

function endPipelineRun(): void {
  if (activePipelineRuns === 0) {
    return;
  }
  activePipelineRuns -= 1;
  if (activePipelineRuns === 0) {
    const resolvers = pipelineDrainResolvers;
    pipelineDrainResolvers = [];
    for (const resolve of resolvers) {
      resolve();
    }
  }
}

async function waitForPipelineRunsToDrain(): Promise<void> {
  while (activePipelineRuns > 0) {
    await new Promise<void>((resolve) => {
      pipelineDrainResolvers.push(resolve);
    });
  }
}

function enqueueIngestLoad(task: IngestLoadTaskType, uploadId: string): void {
  ingestLoadQueue.enqueue(task, uploadId);
}

/**
 * Finalization keeps shared-state and shared-service updates in bounded lanes.
 */
function enqueueIngest(
  task: IngestTaskType,
  uploadId: string,
  onError?: IngestTaskErrorHandlerType,
  errorStage?: IngestStage | (() => IngestStage)
): void {
  ingestFinalizeQueue.enqueue(async () => {
    try {
      await task();
    } catch (err) {
      const error = err instanceof Error ? err : new Error(String(err));
      const stage = typeof errorStage === 'function' ? errorStage() : errorStage;
      logger.error(Log.entry({
        'component': 'worker',
        'context': { 'error': error.message, 'uploadId': uploadId, 'stage': stage ?? 'load' },
        'message': `ingest finalizer task failed for uploadId=${uploadId}: ${error.message}`,
        'operation': 'ingest-queue-error'
      }));
      onError?.(error, stage);
    }
  }, uploadId);
}

function startPostFinalize(
  task: IngestTaskType,
  uploadId: string,
  onError?: IngestTaskErrorHandlerType,
  errorStage?: IngestStage | (() => IngestStage)
): void {
  const safeTask = (async () => {
    try {
      await task();
    } catch (err) {
      const error = err instanceof Error ? err : new Error(String(err));
      const stage = typeof errorStage === 'function' ? errorStage() : errorStage;
      logger.error(Log.entry({
        'component': 'worker',
        'context': { 'error': error.message, 'uploadId': uploadId, 'stage': stage ?? 'embed' },
        'message': `post-finalize task failed for uploadId=${uploadId}: ${error.message}`,
        'operation': 'post-finalize-error'
      }));
      onError?.(error, stage);
    }
  })();
  void safeTask;
}

function postIngestError(
  ctx: WorkerContextType,
  uploadId: string,
  stage: IngestStage,
  message: string
): void {
  ctx.postMessage({
    'message': message,
    'stage': stage,
    'type': 'ingest:error',
    'uploadId': uploadId
  } satisfies Protocol.IngestErrorMsgType);
}

function enqueuePersistence(task: IngestTaskType, label: string): void {
  persistQueue.enqueue(task, label);
}

function enqueueDiagnostics(task: IngestTaskType, label: string): void {
  diagnosticsQueue.enqueue(task, label);
}

function enqueueGraphSync(task: IngestTaskType, label: string): void {
  graphSyncQueue.enqueue(task, label);
}

function enqueueSemanticSync(task: IngestTaskType, label: string): void {
  semanticSyncQueue.enqueue(task, label);
}

type WorkerPersistenceTicketType = {
  readonly 'graphVersion': number;
  readonly 'sampleVersion': number;
  readonly 'semanticVersion': number;
  readonly 'stateVersion': number;
};

type WorkerPersistenceArtifactsTicketType = {
  readonly 'graphVersion': number;
  readonly 'semanticVersion': number;
};

type MetricsDiagnosticsTicketType = {
  readonly 'generation': IngestGeneration;
  readonly 'minBaselineSamples': number;
  readonly 'stateVersion': number;
};

type WorkerPersistenceStateTicketType = {
  readonly 'stateVersion': number;
};

type WorkerPersistenceSampleTicketType = {
  readonly 'sampleVersion': number;
};

type WorkerPersistenceArtifactsType = {
  readonly 'graphNQuads': string;
  readonly 'vecSnapshotJson': { readonly 'semanticVersion': number; readonly 'vecJson': string; };
};

type WorkerPersistenceStateType = {
  readonly 'metricsJson': string;
  readonly 'stateVersion': number;
};

type WorkerPersistenceSampleType = {
  readonly 'sampleJson': string;
  readonly 'sampleVersion': number;
};

type WorkerPersistenceKeywordType = {
  readonly 'keywordJson': string;
  readonly 'semanticVersion': number;
};

function capturePersistenceMetricsJson(): {
  readonly 'metricsJson': string;
  readonly 'stateVersion': number;
} {
  const metricsRef = activePocketRuntimeState.metrics;
  const stateVersion = activePocketRuntimeState.metricsVersion;
  const cached = persistenceMetricsJsonCache;
  if (cached !== null && cached.stateVersion === stateVersion) {
    return cached;
  }
  const metricsJson = JSON.stringify(metricsRef);
  if (
    activePocketRuntimeState.metrics === metricsRef
    && activePocketRuntimeState.metricsVersion === stateVersion
  ) {
    persistenceMetricsJsonCache = { 'metricsJson': metricsJson, 'stateVersion': stateVersion };
  }
  return { 'metricsJson': metricsJson, 'stateVersion': stateVersion };
}

function capturePersistenceSampleJson(): {
  readonly 'sampleJson': string;
  readonly 'sampleVersion': number;
} {
  const sampleVersion = activeSampleRuntimeState.version;
  const cached = persistenceSampleJsonCache;
  if (cached !== null && cached.sampleVersion === sampleVersion) {
    return cached;
  }
  const sampleJson = JSON.stringify(activeSampleRuntimeState.records);
  if (activeSampleRuntimeState.version === sampleVersion) {
    persistenceSampleJsonCache = { 'sampleJson': sampleJson, 'sampleVersion': sampleVersion };
  }
  return { 'sampleJson': sampleJson, 'sampleVersion': sampleVersion };
}

function captureKeywordIndexJson(): {
  readonly 'keywordJson': string;
  readonly 'semanticVersion': number;
} {
  const semanticVersion = activeSemanticRuntimeState.version;
  const cached = activeSemanticRuntimeState.keywordIndexJsonCache;
  if (cached !== null && cached.semanticVersion === semanticVersion) {
    return cached;
  }
  const keywordJson = JSON.stringify(keywordIndex.toJSON());
  if (activeSemanticRuntimeState.version === semanticVersion) {
    activeSemanticRuntimeState.keywordIndexJsonCache = { 'keywordJson': keywordJson, 'semanticVersion': semanticVersion };
  }
  return { 'keywordJson': keywordJson, 'semanticVersion': semanticVersion };
}

function captureWorkerPersistenceTicket(): WorkerPersistenceTicketType {
  return {
    'graphVersion': activeGraphRuntimeState.version,
    'sampleVersion': activeSampleRuntimeState.version,
    'semanticVersion': activeSemanticRuntimeState.version,
    'stateVersion': activePocketRuntimeState.metricsVersion
  };
}

function captureMetricsDiagnosticsTicket(minBaselineSamples: number): MetricsDiagnosticsTicketType {
  return {
    'generation': ingestGeneration,
    'minBaselineSamples': minBaselineSamples,
    'stateVersion': activePocketRuntimeState.metricsVersion
  };
}

function scheduleMetricsDiagnostics(
  ctx: WorkerContextType,
  label: string,
  ticket: MetricsDiagnosticsTicketType
): void {
  enqueueDiagnostics(async () => {
    if (
      !isCurrentGeneration(ticket.generation)
      || activePocketRuntimeState.metricsVersion !== ticket.stateVersion
    ) {
      return;
    }
    postDataGaps(ctx, ticket.minBaselineSamples);
    if (
      !isCurrentGeneration(ticket.generation)
      || activePocketRuntimeState.metricsVersion !== ticket.stateVersion
    ) {
      return;
    }
    postAnomalies(ctx);
  }, label);
}

function prepareWorkerPersistenceState(
  ticket: WorkerPersistenceStateTicketType
): WorkerPersistenceStateType | null {
  const metricsSnapshot = capturePersistenceMetricsJson();
  if (metricsSnapshot.stateVersion !== ticket.stateVersion) {
    return null;
  }
  if (activePocketRuntimeState.metricsVersion !== ticket.stateVersion) {
    return null;
  }
  return metricsSnapshot;
}

function prepareWorkerPersistenceSample(
  ticket: WorkerPersistenceSampleTicketType
): WorkerPersistenceSampleType | null {
  const sampleSnapshot = capturePersistenceSampleJson();
  if (sampleSnapshot.sampleVersion !== ticket.sampleVersion) {
    return null;
  }
  if (activeSampleRuntimeState.version !== ticket.sampleVersion) {
    return null;
  }
  return sampleSnapshot;
}

function prepareWorkerPersistenceKeyword(
  semanticVersion: number
): WorkerPersistenceKeywordType | null {
  const keywordSnapshot = captureKeywordIndexJson();
  if (keywordSnapshot.semanticVersion !== semanticVersion) {
    return null;
  }
  if (activeSemanticRuntimeState.version !== semanticVersion) {
    return null;
  }
  return keywordSnapshot;
}

async function prepareWorkerPersistenceArtifacts(
  ticket: WorkerPersistenceArtifactsTicketType
): Promise<WorkerPersistenceArtifactsType | null> {
  if (
    activeGraphRuntimeState.version !== ticket.graphVersion
    || activeSemanticRuntimeState.version !== ticket.semanticVersion
  ) {
    return null;
  }
  const [graphNQuads, vecSnapshotJson] = await Promise.all([
    captureGraphNQuads(),
    captureVecSnapshotJson()
  ]);
  if (graphNQuads === null || vecSnapshotJson === null) {
    return null;
  }
  if (
    activeGraphRuntimeState.version !== ticket.graphVersion
    || activeSemanticRuntimeState.version !== ticket.semanticVersion
    || vecSnapshotJson.semanticVersion !== ticket.semanticVersion
  ) {
    return null;
  }
  return {
    'graphNQuads': graphNQuads,
    'vecSnapshotJson': vecSnapshotJson
  };
}

function scheduleCurrentWorkerPersistence(
  ctx: typeof workerContext,
  label: string
): void {
  if (persistenceStore === null) {
    postPersistenceStatus(ctx, 'error', null, 'Persistence store is unavailable.');
    return;
  }
  enqueuePersistence(async () => {
    const store = persistenceStore;
    if (store === null) {
      postPersistenceStatus(ctx, 'error', null, 'Persistence store is unavailable.');
      return;
    }
    const persistenceStats = createWorkerPersistenceStats();
    const ticket = captureWorkerPersistenceTicket();

    const metricsJsonStartMs = monotonicNowMs();
    const metricsSnapshot = prepareWorkerPersistenceState({ 'stateVersion': ticket.stateVersion });
    persistenceStats.metricsJsonMs += monotonicNowMs() - metricsJsonStartMs;
    if (metricsSnapshot === null) {
      logger.warn(Log.entry({
        'component': 'worker',
        'context': { 'label': label, 'stateVersion': ticket.stateVersion },
        'message': `persist current-state skipped label=${label} reason=metrics-snapshot`,
        'operation': 'persist-current-skip'
      }));
      return;
    }

    const sampleJsonStartMs = monotonicNowMs();
    const sampleSnapshot = prepareWorkerPersistenceSample({ 'sampleVersion': ticket.sampleVersion });
    persistenceStats.metricsJsonMs += monotonicNowMs() - sampleJsonStartMs;
    if (sampleSnapshot === null) {
      logger.warn(Log.entry({
        'component': 'worker',
        'context': { 'label': label, 'sampleVersion': ticket.sampleVersion },
        'message': `persist current-state skipped label=${label} reason=sample-snapshot`,
        'operation': 'persist-current-skip'
      }));
      return;
    }

    const keywordJsonStartMs = monotonicNowMs();
    const keywordSnapshot = prepareWorkerPersistenceKeyword(ticket.semanticVersion);
    persistenceStats.keywordJsonMs += monotonicNowMs() - keywordJsonStartMs;
    if (keywordSnapshot === null) {
      logger.warn(Log.entry({
        'component': 'worker',
        'context': { 'label': label, 'semanticVersion': ticket.semanticVersion },
        'message': `persist current-state skipped label=${label} reason=keyword-snapshot`,
        'operation': 'persist-current-skip'
      }));
      return;
    }

    const artifactWaitStartMs = monotonicNowMs();
    const preparedArtifacts = await prepareWorkerPersistenceArtifacts({
      'graphVersion': ticket.graphVersion,
      'semanticVersion': ticket.semanticVersion
    });
    persistenceStats.artifactWaitMs += monotonicNowMs() - artifactWaitStartMs;
    if (preparedArtifacts === null) {
      logger.warn(Log.entry({
        'component': 'worker',
        'context': {
          'graphVersion': ticket.graphVersion,
          'label': label,
          'semanticVersion': ticket.semanticVersion
        },
        'message': `persist current-state skipped label=${label} reason=artifacts`,
        'operation': 'persist-current-skip'
      }));
      return;
    }

    if (
      activeGraphRuntimeState.version !== ticket.graphVersion
      || activeSampleRuntimeState.version !== ticket.sampleVersion
      || activeSemanticRuntimeState.version !== ticket.semanticVersion
      || activePocketRuntimeState.metricsVersion !== ticket.stateVersion
      || preparedArtifacts.vecSnapshotJson.semanticVersion !== ticket.semanticVersion
    ) {
      logger.warn(Log.entry({
        'component': 'worker',
        'context': {
          'activeGraphVersion': activeGraphRuntimeState.version,
          'activeMetricsVersion': activePocketRuntimeState.metricsVersion,
          'activeSampleVersion': activeSampleRuntimeState.version,
          'activeSemanticVersion': activeSemanticRuntimeState.version,
          'graphVersion': ticket.graphVersion,
          'label': label,
          'sampleVersion': ticket.sampleVersion,
          'semanticVersion': ticket.semanticVersion,
          'stateVersion': ticket.stateVersion
        },
        'message': `persist current-state skipped label=${label} reason=version-shift`,
        'operation': 'persist-current-skip'
      }));
      return;
    }

    const persistWriteStartMs = monotonicNowMs();
    await WorkerPersistence.persistSnapshot(store, {
      'graphNQuads': preparedArtifacts.graphNQuads,
      'keywordJson': keywordSnapshot.keywordJson,
      'loadedDateWindowJson': JSON.stringify(activeLoadedDateWindow),
      'metricsJson': metricsSnapshot.metricsJson,
      'sampleJson': sampleSnapshot.sampleJson,
      'vecJson': preparedArtifacts.vecSnapshotJson.vecJson
    }, { 'stateVersion': ticket.stateVersion });
    const metadata = await WorkerPersistence.metadata(store);
    postPersistenceStatus(ctx, 'persisted', metadata, null);
    persistenceStats.persistWriteMs += monotonicNowMs() - persistWriteStartMs;
    logger.debug(Log.entry({
      'component': 'worker',
      'context': {
        'artifactWaitMs': persistenceStats.artifactWaitMs,
        'keywordJsonMs': persistenceStats.keywordJsonMs,
        'metricsJsonMs': persistenceStats.metricsJsonMs,
        'persistWriteMs': persistenceStats.persistWriteMs,
        'stateVersion': ticket.stateVersion
      },
      'message': `persist-stage after stateVersion=${String(ticket.stateVersion)}`,
      'operation': 'persist-after'
    }));
  }, `persist-${label}`);
}

/** N3 store for Myrm conversation turns — persists for the worker lifetime. */
const myrmStore = new Store();
const myrmGraph = new MyrmGraph(myrmStore);


// ── Persistence store ─────────────────────────────────────────────────────────

class PersistenceStoreBoot {
  static async open(): Promise<PersistenceStoreInterface> {
    try {
      const store = IndexedDbPersistenceStore.open();
      await store.connect();
      return store;
    } catch {
      const store = new InMemoryPersistenceStore();
      await store.connect();
      return store;
    }
  }
}
let persistenceStore: PersistenceStoreInterface | null = null;

function postPersistenceStatus(
  ctx: typeof workerContext,
  status: Protocol.PersistenceStatusValueType,
  metadata: SnapshotMetadataType | null,
  message: string | null = null
): void {
  ctx.postMessage({
    'expiresAt': metadata?.expiresAt ?? null,
    'message': message,
    'savedAt': metadata?.savedAt ?? null,
    'stateVersion': metadata?.stateVersion ?? null,
    'status': status,
    'type': 'persistence:status'
  } satisfies Protocol.PersistenceStatusMsgType);
}

// ── LLM config (received from the main thread) ────────────────────────────────


/**
 * Latest LLM backend config forwarded from the main thread via `set-llm-config`.
 * Null until the first `set-llm-config` message arrives.
 *
 * The main thread resolves `LlmProvider.resolveConfig()` (which reads
 * localStorage) before each upload and posts the serialisable descriptor here
 * so the worker can instantiate a real adapter without touching localStorage.
 */
let activeLlmConfig: LlmWorkerConfigType | null = null;

type LlmRetryTelemetryType = {
  'degradedCount': number;
  'retryCount': number;
};

/**
 * Constructs a live `LlmClientInterface` from the worker's active LLM config.
 *
 * On success: returns `ProviderInstantiator.instantiate(...)` wrapped in
 * `ResilientLlmClient` (retry + circuit-breaker).
 *
 * Degradation paths:
 *   - config is null → NoopLlmClient (no backend configured / headless).
 *   - instantiate throws → NoopLlmClient.
 *     Common causes: `gemini-nano` requires `window.ai` which is absent in a
 *     Web Worker; `web-llm` requires WebGPU / DOM APIs unavailable in workers.
 *     Both degrade gracefully rather than crashing the pipeline.
 */
class WorkerLlmFactory {
  static create(
    config: LlmWorkerConfigType | null,
    options: {
      'contextLabel'?: string;
      'telemetry'?: LlmRetryTelemetryType;
    } = {}
  ): NoopLlmClient | ResilientLlmClient {
    if (config === null) {
      return new NoopLlmClient();
    }
    try {
      const adapter = ProviderInstantiator.instantiate(config.providerId, {
        'apiKeys': config.apiKeys,
        ...(config.model !== undefined ? { 'model': config.model } : {})
      });
      const circuit = CircuitBreaker.builder()
        .withFailureThreshold(5)
        .withResetTimeoutMs(60_000)
        .build();
      return new ResilientLlmClient(adapter, circuit, {
        'baseBackoffMs': 200,
        'maxAttempts': 3,
        'maxBackoffMs': 5_000,
        'onDegrade': (event) => {
          if (options.telemetry !== undefined) {
            options.telemetry.degradedCount += 1;
          }
          logger.warn(Log.entry({
            'component': 'worker',
            'context': {
              'attemptCount': event.attemptCount,
              'contextLabel': options.contextLabel ?? 'worker-llm',
              'maxAttempts': event.maxAttempts,
              'reason': event.reason
            },
            'message': `llm degraded for ${options.contextLabel ?? 'worker-llm'} (${event.reason})`,
            'operation': 'llm-degrade'
          }));
        },
        'onRetry': (event) => {
          if (options.telemetry !== undefined) {
            options.telemetry.retryCount += 1;
          }
          logger.debug(Log.entry({
            'component': 'worker',
            'context': {
              'attemptNumber': event.attemptNumber,
              'backoffMs': event.backoffMs,
              'contextLabel': options.contextLabel ?? 'worker-llm',
              'maxAttempts': event.maxAttempts,
              'reason': event.reason
            },
            'message': `llm retry scheduled for ${options.contextLabel ?? 'worker-llm'} attempt ${String(event.attemptNumber)}/${String(event.maxAttempts)}`,
            'operation': 'llm-retry'
          }));
        },
      });
    } catch {
      return new NoopLlmClient();
    }
  }
}

// ── Active services accessor ──────────────────────────────────────────────────

/**
 * Returns the DagServices bag when all three phases are prepared (i.e. after
 * at least one full upload cycle), or null when the container is absent or
 * not yet fully prepared. Used by query handlers that need embed + graph.
 */
class ActiveServices {
  static get(): DagServices.Interface | null {
    if (activeContainer === null) {
      return null;
    }
    if (!activeContainer.embedPrepared) {
      return null;
    }
    return activeContainer.services();
  }
}

// ── Pocket → Protocol mapping ────────────────────────────────────────────────

function finiteNumber(value: number | null | undefined): number {
  if (value === null || value === undefined || !Number.isFinite(value)) { return 0; }
  return value;
}

function nonNegative(value: number | null | undefined): number {
  const finite = finiteNumber(value);
  return finite > 0 ? finite : 0;
}

function clamp01(value: number): number {
  if (value < 0) { return 0; }
  if (value > 1) { return 1; }
  return value;
}

function safeRate(numerator: number, denominator: number): number {
  if (denominator <= 0) { return 0; }
  return clamp01(numerator / denominator);
}

function profitRisk(action: Protocol.ProfitActionKindType, confidence: number): Protocol.ProfitRiskType {
  if (confidence < 0.45) { return 'high'; }
  if (action === 'cut' || action === 'scale') {
    return confidence >= 0.75 ? 'medium' : 'high';
  }
  return confidence >= 0.65 ? 'low' : 'medium';
}

function buildProfitMetrics(bucket: GeoSegmentMetrics.Type): Protocol.ProfitMetricsType {
  const counters = bucket.counters;
  const spend = nonNegative(bucket.attributedSpend ?? counters.spend);
  const revenue = nonNegative(counters.revenue + counters.saleValue - counters.refundValue);
  const payout = nonNegative(counters.payout);
  const qualityDenominator = Math.max(counters.postbackCount, counters.leadCount, counters.totalCount);
  const leadDenominator = Math.max(counters.leadCount, counters.totalCount);
  const totalDenominator = counters.totalCount;
  const reportedConversions = nonNegative(counters.reportedConversions);
  const postbacks = nonNegative(counters.postbackCount);
  const truthGapRate = reportedConversions > 0
    ? clamp01(Math.max(0, reportedConversions - postbacks) / reportedConversions)
    : 0;
  return {
    'approvedLeadRate': bucket.metrics.approvedLeadRate,
    'complaintRate': safeRate(counters.complaintCount, totalDenominator),
    'confidence': clamp01(bucket.metrics.confidence ?? 0),
    'cpl': bucket.metrics.cpl,
    'duplicateRate': safeRate(counters.duplicateCount, leadDenominator),
    'margin': bucket.metrics.margin,
    'payout': payout,
    'rejectionRate': safeRate(counters.rejectedCount, qualityDenominator),
    'revenue': revenue,
    'revenuePerLead': bucket.metrics.revenuePerLead,
    'spend': spend,
    'suppressionRate': safeRate(counters.unsubscribeCount + counters.complaintCount, totalDenominator),
    'truthGapRate': truthGapRate
  };
}

function buildProfitAction(bucket: GeoSegmentMetrics.Type, metrics: Protocol.ProfitMetricsType): Protocol.ProfitActionType {
  const tier = bucket.metrics.tier ?? 'uncertain';
  const confidence = metrics.confidence;
  const margin = metrics.margin ?? metrics.revenue - metrics.spend;
  const qualityDrag = metrics.spend * clamp01(metrics.rejectionRate + metrics.duplicateRate + metrics.suppressionRate + metrics.truthGapRate);
  const missingSignals = bucket.metrics.signals === null
    ? 7
    : Object.values(bucket.metrics.signals).filter((value) => { return value === null; }).length;
  const uncertaintySpend = metrics.spend * clamp01((missingSignals / 7) + (1 - confidence));

  let action: Protocol.ProfitActionKindType = 'test';
  let expectedImpact = Math.max(0, margin * 0.2, metrics.spend * 0.1 * confidence);
  let impactKind: Protocol.ProfitImpactKindType = 'gain';
  let reason = 'Mixed evidence; run a scoped test before moving budget.';

  if (tier === 'poison' || (metrics.spend > 0 && margin < 0 && confidence >= 0.45)) {
    action = 'cut';
    expectedImpact = Math.max(qualityDrag, Math.abs(Math.min(0, margin)), metrics.spend * confidence);
    impactKind = 'save';
    reason = 'Downstream quality and margin evidence point to wasted spend.';
  } else if (metrics.rejectionRate >= 0.25 && metrics.spend > 0 && confidence >= 0.45) {
    action = 'negotiate';
    expectedImpact = Math.max(qualityDrag, metrics.spend * metrics.rejectionRate * confidence);
    impactKind = 'recover';
    reason = 'Rejected postbacks are high enough to support a source or publisher dispute.';
  } else if (tier === 'scale' && margin > 0 && confidence >= 0.55) {
    action = 'scale';
    expectedImpact = Math.max(margin * confidence, metrics.revenuePerLead !== null ? metrics.revenuePerLead * bucket.counters.approvedCount * confidence : 0);
    impactKind = 'gain';
    reason = 'Approved downstream value and margin support adding budget.';
  } else if (confidence < 0.55 || missingSignals >= 3 || metrics.truthGapRate >= 0.35) {
    action = 'investigate';
    expectedImpact = Math.max(uncertaintySpend, qualityDrag);
    impactKind = 'resolve';
    reason = 'Missing or conflicting signals are blocking a confident budget decision.';
  }

  return {
    'action': action,
    'confidence': confidence,
    'expectedImpact': Number.isFinite(expectedImpact) ? Math.max(0, expectedImpact) : 0,
    'impactKind': impactKind,
    'reason': reason,
    'risk': profitRisk(action, confidence)
  };
}

function discoveryMetricVector(pocket: Protocol.GeoSegmentMetricsType): readonly number[] {
  const metrics = pocket.profitMetrics;
  return [
    pocket.score,
    metrics?.confidence ?? pocket.score,
    metrics?.approvedLeadRate ?? 0,
    metrics?.rejectionRate ?? 0,
    metrics?.duplicateRate ?? 0,
    metrics?.suppressionRate ?? 0,
    metrics?.truthGapRate ?? 0,
    metrics?.spend !== undefined && metrics.spend > 0 && metrics.margin !== null
      ? clamp01((metrics.margin / metrics.spend + 1) / 2)
      : 0
  ];
}

function cosineSimilarity(left: readonly number[], right: readonly number[]): number {
  let dot = 0;
  let leftNorm = 0;
  let rightNorm = 0;
  const len = Math.min(left.length, right.length);
  for (let i = 0; i < len; i++) {
    const leftValue = left[i] ?? 0;
    const rightValue = right[i] ?? 0;
    dot += leftValue * rightValue;
    leftNorm += leftValue * leftValue;
    rightNorm += rightValue * rightValue;
  }
  if (leftNorm <= 0 || rightNorm <= 0) { return 0; }
  return clamp01(dot / (Math.sqrt(leftNorm) * Math.sqrt(rightNorm)));
}

function discoveryDimensionTokens(pocket: Protocol.GeoSegmentMetricsType): string[] {
  const result: string[] = [];
  const add = (dimension: string, value: string | null): void => {
    if (value === null || value.length === 0) { return; }
    result.push(`${dimension}=${value}`);
  };
  add('source', pocket.source);
  add('offer', pocket.offer);
  add('page', pocket.page);
  add('device', pocket.device);
  add('daypart', pocket.daypart);
  add('country', pocket.country);
  for (const campaignId of pocket.campaignIds.slice(0, 8)) {
    add('campaign', campaignId);
  }
  return result;
}

function sharedDiscoveryDimensions(left: Protocol.GeoSegmentMetricsType, right: Protocol.GeoSegmentMetricsType): string[] {
  const leftValues = discoveryDimensionTokens(left);
  const rightValues = new Set(discoveryDimensionTokens(right));
  const shared: string[] = [];
  for (const token of leftValues) {
    if (rightValues.has(token)) {
      shared.push(token);
    }
  }
  return shared;
}

function discoveryGraphPath(sharedDimensions: readonly string[]): string {
  if (sharedDimensions.length === 0) {
    return 'pocket -> vector-similar peer';
  }
  const path = sharedDimensions.slice(0, 4).join(' -> ');
  return `pocket -> ${path} -> peer`;
}

function profitDiscoveryPeer(
  peer: Protocol.GeoSegmentMetricsType,
  score: number,
  sharedDimensions: readonly string[],
  reason: string
): Protocol.ProfitDiscoveryPeerType {
  const action = ProfitActions.of(peer);
  return {
    'action': action.action,
    'expectedImpact': action.expectedImpact,
    'graphPath': discoveryGraphPath(sharedDimensions),
    'pocketId': peer.pocketId,
    'reason': reason,
    'score': score,
    'sharedDimensions': [...sharedDimensions]
  };
}

function topDiscoveryPeers(peers: Protocol.ProfitDiscoveryPeerType[]): Protocol.ProfitDiscoveryPeerType[] {
  peers.sort((a, b) => {
    const scoreDelta = b.score - a.score;
    return scoreDelta !== 0 ? scoreDelta : b.expectedImpact - a.expectedImpact;
  });
  return peers.slice(0, 3);
}

function buildDiscoveryNeighbors(pockets: readonly Protocol.GeoSegmentMetricsType[]): Map<string, ProfitDiscoveryNeighborType[]> {
  const byKey = new Map<string, Protocol.GeoSegmentMetricsType[]>();
  for (const pocket of pockets) {
    for (const token of discoveryDimensionTokens(pocket)) {
      const rows = byKey.get(token) ?? [];
      rows.push(pocket);
      byKey.set(token, rows);
    }
  }
  const result = new Map<string, ProfitDiscoveryNeighborType[]>();
  for (const pocket of pockets) {
    const candidates = new Map<string, { 'pocket': Protocol.GeoSegmentMetricsType; 'sharedDimensions': Set<string> }>();
    for (const token of discoveryDimensionTokens(pocket)) {
      const rows = byKey.get(token) ?? [];
      for (const peer of rows) {
        if (peer.pocketId === pocket.pocketId) { continue; }
        const entry = candidates.get(peer.pocketId) ?? { 'pocket': peer, 'sharedDimensions': new Set<string>() };
        entry.sharedDimensions.add(token);
        candidates.set(peer.pocketId, entry);
      }
    }
    result.set(pocket.pocketId, [...candidates.values()].map((entry) => {
      return { 'pocket': entry.pocket, 'sharedDimensions': [...entry.sharedDimensions] };
    }));
  }
  return result;
}

function buildProfitDiscoveryForPocket(
  pocket: Protocol.GeoSegmentMetricsType,
  graphNeighbors: readonly ProfitDiscoveryNeighborType[],
  scalePool: readonly Protocol.GeoSegmentMetricsType[],
  poisonPool: readonly Protocol.GeoSegmentMetricsType[]
): Protocol.ProfitDiscoveryType {
  const pocketVector = discoveryMetricVector(pocket);
  const contaminationPeers: Protocol.ProfitDiscoveryPeerType[] = [];
  for (const neighbor of graphNeighbors) {
    const peerAction = ProfitActions.of(neighbor.pocket).action;
    const peerMetrics = neighbor.pocket.profitMetrics;
    const contaminationScore = clamp01(
      (neighbor.sharedDimensions.length / 5) +
      (peerMetrics?.rejectionRate ?? 0) +
      (peerMetrics?.suppressionRate ?? 0) +
      (peerMetrics?.truthGapRate ?? 0)
    );
    if ((peerAction === 'cut' || peerAction === 'negotiate' || neighbor.pocket.tier === 'poison') && contaminationScore > 0.35) {
      contaminationPeers.push(profitDiscoveryPeer(
        neighbor.pocket,
        contaminationScore,
        neighbor.sharedDimensions,
        'Shared source, geo, page, offer, or daypart links this pocket to contaminated traffic.'
      ));
    }
  }

  const scalePeers: Protocol.ProfitDiscoveryPeerType[] = [];
  for (const peer of scalePool) {
    if (peer.pocketId === pocket.pocketId) { continue; }
    const shared = sharedDiscoveryDimensions(pocket, peer);
    const similarity = cosineSimilarity(pocketVector, discoveryMetricVector(peer));
    const score = clamp01(similarity * 0.75 + Math.min(shared.length, 4) * 0.0625);
    if (score >= 0.6) {
      scalePeers.push(profitDiscoveryPeer(
        peer,
        score,
        shared,
        'Metric-vector similarity links this pocket to proven scale traffic.'
      ));
    }
  }

  const poisonPeers: Protocol.ProfitDiscoveryPeerType[] = [];
  for (const peer of poisonPool) {
    if (peer.pocketId === pocket.pocketId) { continue; }
    const shared = sharedDiscoveryDimensions(pocket, peer);
    const similarity = cosineSimilarity(pocketVector, discoveryMetricVector(peer));
    const score = clamp01(similarity * 0.7 + Math.min(shared.length, 4) * 0.075);
    if (score >= 0.6) {
      poisonPeers.push(profitDiscoveryPeer(
        peer,
        score,
        shared,
        'Metric-vector similarity links this pocket to known poison traffic.'
      ));
    }
  }

  return {
    'contaminationRadius': topDiscoveryPeers(contaminationPeers),
    'poisonLookalikes': topDiscoveryPeers(poisonPeers),
    'scaleLookalikes': topDiscoveryPeers(scalePeers)
  };
}

let profitDiscoveryVersion = -1;
let pocketSemanticIndexVersion = -1;
const POCKET_SEMANTIC_EMBED_BATCH_SIZE = 32;

async function yieldToWorkerEventLoop(): Promise<void> {
  await new Promise<void>((resolve) => {
    globalThis.setTimeout(resolve, 0);
  });
}

function refreshProfitDiscovery(): void {
  if (profitDiscoveryVersion === activePocketRuntimeState.metricsVersion) { return; }
  const pockets = [...activePocketRuntimeState.projections.values()];
  if (pockets.length === 0) {
    profitDiscoveryVersion = activePocketRuntimeState.metricsVersion;
    return;
  }
  const graphNeighborMap = buildDiscoveryNeighbors(pockets);
  const scalePool = pockets
    .filter((pocket) => { return ProfitActions.of(pocket).action === 'scale' || pocket.tier === 'scale'; })
    .sort(ProfitActions.compareExpectedImpactDesc)
    .slice(0, 80);
  const poisonPool = pockets
    .filter((pocket) => {
      const action = ProfitActions.of(pocket).action;
      return action === 'cut' || action === 'negotiate' || pocket.tier === 'poison';
    })
    .sort(ProfitActions.compareExpectedImpactDesc)
    .slice(0, 80);
  for (const pocket of pockets) {
    activePocketRuntimeState.projections.set(pocket.pocketId, {
      ...pocket,
      'profitDiscovery': buildProfitDiscoveryForPocket(
        pocket,
        graphNeighborMap.get(pocket.pocketId) ?? [],
        scalePool,
        poisonPool
      )
    });
  }
  aggregateDeltaCache = null;
  profitDiscoveryVersion = activePocketRuntimeState.metricsVersion;
}

function pocketMoneyLabel(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(value)) {
    return '$0';
  }
  const rounded = Math.abs(value) >= 100 ? value.toFixed(0) : value.toFixed(2);
  return `$${rounded}`;
}

function pocketSemanticText(pocket: Protocol.GeoSegmentMetricsType): string {
  const action = ProfitActions.of(pocket);
  const metrics = pocket.profitMetrics;
  const discovery = pocket.profitDiscovery;
  const parts = [
    `profit pocket ${pocket.pocketId}`,
    `tier ${pocket.tier}`,
    `score ${pocket.score.toFixed(3)}`,
    `leads ${pocket.count.toString()}`,
    `country ${pocket.country}`,
    `source ${pocket.source ?? 'unknown'}`,
    `device ${pocket.device ?? 'unknown'}`,
    `page ${pocket.page ?? 'unknown'}`,
    `offer ${pocket.offer ?? 'unknown'}`,
    `daypart ${pocket.daypart ?? 'unknown'}`,
    `campaigns ${pocket.campaignIds.length > 0 ? pocket.campaignIds.join(' ') : 'unknown'}`
  ];
  parts.push(
    `action ${action.action}`,
    `impact ${action.impactKind} ${pocketMoneyLabel(action.expectedImpact)}`,
    `confidence ${(action.confidence * 100).toFixed(0)} percent`,
    `risk ${action.risk}`,
    action.reason
  );
  if (metrics !== undefined) {
    parts.push(
      `spend ${pocketMoneyLabel(metrics.spend)}`,
      `revenue ${pocketMoneyLabel(metrics.revenue)}`,
      `margin ${pocketMoneyLabel(metrics.margin)}`,
      `approved rate ${((metrics.approvedLeadRate ?? 0) * 100).toFixed(0)} percent`,
      `rejection rate ${(metrics.rejectionRate * 100).toFixed(0)} percent`,
      `duplicate rate ${(metrics.duplicateRate * 100).toFixed(0)} percent`,
      `suppression rate ${(metrics.suppressionRate * 100).toFixed(0)} percent`,
      `truth gap ${(metrics.truthGapRate * 100).toFixed(0)} percent`
    );
  }
  if (discovery !== undefined) {
    const peerIds = [
      ...discovery.contaminationRadius,
      ...discovery.scaleLookalikes,
      ...discovery.poisonLookalikes
    ].map((peer) => { return peer.pocketId; });
    if (peerIds.length > 0) {
      parts.push(`graph vector peers ${peerIds.join(' ')}`);
    }
  }
  return parts.join(' | ');
}

async function indexPocketSemanticDocuments(
  services: DagServices.Interface,
  pocketIds: readonly string[] | undefined
): Promise<number> {
  refreshProfitDiscovery();
  if (pocketIds === undefined && pocketSemanticIndexVersion === activePocketRuntimeState.metricsVersion) {
    return 0;
  }
  const pockets = pocketIds === undefined
    ? [...activePocketRuntimeState.projections.values()]
    : pocketIds
      .map((pocketId) => { return activePocketRuntimeState.projections.get(pocketId); })
      .filter((pocket): pocket is Protocol.GeoSegmentMetricsType => { return pocket !== undefined; });
  if (pockets.length === 0) {
    if (pocketIds === undefined) {
      pocketSemanticIndexVersion = activePocketRuntimeState.metricsVersion;
    }
    return 0;
  }
  const collection = services.config.vectorCollection;
  const ready = await EmbedStage.ensureCollection(services);
  if (!ready) {
    return 0;
  }
  const items: EmbeddedItemType[] = [];
  for (let offset = 0; offset < pockets.length; offset += POCKET_SEMANTIC_EMBED_BATCH_SIZE) {
    await yieldToWorkerEventLoop();
    const pocketBatch = pockets.slice(offset, offset + POCKET_SEMANTIC_EMBED_BATCH_SIZE);
    const texts = pocketBatch.map(pocketSemanticText);
    const vectors = await services.embedder.embedBatch(texts);
    for (let i = 0; i < pocketBatch.length; i++) {
      const pocket = pocketBatch[i];
      const text = texts[i];
      const vector = vectors[i];
      if (pocket === undefined || text === undefined || vector === undefined) {
        continue;
      }
      items.push({
        'id': `pocket:${pocket.pocketId}`,
        'metadata': {
          'pocketCount': pocket.count,
          'pocketId': pocket.pocketId,
          'semanticKind': 'pocket'
        },
        'text': text,
        'vector': new Float32Array(vector)
      });
    }
  }
  if (items.length === 0) {
    return 0;
  }
  const publisher = new AppendOnlyVectorPublisher(services.vecStore, collection);
  publisher.publish(items, items.map((item) => { return { 'id': item.id, 'text': item.text ?? '' }; }));
  await publisher.drain();
  if (pocketIds === undefined) {
    pocketSemanticIndexVersion = activePocketRuntimeState.metricsVersion;
  }
  return items.length;
}

async function refreshPocketSemanticDocuments(
  services: DagServices.Interface | null,
  pocketIds: readonly string[] | undefined,
  contextLabel: string
): Promise<number> {
  if (services === null) {
    return 0;
  }
  try {
    return await indexPocketSemanticDocuments(services, pocketIds);
  } catch (err) {
    const error = err instanceof Error ? err : new Error(String(err));
    logger.warn(Log.entry({
      'component': 'worker',
      'context': { 'error': error.message },
      'message': `pocket semantic index skipped for ${contextLabel}: ${error.message}`,
      'operation': 'pocket-semantic-index'
    }));
    return 0;
  }
}

function campaignIdsForPocket(pocketId: string): string[] {
  const ids = activeCampaignRuntimeState.state.pocketToCampaignIds.get(pocketId);
  if (ids === undefined) { return []; }
  return [...ids].sort().slice(0, 16);
}

function bucketToPocket(
  pocketId: string,
  bucket: GeoSegmentMetrics.Type
): Protocol.GeoSegmentMetricsType {
  const coord = PocketCoord.resolve(
    bucket.dimensionKey.country,
    bucket.dimensionKey.geohash
  );
  const profitMetrics = buildProfitMetrics(bucket);
  return {
    'campaignIds': campaignIdsForPocket(pocketId),
    'count': bucket.counters.totalCount,
    'country': bucket.dimensionKey.country,
    'daypart': bucket.dimensionKey.daypart !== null ? String(bucket.dimensionKey.daypart) : null,
    'device': bucket.dimensionKey.device,
    'geoType': coord.geoType,
    'geohashCell': bucket.dimensionKey.geohash,
    'lat': coord.lat,
    'lng': coord.lng,
    'offer': bucket.facets.offerIds.length === 1 ? bucket.facets.offerIds[0]! : null,
    'page': bucket.dimensionKey.page,
    'pocketId': pocketId,
    'profitAction': buildProfitAction(bucket, profitMetrics),
    'profitMetrics': profitMetrics,
    'sampleIris': [...bucket.sampleIris],
    'score': bucket.metrics.trafficQuality ?? 0,
    'source': bucket.platforms.length > 0 ? bucket.platforms.join(', ') : null,
    'sourceRows': [...(bucket.sourceRows ?? [])],
    'tier': bucket.metrics.tier ?? 'uncertain'
  };
}

// ── Fold merge (for streaming deltas within an upload) ───────────────────────

class FoldAccumulator {
  static merge(
    target: GeoSegmentMetrics.FoldAccumulatorType,
    source: GeoSegmentMetrics.FoldAccumulatorType
  ): void {
    for (const [key, bucket] of Object.entries(source)) {
      const existing = target[key];
      if (existing === undefined) {
        target[key] = {
          ...bucket,
          'facets': { 'offerIds': [...bucket.facets.offerIds], 'regions': [...bucket.facets.regions] },
          'platforms': [...bucket.platforms],
          'sampleIris': [...bucket.sampleIris],
          'sourceRows': [...(bucket.sourceRows ?? [])]
        };
      } else {
        existing.sourceRows ??= [];
        existing.counters.approvalLatencyCount += bucket.counters.approvalLatencyCount;
        existing.counters.approvalLatencyMsSum += bucket.counters.approvalLatencyMsSum;
        existing.counters.approvedCount += bucket.counters.approvedCount;
        existing.counters.clickCount += bucket.counters.clickCount;
        existing.counters.complaintCount += bucket.counters.complaintCount;
        existing.counters.duplicateCount += bucket.counters.duplicateCount;
        existing.counters.leadCount += bucket.counters.leadCount;
        existing.counters.payout += bucket.counters.payout;
        existing.counters.postbackCount += bucket.counters.postbackCount;
        existing.counters.refundValue += bucket.counters.refundValue;
        existing.counters.rejectedCount += bucket.counters.rejectedCount;
        existing.counters.reportedConversions += bucket.counters.reportedConversions;
        existing.counters.revenue += bucket.counters.revenue;
        existing.counters.saleValue += bucket.counters.saleValue;
        existing.counters.spend += bucket.counters.spend;
        existing.counters.totalCount += bucket.counters.totalCount;
        existing.counters.unsubscribeCount += bucket.counters.unsubscribeCount;
        existing.counters.validContactCount += bucket.counters.validContactCount;
        // attributedSpend and metrics are intentionally NOT merged here.
        // SpendReattribution.rescoreAll (called right after every
        // FoldAccumulator.merge) recomputes both, for every bucket, from the
        // full cross-upload campaign accumulator — attribution requires
        // cross-platform data (an ad-spend file joined to an affiliate-click
        // file) that may not both be present in either upload's own bucket
        // alone (F-LIVE-1).
        const remaining = 20 - existing.sampleIris.length;
        if (remaining > 0) {
          existing.sampleIris.push(...bucket.sampleIris.slice(0, remaining));
        }
        const sourceRowRemaining = 20 - existing.sourceRows.length;
        if (sourceRowRemaining > 0) {
          existing.sourceRows.push(...(bucket.sourceRows ?? []).slice(0, sourceRowRemaining));
        }
        existing.updatedAt = Math.max(existing.updatedAt, bucket.updatedAt);
        // Union platforms and facets (insertion-ordered, deduplicated)
        for (const p of bucket.platforms) {
          if (!existing.platforms.includes(p)) { existing.platforms.push(p); }
        }
        for (const r of bucket.facets.regions) {
          if (!existing.facets.regions.includes(r)) { existing.facets.regions.push(r); }
        }
        for (const o of bucket.facets.offerIds) {
          if (!existing.facets.offerIds.includes(o)) { existing.facets.offerIds.push(o); }
        }
      }
    }
  }
}

type CampaignStateType = {
  'campaignAcc': GeoSegmentMetrics.CampaignAccumulatorsType;
  'pocketToCampaignIds': Map<string, Set<string>>;
  'campaignToPocketIds': Map<string, Set<string>>;
  'campaignTotalClicks': SpendAttribution.CampaignTotalClicksType;
};

type PocketRuntimeStateType = {
  'metrics': GeoSegmentMetrics.FoldAccumulatorType;
  'metricsVersion': number;
  'projections': Map<string, Protocol.GeoSegmentMetricsType>;
  'versions': Map<string, number>;
};

type ProfitDiscoveryNeighborType = {
  readonly 'pocket': Protocol.GeoSegmentMetricsType;
  readonly 'sharedDimensions': string[];
};

type SampleRuntimeStateType = {
  'recordIriIndex': Map<string, { 'lat': number; 'lng': number; 'pocketId': string }>;
  'recordPocketIriIndex': Map<string, Set<string>>;
  'recordPocketRecordsIndex': Map<string, GeoSegmentMetrics.SampleRecordsType>;
  'records': GeoSegmentMetrics.SampleRecordsType;
  'version': number;
};

type CampaignRuntimeStateType = {
  'state': CampaignStateType;
  'versions': Map<string, number>;
};

type PreparedCampaignCommitPlanType = {
  readonly 'commitPlan': Awaited<ReturnType<typeof ParallelCampaignCommitPlanner.plan>>;
  readonly 'deferredPocketIds': ReadonlySet<string>;
  readonly 'freshness': ReadonlyMap<string, number>;
  readonly 'lockCampaignIds': ReadonlySet<string>;
};

type PreparedDeferredPocketReattributionType = {
  readonly 'campaignIds': ReadonlySet<string>;
  readonly 'campaignVersionSnapshot': ReadonlyMap<string, number>;
  readonly 'configVersion': number;
  readonly 'metricsSnapshot': GeoSegmentMetrics.FoldAccumulatorType;
  readonly 'pocketProjectionUpdates': ReadonlyMap<string, Protocol.GeoSegmentMetricsType | null>;
  readonly 'pocketVersionSnapshot': ReadonlyMap<string, number>;
  readonly 'rescoredPocketIds': readonly string[];
  readonly 'rescoredPocketIdSet': ReadonlySet<string>;
};

type PreparedTouchSampleStateType = {
  readonly 'sampleRecordIriIndexSnapshot': ReadonlyMap<string, { 'lat': number; 'lng': number; 'pocketId': string }>;
  readonly 'sampleRecordIdsSnapshot': ReadonlySet<string>;
  readonly 'sampleRecordPocketIriIndexSnapshot': ReadonlyMap<string, ReadonlySet<string>>;
  readonly 'sampleRecordPocketRecordsIndexSnapshot': ReadonlyMap<string, GeoSegmentMetrics.SampleRecordsType>;
  readonly 'sampleRecordsSnapshot': GeoSegmentMetrics.SampleRecordsType;
  readonly 'sampleVersion': number;
};

type TouchedFinalizeFreshnessSnapshotType = {
  readonly 'campaignVersionSnapshot': ReadonlyMap<string, number>;
  readonly 'configVersion': number;
  readonly 'pocketVersionSnapshot': ReadonlyMap<string, number>;
};

type PreparedTouchedFinalizeStateType = {
  readonly 'campaignIds': ReadonlySet<string>;
  readonly 'deriveStats': {
    readonly 'indexPlanMs': number;
    readonly 'iriUpdateMs': number;
    readonly 'recordCommitMs': number;
  };
  readonly 'freshness': TouchedFinalizeFreshnessSnapshotType;
  readonly 'metricsSnapshot': GeoSegmentMetrics.FoldAccumulatorType;
  readonly 'pocketProjectionUpdates': ReadonlyMap<string, Protocol.GeoSegmentMetricsType | null>;
  readonly 'sampleCommitPayload': PreparedSampleCommitPayloadType;
  readonly 'samplePocketVersionSnapshot': ReadonlyMap<string, number>;
};

type CommittedTouchedFinalizeStateType = {
  readonly 'metricsSnapshot': GeoSegmentMetrics.FoldAccumulatorType;
  readonly 'samplePocketVersionSnapshot': ReadonlyMap<string, number>;
};

type SampleCommitFreshnessType =
  | 'generation-stale'
  | 'ready'
  | 'sample-stale'
  | 'touched-stale';

type TouchedFinalizeFreshnessType =
  | 'campaign-stale'
  | 'config-stale'
  | 'generation-stale'
  | 'pocket-stale'
  | 'ready';

type CampaignCommitFreshnessType =
  | 'campaign-stale'
  | 'generation-stale'
  | 'ready';

type PreparedSampleCommitPayloadType = {
  readonly 'dedupedSampleRecords': GeoSegmentMetrics.SampleRecordsType;
  readonly 'nextRecordIds': Set<string>;
  readonly 'nextRecordIriIndex': Map<string, { 'lat': number; 'lng': number; 'pocketId': string }>;
  readonly 'nextRecordPocketIriIndex': Map<string, Set<string>>;
  readonly 'nextRecordPocketRecordsIndex': Map<string, GeoSegmentMetrics.SampleRecordsType>;
  readonly 'nextRecords': GeoSegmentMetrics.SampleRecordsType;
};

type TouchSampleRetryStateType = {
  readonly 'sampleCommitPayload': PreparedSampleCommitPayloadType;
  readonly 'samplePrepared': PreparedTouchSampleStateType;
  readonly 'touchedCommitted': CommittedTouchedFinalizeStateType;
  readonly 'touchedPrepared': PreparedTouchedFinalizeStateType;
};

type FinalizeRetryContextType = {
  'campaignCommitted': {
    readonly 'deferredPocketIds': ReadonlySet<string>;
    readonly 'elapsedMs': number;
    readonly 'recordCount': number;
    readonly 'rejects': RejectCapture.Type[];
    readonly 'rowsProcessed': number;
  } | 'campaign-stale' | null;
  'deferredReattributionPreparedPromise': Promise<PreparedDeferredPocketReattributionType | 'retry'> | undefined;
  'samplePrepared': PreparedTouchSampleStateType | null;
  'touchSampleState': TouchSampleRetryStateType | null;
  'touchedCommitted': CommittedTouchedFinalizeStateType | 'campaign-stale' | 'config-stale' | 'pocket-stale' | null;
  'touchedPrepared': PreparedTouchedFinalizeStateType | 'retry' | null;
};

function createFinalizeRetryContext(): FinalizeRetryContextType {
  return {
    'campaignCommitted': null,
    'deferredReattributionPreparedPromise': undefined,
    'samplePrepared': null,
    'touchSampleState': null,
    'touchedCommitted': null,
    'touchedPrepared': null
  };
}

function createEmptyPocketRuntimeState(): PocketRuntimeStateType {
  return {
    'metrics': {},
    'metricsVersion': 0,
    'projections': new Map<string, Protocol.GeoSegmentMetricsType>(),
    'versions': new Map<string, number>()
  };
}

function prepareSampleCommitPayload(
  touchDerivedState: Awaited<ReturnType<typeof ParallelFinalizeDeriver.derive>>['response']
): PreparedSampleCommitPayloadType {
  return {
    'dedupedSampleRecords': touchDerivedState.sampleRecordCommitPlan.dedupedSampleRecords,
    'nextRecordIds': new Set(touchDerivedState.sampleRecordCommitPlan.nextSampleRecordIds),
    'nextRecordIriIndex': touchDerivedState.sampleRecordIndexCommitPlan.nextSampleRecordIriIndex,
    'nextRecordPocketIriIndex': touchDerivedState.sampleRecordIndexCommitPlan.nextSampleRecordPocketIriIndex,
    'nextRecordPocketRecordsIndex': touchDerivedState.sampleRecordIndexCommitPlan.nextSampleRecordPocketRecordsIndex,
    'nextRecords': [...touchDerivedState.sampleRecordCommitPlan.nextSampleRecords]
  };
}

function classifySampleCommitFreshness(
  generation: IngestGeneration,
  samplePrepared: PreparedTouchSampleStateType,
  touchedCommitted: CommittedTouchedFinalizeStateType
): SampleCommitFreshnessType {
  if (!isCurrentGeneration(generation)) {
    return 'generation-stale';
  }
  if (!areScopedVersionsCurrent(touchedCommitted.samplePocketVersionSnapshot, activePocketRuntimeState.versions)) {
    return 'touched-stale';
  }
  if (activeSampleRuntimeState.version !== samplePrepared.sampleVersion) {
    return 'sample-stale';
  }
  return 'ready';
}

function classifyCampaignCommitFreshness(
  generation: IngestGeneration,
  prepared: PreparedCampaignCommitPlanType
): CampaignCommitFreshnessType {
  if (!isCurrentGeneration(generation)) {
    return 'generation-stale';
  }
  if (!areScopedVersionsCurrent(prepared.freshness, activeCampaignRuntimeState.versions)) {
    return 'campaign-stale';
  }
  return 'ready';
}

function classifyTouchedFinalizeFreshness(
  generation: IngestGeneration,
  touchedPrepared: PreparedTouchedFinalizeStateType
): TouchedFinalizeFreshnessType {
  if (!isCurrentGeneration(generation)) {
    return 'generation-stale';
  }
  if (!areScopedVersionsCurrent(
    touchedPrepared.freshness.campaignVersionSnapshot,
    activeCampaignRuntimeState.versions
  )) {
    return 'campaign-stale';
  }
  if (activeConfigVersion !== touchedPrepared.freshness.configVersion) {
    return 'config-stale';
  }
  if (!areScopedVersionsCurrent(touchedPrepared.freshness.pocketVersionSnapshot, activePocketRuntimeState.versions)) {
    return 'pocket-stale';
  }
  return 'ready';
}

function createEmptySampleRuntimeState(): SampleRuntimeStateType {
  return {
    'recordIriIndex': new Map<string, { 'lat': number; 'lng': number; 'pocketId': string }>(),
    'recordPocketIriIndex': new Map<string, Set<string>>(),
    'recordPocketRecordsIndex': new Map<string, GeoSegmentMetrics.SampleRecordsType>(),
    'records': [],
    'version': 0
  };
}

async function restoreSampleRuntimeState(
  records: GeoSegmentMetrics.SampleRecordsType,
  metrics: GeoSegmentMetrics.FoldAccumulatorType
): Promise<void> {
  if (records.length === 0) {
    activeSampleRuntimeState = createEmptySampleRuntimeState();
    return;
  }
  const pocketIds = new Set(Object.keys(metrics));
  const derivedState = await ParallelFinalizeDeriver.derive({
    'candidateSampleRecords': records,
    'existingSampleRecordIds': new Set<string>(),
    'existingSampleRecordIriIndex': new Map<string, { 'lat': number; 'lng': number; 'pocketId': string }>(),
    'existingSampleRecordPocketIriIndex': new Map<string, ReadonlySet<string>>(),
    'existingSampleRecordPocketRecordsIndex': new Map<string, GeoSegmentMetrics.SampleRecordsType>(),
    'existingSampleRecords': [],
    'metrics': metrics,
    'pocketIds': pocketIds,
    'recordClamp': records.length
  });
  const derived = derivedState.response;
  commitSampleRuntimeState(
    [...derived.sampleRecordCommitPlan.nextSampleRecords],
    derived.sampleRecordIndexCommitPlan.nextSampleRecordIriIndex,
    derived.sampleRecordIndexCommitPlan.nextSampleRecordPocketIriIndex,
    derived.sampleRecordIndexCommitPlan.nextSampleRecordPocketRecordsIndex
  );
}

function createEmptyCampaignState(): CampaignStateType {
  return {
    'campaignAcc': {
      'campaignCellClicks': {},
      'campaignSpend': {}
    },
    'campaignToPocketIds': new Map<string, Set<string>>(),
    'campaignTotalClicks': {},
    'pocketToCampaignIds': new Map<string, Set<string>>()
  };
}

function createEmptyCampaignRuntimeState(): CampaignRuntimeStateType {
  return {
    'state': createEmptyCampaignState(),
    'versions': new Map<string, number>()
  };
}

type CampaignDeltaType = {
  readonly 'changedCampaignIds': ReadonlySet<string>;
  readonly 'changedPocketIds': ReadonlySet<string>;
};

type CampaignStateSnapshotType = {
  readonly 'commitPocketToCampaignIds': ReadonlyMap<string, ReadonlySet<string>>;
  readonly 'commitCampaignSpend': Readonly<Record<string, number>>;
  readonly 'commitCampaignToPocketIds': ReadonlyMap<string, ReadonlySet<string>>;
  readonly 'commitCampaignTotalClicks': Readonly<SpendAttribution.CampaignTotalClicksType>;
  readonly 'impactedCampaignCellClicks': Readonly<Record<string, Record<string, number>>>;
  readonly 'impactedCampaignSpend': Readonly<Record<string, number>>;
  readonly 'impactedCampaignTotalClicks': Readonly<SpendAttribution.CampaignTotalClicksType>;
};

type CampaignStateSelectionType = {
  readonly 'campaignAcc': GeoSegmentMetrics.CampaignAccumulatorsType;
  readonly 'pocketToCampaignIds': ReadonlyMap<string, ReadonlySet<string>>;
  readonly 'campaignToPocketIds': ReadonlyMap<string, ReadonlySet<string>>;
  readonly 'campaignTotalClicks': Readonly<SpendAttribution.CampaignTotalClicksType>;
  readonly 'changedCampaignIds': ReadonlySet<string>;
  readonly 'impactedPocketIds': ReadonlySet<string>;
};

type PocketCampaignStateSnapshotType = {
  readonly 'campaignAcc': GeoSegmentMetrics.CampaignAccumulatorsType;
  readonly 'campaignIds': ReadonlySet<string>;
  readonly 'campaignTotalClicks': SpendAttribution.CampaignTotalClicksType;
};

type CampaignCommitPlanType = {
  readonly 'campaignAccUpdates': GeoSegmentMetrics.CampaignAccumulatorsType;
  readonly 'pocketToCampaignIdsUpdates': ReadonlyMap<string, ReadonlySet<string>>;
  readonly 'campaignToPocketIdsUpdates': ReadonlyMap<string, ReadonlySet<string>>;
  readonly 'campaignTotalClicksUpdates': SpendAttribution.CampaignTotalClicksType;
  readonly 'rescoreCampaignAcc': GeoSegmentMetrics.CampaignAccumulatorsType;
  readonly 'rescoreCampaignTotalClicks': SpendAttribution.CampaignTotalClicksType;
  readonly 'changedCampaignIds': ReadonlySet<string>;
  readonly 'changedPocketIds': ReadonlySet<string>;
  readonly 'impactedPocketIds': ReadonlySet<string>;
};

function cloneBucketMetrics(
  metrics: GeoSegmentMetrics.MetricsType
): GeoSegmentMetrics.MetricsType {
  return {
    ...metrics,
    'signals': metrics.signals === null ? null : { ...metrics.signals }
  };
}

function cloneBucket(bucket: GeoSegmentMetrics.Type): GeoSegmentMetrics.Type {
  return {
    ...bucket,
    'clickSeries': [...bucket.clickSeries],
    'counters': { ...bucket.counters },
    'cplSeries': [...bucket.cplSeries],
    'dimensionKey': { ...bucket.dimensionKey },
    'facets': {
      'offerIds': [...bucket.facets.offerIds],
      'regions': [...bucket.facets.regions]
    },
    'metrics': cloneBucketMetrics(bucket.metrics),
    'platforms': [...bucket.platforms],
    'sampleIris': [...bucket.sampleIris],
    'sourceRows': [...(bucket.sourceRows ?? [])]
  };
}

function captureMetricBucketRefs(
  source: GeoSegmentMetrics.FoldAccumulatorType,
  pocketIds: ReadonlySet<string>
): GeoSegmentMetrics.FoldAccumulatorType {
  const captured: GeoSegmentMetrics.FoldAccumulatorType = {};
  for (const pocketId of pocketIds) {
    const bucket = source[pocketId];
    if (bucket !== undefined) {
      captured[pocketId] = bucket;
    }
  }
  return captured;
}

function cloneAllMetricBuckets(
  source: GeoSegmentMetrics.FoldAccumulatorType
): GeoSegmentMetrics.FoldAccumulatorType {
  const cloned: GeoSegmentMetrics.FoldAccumulatorType = {};
  for (const [pocketId, bucket] of Object.entries(source)) {
    cloned[pocketId] = cloneBucket(bucket);
  }
  return cloned;
}

function cloneMetricBucketsForPocketIds(
  source: GeoSegmentMetrics.FoldAccumulatorType,
  pocketIds: ReadonlySet<string>
): GeoSegmentMetrics.FoldAccumulatorType {
  const cloned: GeoSegmentMetrics.FoldAccumulatorType = {};
  for (const pocketId of pocketIds) {
    const bucket = source[pocketId];
    if (bucket !== undefined) {
      cloned[pocketId] = cloneBucket(bucket);
    }
  }
  return cloned;
}

function applyCampaignCommitPlan(
  plan: CampaignCommitPlanType
): void {
  const nextPocketToCampaignIds = new Map(activeCampaignRuntimeState.state.pocketToCampaignIds);
  for (const [pocketId, campaignIds] of plan.pocketToCampaignIdsUpdates) {
    nextPocketToCampaignIds.set(pocketId, new Set(campaignIds));
  }

  const nextCampaignToPocketIds = new Map(activeCampaignRuntimeState.state.campaignToPocketIds);
  for (const [campaignId, pocketIds] of plan.campaignToPocketIdsUpdates) {
    nextCampaignToPocketIds.set(campaignId, new Set(pocketIds));
  }

  activeCampaignRuntimeState.state = {
    'campaignAcc': {
      'campaignCellClicks': {
        ...activeCampaignRuntimeState.state.campaignAcc.campaignCellClicks,
        ...plan.campaignAccUpdates.campaignCellClicks
      },
      'campaignSpend': {
        ...activeCampaignRuntimeState.state.campaignAcc.campaignSpend,
        ...plan.campaignAccUpdates.campaignSpend
      }
    },
    'campaignToPocketIds': nextCampaignToPocketIds,
    'campaignTotalClicks': {
      ...activeCampaignRuntimeState.state.campaignTotalClicks,
      ...plan.campaignTotalClicksUpdates
    },
    'pocketToCampaignIds': nextPocketToCampaignIds
  };
}

// ── Cross-upload spend re-attribution (F-LIVE-1) ─────────────────────────────

class SpendReattribution {
  /**
   * Re-runs `SpendAttribution.attribute` + `BucketScore.derive` over the
   * supplied pocket set in `metrics`, using the current campaign indexes and
   * config.
   *
   * Attribution is a join across an ad-spend accumulator and an
   * affiliate-click accumulator for the same campaign — the two frequently
   * arrive in separate upload messages, so a bucket's attribution can only
   * be resolved (or can change) once the persisted, cross-upload
   * `campaignAcc` has both sides. Historical buckets can still be affected by
   * a later upload, but only if they share a campaign with that upload's new
   * spend or click-distribution deltas.
   *
   * Pure given its inputs — calling this twice with an unchanged `metrics`/
   * `campaignAcc`/`config` produces byte-identical output and an empty
   * `changed` list (idempotent).
   *
   * @returns pocketIds whose derived `metrics` actually changed this pass.
   */
  static async rescorePockets(
    metrics: GeoSegmentMetrics.FoldAccumulatorType,
    campaignAcc: GeoSegmentMetrics.CampaignAccumulatorsType,
    campaignTotalClicks: SpendAttribution.CampaignTotalClicksType,
    config: ConfigEntity.Type,
    pocketIds: ReadonlySet<string>
  ): Promise<string[]> {
    return await ParallelPocketRescorer.rescore(
      metrics,
      campaignAcc,
      campaignTotalClicks,
      config,
      pocketIds
    );
  }
}

function buildCampaignDelta(
  source: GeoSegmentMetrics.CampaignAccumulatorsType
): CampaignDeltaType {
  const changedCampaignIds = new Set<string>();
  const changedPocketIds = new Set<string>();

  for (const [campaignId, spend] of Object.entries(source.campaignSpend)) {
    if (spend === 0) {
      continue;
    }
    changedCampaignIds.add(campaignId);
  }

  for (const [bucketKey, clickMap] of Object.entries(source.campaignCellClicks)) {
    for (const [campaignId, clicks] of Object.entries(clickMap)) {
      if (clicks === 0) {
        continue;
      }
      changedCampaignIds.add(campaignId);
      changedPocketIds.add(bucketKey);
    }
  }

  return {
    'changedCampaignIds': changedCampaignIds,
    'changedPocketIds': changedPocketIds
  };
}

async function prepareCampaignCommitPlan(
  campaignState: CampaignStateType,
  campaignVersions: ReadonlyMap<string, number>,
  campaignDelta: CampaignDeltaType,
  campaignAccumulators: GeoSegmentMetrics.CampaignAccumulatorsType,
  touchedPocketIds: ReadonlySet<string>
): Promise<PreparedCampaignCommitPlanType> {
  const campaignStateSelection = captureCampaignStateSelection(campaignState, campaignDelta);
  const campaignVersionSnapshot = captureScopedVersions(
    campaignStateSelection.changedCampaignIds,
    campaignVersions
  );
  const campaignStateSnapshot = materializeCampaignStateSnapshot(
    campaignStateSelection,
    campaignDelta
  );
  const commitPlan = await ParallelCampaignCommitPlanner.plan({
    'delta': {
      'changedCampaignIds': [...campaignDelta.changedCampaignIds],
      'changedPocketIds': [...campaignDelta.changedPocketIds]
    },
    'snapshot': campaignStateSnapshot,
    'source': campaignAccumulators
  });
  const deferredPocketIds = new Set<string>();
  for (const pocketId of commitPlan.impactedPocketIds) {
    if (!touchedPocketIds.has(pocketId)) {
      deferredPocketIds.add(pocketId);
    }
  }
  return {
    'commitPlan': commitPlan,
    'deferredPocketIds': deferredPocketIds,
    'freshness': campaignVersionSnapshot,
    'lockCampaignIds': new Set(campaignStateSelection.changedCampaignIds)
  };
}

async function prepareDeferredPocketReattribution(
  pocketIds: ReadonlySet<string>,
  expectedCampaignIds: ReadonlySet<string> | null
): Promise<PreparedDeferredPocketReattributionType | 'retry'> {
  const campaignStateSnapshot = capturePocketCampaignStateSnapshot(activeCampaignRuntimeState.state, pocketIds);
  const campaignIds = expectedCampaignIds !== null
    ? new Set(expectedCampaignIds)
    : campaignStateSnapshot.campaignIds;
  if (expectedCampaignIds !== null && !sameStringSet(campaignStateSnapshot.campaignIds, campaignIds)) {
    return 'retry';
  }
  const campaignVersionSnapshot = captureScopedVersions(
    campaignIds,
    activeCampaignRuntimeState.versions
  );
  const configVersion = activeConfigVersion;
  const pocketVersionSnapshot = captureScopedVersions(
    pocketIds,
    activePocketRuntimeState.versions
  );
  const metricsSnapshot = cloneMetricBucketsForPocketIds(activePocketRuntimeState.metrics, pocketIds);
  const rescoredPocketIds = await SpendReattribution.rescorePockets(
    metricsSnapshot,
    campaignStateSnapshot.campaignAcc,
    campaignStateSnapshot.campaignTotalClicks,
    activeConfig,
    pocketIds
  );
  const rescoredPocketIdSet = new Set(rescoredPocketIds);
  return {
    'campaignIds': campaignIds,
    'campaignVersionSnapshot': campaignVersionSnapshot,
    'configVersion': configVersion,
    'metricsSnapshot': metricsSnapshot,
    'pocketProjectionUpdates': buildPocketProjectionUpdates(
      metricsSnapshot,
      rescoredPocketIdSet
    ),
    'pocketVersionSnapshot': pocketVersionSnapshot,
    'rescoredPocketIds': rescoredPocketIds,
    'rescoredPocketIdSet': rescoredPocketIdSet
  };
}

function prepareTouchSampleState(generation: IngestGeneration): PreparedTouchSampleStateType | null {
  if (!isCurrentGeneration(generation)) {
    return null;
  }
  return {
    'sampleRecordIriIndexSnapshot': activeSampleRuntimeState.recordIriIndex,
    'sampleRecordIdsSnapshot': buildSampleRecordIdSet(activeSampleRuntimeState.records),
    'sampleRecordPocketIriIndexSnapshot': activeSampleRuntimeState.recordPocketIriIndex,
    'sampleRecordPocketRecordsIndexSnapshot': activeSampleRuntimeState.recordPocketRecordsIndex,
    'sampleRecordsSnapshot': activeSampleRuntimeState.records,
    'sampleVersion': activeSampleRuntimeState.version
  };
}

async function prepareCommittedSampleCommitPayload(
  touchedPocketIds: ReadonlySet<string>,
  candidateSampleRecords: GeoSegmentMetrics.SampleRecordsType,
  metricsSnapshot: GeoSegmentMetrics.FoldAccumulatorType,
  recordClamp: number,
  samplePrepared: PreparedTouchSampleStateType,
  finalizeCommitStats?: FinalizeCommitStatsType
): Promise<PreparedSampleCommitPayloadType> {
  const deriveStartMs = monotonicNowMs();
  const touchDerivedState = await ParallelFinalizeDeriver.derive({
    'candidateSampleRecords': candidateSampleRecords,
    'existingSampleRecordIds': samplePrepared.sampleRecordIdsSnapshot,
    'existingSampleRecordIriIndex': samplePrepared.sampleRecordIriIndexSnapshot,
    'existingSampleRecordPocketIriIndex': samplePrepared.sampleRecordPocketIriIndexSnapshot,
    'existingSampleRecordPocketRecordsIndex': samplePrepared.sampleRecordPocketRecordsIndexSnapshot,
    'existingSampleRecords': samplePrepared.sampleRecordsSnapshot,
    'metrics': metricsSnapshot,
    'pocketIds': touchedPocketIds,
    'recordClamp': recordClamp
  });
  finalizeCommitStats !== undefined && (finalizeCommitStats.deriveMs += monotonicNowMs() - deriveStartMs);
  return prepareSampleCommitPayload(touchDerivedState.response);
}

function createTouchSampleRetryState(
  touchedPrepared: PreparedTouchedFinalizeStateType,
  touchedCommitted: CommittedTouchedFinalizeStateType,
  samplePrepared: PreparedTouchSampleStateType
): TouchSampleRetryStateType {
  return {
    'sampleCommitPayload': touchedPrepared.sampleCommitPayload,
    'samplePrepared': samplePrepared,
    'touchedCommitted': touchedCommitted,
    'touchedPrepared': touchedPrepared
  };
}

async function refreshTouchSampleRetryStateSample(
  state: TouchSampleRetryStateType,
  generation: IngestGeneration,
  touchedPocketIds: ReadonlySet<string>,
  candidateSampleRecords: GeoSegmentMetrics.SampleRecordsType,
  recordClamp: number,
  finalizeCommitStats?: FinalizeCommitStatsType
): Promise<TouchSampleRetryStateType | null> {
  const nextSamplePrepared = prepareTouchSampleState(generation);
  if (nextSamplePrepared === null) {
    return null;
  }
  return {
    ...state,
    'sampleCommitPayload': await prepareCommittedSampleCommitPayload(
      touchedPocketIds,
      candidateSampleRecords,
      state.touchedCommitted.metricsSnapshot,
      recordClamp,
      nextSamplePrepared,
      finalizeCommitStats
    ),
    'samplePrepared': nextSamplePrepared
  };
}

async function prepareTouchedFinalizeState(
  touchedPocketIds: ReadonlySet<string>,
  candidateSampleRecords: GeoSegmentMetrics.SampleRecordsType,
  incomingMetrics: GeoSegmentMetrics.FoldAccumulatorType,
  recordClamp: number,
  samplePrepared: PreparedTouchSampleStateType,
  finalizeCommitStats?: FinalizeCommitStatsType
): Promise<PreparedTouchedFinalizeStateType | 'retry'> {
  const touchedCampaignStateSnapshot = capturePocketCampaignStateSnapshot(
    activeCampaignRuntimeState.state,
    touchedPocketIds
  );
  const campaignIds = touchedCampaignStateSnapshot.campaignIds;
  const campaignVersionSnapshot = captureScopedVersions(
    campaignIds,
    activeCampaignRuntimeState.versions
  );
  const configVersion = activeConfigVersion;
  const pocketVersionSnapshot = captureScopedVersions(
    touchedPocketIds,
    activePocketRuntimeState.versions
  );
  const samplePocketVersionSnapshot = captureBumpedScopedVersions(
    touchedPocketIds,
    activePocketRuntimeState.versions
  );
  const patchBuildStartMs = monotonicNowMs();
  const touchedMetricsSnapshotForCommit = buildFinalizeMetricsPatch(
    incomingMetrics,
    captureMetricBucketRefs(activePocketRuntimeState.metrics, touchedPocketIds)
  );
  finalizeCommitStats !== undefined && (finalizeCommitStats.patchBuildMs += monotonicNowMs() - patchBuildStartMs);
  const deriveStartMs = monotonicNowMs();
  const touchDerivedStatePromise = ParallelFinalizeDeriver.derive({
    'candidateSampleRecords': candidateSampleRecords,
    'existingSampleRecordIds': samplePrepared.sampleRecordIdsSnapshot,
    'existingSampleRecordIriIndex': samplePrepared.sampleRecordIriIndexSnapshot,
    'existingSampleRecordPocketIriIndex': samplePrepared.sampleRecordPocketIriIndexSnapshot,
    'existingSampleRecordPocketRecordsIndex': samplePrepared.sampleRecordPocketRecordsIndexSnapshot,
    'existingSampleRecords': samplePrepared.sampleRecordsSnapshot,
    'metrics': touchedMetricsSnapshotForCommit,
    'pocketIds': touchedPocketIds,
    'recordClamp': recordClamp
  });
  const rescoreStartMs = monotonicNowMs();
  await SpendReattribution.rescorePockets(
    touchedMetricsSnapshotForCommit,
    touchedCampaignStateSnapshot.campaignAcc,
    touchedCampaignStateSnapshot.campaignTotalClicks,
    activeConfig,
    touchedPocketIds
  );
  finalizeCommitStats !== undefined && (finalizeCommitStats.rescoreMs += monotonicNowMs() - rescoreStartMs);
  const touchDerivedState = await touchDerivedStatePromise;
  const { response: touchDerivedStateResponse, stats: deriveStats } = touchDerivedState;
  finalizeCommitStats !== undefined && (finalizeCommitStats.deriveMs += monotonicNowMs() - deriveStartMs);
  return {
    'campaignIds': campaignIds,
    'deriveStats': deriveStats,
    'freshness': {
      'campaignVersionSnapshot': campaignVersionSnapshot,
      'configVersion': configVersion,
      'pocketVersionSnapshot': pocketVersionSnapshot
    },
    'metricsSnapshot': touchedMetricsSnapshotForCommit,
    'pocketProjectionUpdates': buildPocketProjectionUpdates(
      touchedMetricsSnapshotForCommit,
      touchedPocketIds
    ),
    'sampleCommitPayload': prepareSampleCommitPayload(touchDerivedStateResponse),
    'samplePocketVersionSnapshot': samplePocketVersionSnapshot,
  };
}

function captureCampaignStateSelection(
  baseState: CampaignStateType,
  delta: CampaignDeltaType
): CampaignStateSelectionType {
  const impactedPocketIds = new Set<string>(delta.changedPocketIds);

  for (const campaignId of delta.changedCampaignIds) {
    const pocketIds = baseState.campaignToPocketIds.get(campaignId) ?? new Set<string>();
    for (const pocketId of pocketIds) {
      impactedPocketIds.add(pocketId);
    }
  }

  const impactedCampaignIds = new Set<string>(delta.changedCampaignIds);
  for (const pocketId of impactedPocketIds) {
    const campaignIds = baseState.pocketToCampaignIds.get(pocketId) ?? new Set<string>();
    for (const campaignId of campaignIds) {
      impactedCampaignIds.add(campaignId);
    }
  }

  return {
    'campaignAcc': baseState.campaignAcc,
    'pocketToCampaignIds': baseState.pocketToCampaignIds,
    'campaignToPocketIds': baseState.campaignToPocketIds,
    'campaignTotalClicks': baseState.campaignTotalClicks,
    'changedCampaignIds': impactedCampaignIds,
    'impactedPocketIds': impactedPocketIds
  };
}

function materializeCampaignStateSnapshot(
  selection: CampaignStateSelectionType,
  delta: CampaignDeltaType
): CampaignStateSnapshotType {
  const commitPocketToCampaignIds = new Map<string, ReadonlySet<string>>();
  const commitCampaignSpend: Record<string, number> = {};
  const commitCampaignTotalClicks: SpendAttribution.CampaignTotalClicksType = {};
  const commitCampaignToPocketIds = new Map<string, ReadonlySet<string>>();
  for (const pocketId of delta.changedPocketIds) {
    commitPocketToCampaignIds.set(pocketId, new Set(selection.pocketToCampaignIds.get(pocketId) ?? []));
  }
  for (const campaignId of delta.changedCampaignIds) {
    commitCampaignSpend[campaignId] = selection.campaignAcc.campaignSpend[campaignId] ?? 0;
    commitCampaignTotalClicks[campaignId] = selection.campaignTotalClicks[campaignId] ?? 0;
    commitCampaignToPocketIds.set(campaignId, new Set(selection.campaignToPocketIds.get(campaignId) ?? []));
  }

  const impactedCampaignCellClicks: Record<string, Record<string, number>> = {};
  for (const pocketId of selection.impactedPocketIds) {
    impactedCampaignCellClicks[pocketId] = { ...(selection.campaignAcc.campaignCellClicks[pocketId] ?? {}) };
  }

  const impactedCampaignSpend: Record<string, number> = {};
  const impactedCampaignTotalClicks: SpendAttribution.CampaignTotalClicksType = {};
  for (const campaignId of selection.changedCampaignIds) {
    impactedCampaignSpend[campaignId] = selection.campaignAcc.campaignSpend[campaignId] ?? 0;
    impactedCampaignTotalClicks[campaignId] = selection.campaignTotalClicks[campaignId] ?? 0;
  }

  return {
    'commitPocketToCampaignIds': commitPocketToCampaignIds,
    'commitCampaignSpend': commitCampaignSpend,
    'commitCampaignToPocketIds': commitCampaignToPocketIds,
    'commitCampaignTotalClicks': commitCampaignTotalClicks,
    'impactedCampaignCellClicks': impactedCampaignCellClicks,
    'impactedCampaignSpend': impactedCampaignSpend,
    'impactedCampaignTotalClicks': impactedCampaignTotalClicks
  };
}

function capturePocketCampaignStateSnapshot(
  baseState: CampaignStateType,
  pocketIds: ReadonlySet<string>
): PocketCampaignStateSnapshotType {
  const campaignIds = new Set<string>();
  const campaignCellClicks: Record<string, Record<string, number>> = {};
  for (const pocketId of pocketIds) {
    const clickMap = baseState.campaignAcc.campaignCellClicks[pocketId];
    if (clickMap !== undefined) {
      campaignCellClicks[pocketId] = { ...clickMap };
      for (const campaignId of Object.keys(clickMap)) {
        campaignIds.add(campaignId);
      }
    }
    const pocketCampaignIds = baseState.pocketToCampaignIds.get(pocketId);
    if (pocketCampaignIds !== undefined) {
      for (const campaignId of pocketCampaignIds) {
        campaignIds.add(campaignId);
      }
    }
  }

  const campaignSpend: Record<string, number> = {};
  const campaignTotalClicks: SpendAttribution.CampaignTotalClicksType = {};
  for (const campaignId of campaignIds) {
    campaignSpend[campaignId] = baseState.campaignAcc.campaignSpend[campaignId] ?? 0;
    campaignTotalClicks[campaignId] = baseState.campaignTotalClicks[campaignId] ?? 0;
  }

  return {
    'campaignAcc': {
      'campaignCellClicks': campaignCellClicks,
      'campaignSpend': campaignSpend
    },
    'campaignIds': campaignIds,
    'campaignTotalClicks': campaignTotalClicks
  };
}

function sameStringSet(left: ReadonlySet<string>, right: ReadonlySet<string>): boolean {
  if (left.size !== right.size) {
    return false;
  }
  for (const value of left) {
    if (!right.has(value)) {
      return false;
    }
  }
  return true;
}

// ── Keyword index refresh ─────────────────────────────────────────────────────

async function refreshKeywordIndex(services: DagServices.Interface): Promise<void> {
  const semanticSnapshot = captureSemanticRuntimeCommitSnapshot();
  const collection = services.config.vectorCollection;
  let itemCount = 0;
  try {
    itemCount = await services.vecStore.count(collection);
  } catch { /* default 0 */ }
  if (itemCount === 0) {
    const nextSnapshotPromise = (async () => {
      const vecSnapshot = await captureVecStoreSnapshot();
      if (vecSnapshot === null) {
        return null;
      }
      return {
        'keywordIndex': MiniSearch.loadJSON(
          JSON.stringify(keywordIndex.toJSON()),
          createKeywordIndexOptions()
        ),
        'vecStore': InMemoryVecStore.restore(vecSnapshot)
      };
    })();
    commitSemanticRuntimeState(semanticSnapshot, nextSnapshotPromise, () => {
      keywordIndex.removeAll();
    });
    return;
  }
  let allResults: Awaited<ReturnType<typeof services.vecStore.query>> = [];
  try {
    allResults = await services.vecStore.query(
      collection,
      new Float32Array(services.embedder.dimensions).fill(0),
      itemCount
    );
  } catch { /* default [] */ }
  const docs: { 'id': string; 'text': string }[] = [];
  for (const item of allResults) {
    if (item.text !== undefined) {
      docs.push({ 'id': item.id, 'text': item.text });
    }
  }
  const nextSnapshotPromise = (async () => {
    const vecSnapshot = await captureVecStoreSnapshot();
    if (vecSnapshot === null) {
      return null;
    }
    return {
      'keywordIndex': MiniSearch.loadJSON(
        JSON.stringify(keywordIndex.toJSON()),
        createKeywordIndexOptions()
      ),
      'vecStore': InMemoryVecStore.restore(vecSnapshot)
    };
  })();
  commitSemanticRuntimeState(semanticSnapshot, nextSnapshotPromise, () => {
    keywordIndex.removeAll();
    if (docs.length > 0) {
      KeywordIndex.upsertAll(keywordIndex, docs);
    }
  });
}


// ── Post the aggregate — full set, or only the given genuinely-changed buckets ──

/**
 * Posts `aggregate:delta`. With no `pocketIds`, posts every bucket (used after
 * a cap change or a persisted-state restore, where any bucket could be
 * affected). With `pocketIds`, posts only those buckets (F-PERF-4) — used
 * after a single upload's fold merge, where the caller already knows exactly
 * which bucket keys that upload touched; the reducer already merges per-pocket
 * (`AGGREGATE_DELTA` sets each pocket individually into its Map), so a
 * genuine delta is sufficient and multi-file bulk generation no longer
 * re-clones the full accumulated pocket set once per file.
 */
function postAggregateDelta(ctx: WorkerContextType, pocketIds?: readonly string[]): void {
  refreshProfitDiscovery();
  const pockets: Protocol.GeoSegmentMetricsType[] = [];
  if (pocketIds === undefined) {
    const cached = aggregateDeltaCache;
    if (cached !== null && cached.metricsVersion === activePocketRuntimeState.metricsVersion) {
      ctx.postMessage({ 'pockets': cached.pockets, 'type': 'aggregate:delta' } satisfies Protocol.AggregateDeltaMsgType);
      return;
    }
    for (const pocket of activePocketRuntimeState.projections.values()) {
      pockets.push(pocket);
    }
    aggregateDeltaCache = { 'metricsVersion': activePocketRuntimeState.metricsVersion, 'pockets': pockets };
  } else {
    for (const pocketId of pocketIds) {
      const pocket = activePocketRuntimeState.projections.get(pocketId);
      if (pocket === undefined) { continue; }
      pockets.push(pocket);
    }
  }
  ctx.postMessage({ 'pockets': pockets, 'type': 'aggregate:delta' } satisfies Protocol.AggregateDeltaMsgType);
}

function postDataGaps(ctx: WorkerContextType, minBaselineSamples: number): void {
  const cached = dataGapsCache;
  if (
    cached !== null
    && cached.metricsVersion === activePocketRuntimeState.metricsVersion
    && cached.minBaselineSamples === minBaselineSamples
  ) {
    ctx.postMessage({
      'gaps': cached.gaps,
      'globalWarnings': cached.globalWarnings,
      'lowSamplePocketIds': cached.lowSamplePocketIds,
      'type': 'data:gap'
    } satisfies Protocol.DataGapsMsgType);
    return;
  }
  const result = ComputeDataGaps.fromFold(activePocketRuntimeState.metrics, minBaselineSamples);
  const allGaps: DataGap.Type[] = [];
  for (const bucketGaps of result.gaps.values()) {
    for (const gap of bucketGaps) {
      allGaps.push(gap);
    }
  }
  const globalWarnings = [...result.globalWarnings];
  const lowSamplePocketIds = [...result.lowSamplePocketIds];
  dataGapsCache = {
    'gaps': allGaps,
    'globalWarnings': globalWarnings,
    'lowSamplePocketIds': lowSamplePocketIds,
    'metricsVersion': activePocketRuntimeState.metricsVersion,
    'minBaselineSamples': minBaselineSamples
  };
  ctx.postMessage({
    'gaps': allGaps,
    'globalWarnings': globalWarnings,
    'lowSamplePocketIds': lowSamplePocketIds,
    'type': 'data:gap'
  } satisfies Protocol.DataGapsMsgType);
}

function postAnomalies(ctx: WorkerContextType): void {
  const cached = anomaliesCache;
  if (cached !== null && cached.metricsVersion === activePocketRuntimeState.metricsVersion) {
    ctx.postMessage({
      'anomalies': cached.anomalies,
      'type': 'anomaly:detected'
    } satisfies Protocol.AnomalyDetectedMsgType);
    return;
  }
  const pockets: AnomalyDetector.ScoredPocketType[] = [];
  for (const [pocketId, bucket] of Object.entries(activePocketRuntimeState.metrics)) {
    pockets.push({ 'metrics': bucket.metrics, 'pocketId': pocketId });
  }
  const anomalies = AnomalyDetector.detect(pockets);
  anomaliesCache = { 'anomalies': anomalies, 'metricsVersion': activePocketRuntimeState.metricsVersion };
  // Anomalies surface as an in-app toast via the ANOMALIES_DETECTED FSM event —
  // no external delivery (no Slack/Discord; consistent with RT-1 zero-origin).
  ctx.postMessage({
    'anomalies': anomalies,
    'type': 'anomaly:detected'
  } satisfies Protocol.AnomalyDetectedMsgType);
}

function rebuildAllPocketProjections(): void {
  const nextPocketProjections = new Map<string, Protocol.GeoSegmentMetricsType>();
  for (const [pocketId, bucket] of Object.entries(activePocketRuntimeState.metrics)) {
    nextPocketProjections.set(pocketId, bucketToPocket(pocketId, bucket));
  }
  activePocketRuntimeState.projections = nextPocketProjections;
}

function buildFinalizeMetricsPatch(
  incomingMetrics: GeoSegmentMetrics.FoldAccumulatorType,
  existingMetricBucketRefs: GeoSegmentMetrics.FoldAccumulatorType
): GeoSegmentMetrics.FoldAccumulatorType {
  const metricsPatch = cloneAllMetricBuckets(existingMetricBucketRefs);
  FoldAccumulator.merge(metricsPatch, incomingMetrics);
  return metricsPatch;
}

function applyPocketProjectionUpdates(
  target: Map<string, Protocol.GeoSegmentMetricsType>,
  updates: ReadonlyMap<string, Protocol.GeoSegmentMetricsType | null>
): void {
  for (const [pocketId, pocket] of updates) {
    if (pocket === null) {
      target.delete(pocketId);
      continue;
    }
    target.set(pocketId, pocket);
  }
}

function buildPocketProjectionUpdates(
  metrics: GeoSegmentMetrics.FoldAccumulatorType,
  pocketIds: ReadonlySet<string>
): ReadonlyMap<string, Protocol.GeoSegmentMetricsType | null> {
  const updates = new Map<string, Protocol.GeoSegmentMetricsType | null>();
  for (const pocketId of pocketIds) {
    const bucket = metrics[pocketId];
    if (bucket === undefined) {
      updates.set(pocketId, null);
      continue;
    }
    updates.set(pocketId, bucketToPocket(pocketId, bucket));
  }
  return updates;
}

function commitPocketRuntimeState(
  metricsPatch: Readonly<GeoSegmentMetrics.FoldAccumulatorType>,
  changedPocketIds: ReadonlySet<string>,
  pocketProjectionUpdates: ReadonlyMap<string, Protocol.GeoSegmentMetricsType | null>
): void {
  for (const pocketId of changedPocketIds) {
    const nextBucket = metricsPatch[pocketId];
    if (nextBucket === undefined) {
      delete activePocketRuntimeState.metrics[pocketId];
      continue;
    }
    activePocketRuntimeState.metrics[pocketId] = nextBucket;
  }
  bumpScopedVersions(changedPocketIds, activePocketRuntimeState.versions);
  applyPocketProjectionUpdates(activePocketRuntimeState.projections, pocketProjectionUpdates);
  bumpActiveMetricsVersion();
}

function commitSampleRuntimeState(
  nextRecords: GeoSegmentMetrics.SampleRecordsType,
  nextRecordIriIndex: Map<string, { 'lat': number; 'lng': number; 'pocketId': string }>,
  nextRecordPocketIriIndex: Map<string, Set<string>>,
  nextRecordPocketRecordsIndex: Map<string, GeoSegmentMetrics.SampleRecordsType>
): void {
  activeSampleRuntimeState.records = nextRecords;
  activeSampleRuntimeState.recordIriIndex = nextRecordIriIndex;
  activeSampleRuntimeState.recordPocketIriIndex = nextRecordPocketIriIndex;
  activeSampleRuntimeState.recordPocketRecordsIndex = nextRecordPocketRecordsIndex;
  bumpActiveSampleVersion();
}

async function runDeferredPocketReattribution(
  ctx: WorkerContextType,
  generation: IngestGeneration,
  uploadId: string,
  pocketIds: ReadonlySet<string>,
  preparedPromise?: Promise<PreparedDeferredPocketReattributionType | 'retry'>
): Promise<void> {
  const MAX_DEFERRED_REATTRIBUTION_RETRIES = 64;
  let retryCount = 0;
  const diagnosticsTicket = captureMetricsDiagnosticsTicket(
    ConfigEntity.CONFIG_DEFAULTS.sourceEval.minBaselineSamples
  );
  if (pocketIds.size === 0) {
    if (!isCurrentGeneration(generation)) {
      return;
    }
    logger.debug(Log.entry({
      'component': 'worker',
      'context': { 'pocketCount': 0, 'rescoredCount': 0, 'uploadId': uploadId },
      'message': `deferred reattribution after uploadId=${uploadId} pockets=0 rescored=0`,
      'operation': 'deferred-reattribution-after'
    }));
    scheduleMetricsDiagnostics(ctx, `deferred-reattribution-${uploadId}`, diagnosticsTicket);
    return;
  }

  let preparedDeferredReattribution = preparedPromise !== undefined
    ? await preparedPromise
    : null;
  if (preparedDeferredReattribution === 'retry') {
    preparedDeferredReattribution = null;
  }

  for (;;) {
    if (!isCurrentGeneration(generation)) {
      return;
    }

    const prepared = preparedDeferredReattribution
      ?? await prepareDeferredPocketReattribution(pocketIds, null);
    preparedDeferredReattribution = null;
    if (prepared === 'retry') {
      retryCount = RetryBudget.advance(
        retryCount,
        MAX_DEFERRED_REATTRIBUTION_RETRIES,
        'deferred reattribution',
        uploadId
      );
      continue;
    }

    const committed = await pocketStateLock.run(pocketIds, async () => {
      if (!isCurrentGeneration(generation)) {
        return null;
      }
      const currentCampaignStateSnapshot = capturePocketCampaignStateSnapshot(activeCampaignRuntimeState.state, pocketIds);
      if (
        !sameStringSet(currentCampaignStateSnapshot.campaignIds, prepared.campaignIds)
        || !areScopedVersionsCurrent(prepared.campaignVersionSnapshot, activeCampaignRuntimeState.versions)
      ) {
        return 'retry' as const;
      }
      if (
        activeConfigVersion !== prepared.configVersion
        || !areScopedVersionsCurrent(prepared.pocketVersionSnapshot, activePocketRuntimeState.versions)
      ) {
        return 'retry' as const;
      }
      if (prepared.rescoredPocketIdSet.size === 0) {
        return [] as string[];
      }
      commitPocketRuntimeState(
        prepared.metricsSnapshot,
        prepared.rescoredPocketIdSet,
        prepared.pocketProjectionUpdates
      );
      return [...prepared.rescoredPocketIds];
    });

    if (committed === 'retry') {
      retryCount = RetryBudget.advance(
        retryCount,
        MAX_DEFERRED_REATTRIBUTION_RETRIES,
        'deferred reattribution',
        uploadId
      );
      logger.debug(Log.entry({
        'component': 'worker',
        'context': { 'pocketCount': pocketIds.size, 'retryCount': retryCount, 'uploadId': uploadId },
        'message': `deferred reattribution retry for uploadId=${uploadId}`,
        'operation': 'deferred-reattribution-retry'
      }));
      continue;
    }
    if (committed === null) {
      return;
    }
    if (!isCurrentGeneration(generation)) {
      return;
    }
    if (committed.length > 0) {
      postAggregateDelta(ctx, committed);
      postAutoExperiments(ctx);
    }
    logger.debug(Log.entry({
      'component': 'worker',
      'context': { 'pocketCount': pocketIds.size, 'rescoredCount': committed.length, 'uploadId': uploadId },
      'message': `deferred reattribution after uploadId=${uploadId} pockets=${String(pocketIds.size)} rescored=${String(committed.length)}`,
      'operation': 'deferred-reattribution-after'
    }));
    scheduleMetricsDiagnostics(ctx, `deferred-reattribution-${uploadId}`, diagnosticsTicket);
    return;
  }
}

function schedulePostFinalizeTail(
  args: {
    readonly 'container': ServiceContainer;
    readonly 'corefResult': CorefStage.RunResultType;
    readonly 'ctx': WorkerContextType;
    readonly 'deferredPocketIds': ReadonlySet<string>;
    readonly 'deferredReattributionPreparedPromise': Promise<PreparedDeferredPocketReattributionType | 'retry'> | undefined;
    readonly 'deferredReattributionPromise'?: Promise<void>;
    readonly 'embedResult': EmbedStage.RunResultType;
    readonly 'generation': IngestGeneration;
    readonly 'reifyResult': ReifyStage.RunResultType;
    readonly 'uploadId': string;
  }
): void {
  const {
    container,
    corefResult,
    ctx,
    deferredPocketIds,
    deferredReattributionPreparedPromise,
    deferredReattributionPromise,
    embedResult,
    generation,
    reifyResult,
    uploadId
  } = args;
  startPostFinalize(async () => {
    logger.debug(Log.entry({
      'component': 'worker',
      'context': {
        'entityCount': reifyResult.entityCount,
        'quadCount': reifyResult.quadCount,
        'rejectCount': reifyResult.rejectCount,
        'vectorCount': embedResult.vectorCount
      },
      'message': `finalize pipeline after parallel reify+embed: entities=${reifyResult.entityCount} quads=${reifyResult.quadCount} vectors=${embedResult.vectorCount}`,
      'operation': 'finalize-merge'
    }));

    logger.debug(Log.entry({
      'component': 'worker',
      'context': { 'ambiguousCount': corefResult.ambiguousCount, 'sameAsCount': corefResult.sameAsCount },
      'message': `coref-stage after sameAs=${corefResult.sameAsCount} ambiguous=${corefResult.ambiguousCount}`,
      'operation': 'coref-after'
    }));

    scheduleCurrentWorkerPersistence(ctx, `${uploadId}-base`);
    const pocketVectorCount = await refreshPocketSemanticDocuments(
      container.services(),
      undefined,
      `uploadId=${uploadId}`
    );
    ctx.postMessage({ 'type': 'embed:complete', 'vectorCount': embedResult.vectorCount + pocketVectorCount } satisfies Protocol.EmbedCompleteMsgType);

    scheduleCurrentWorkerPersistence(ctx, uploadId);
  }, uploadId, (error) => {
    postIngestError(ctx, uploadId, 'embed', error.message);
  }, 'embed');

  startPostFinalize(async () => {
    postAutoExperiments(ctx);
    await postAutoInsights(ctx);
  }, uploadId, (error) => {
    postIngestError(ctx, uploadId, 'embed', error.message);
  }, 'embed');

  startPostFinalize(async () => {
    await (
      deferredReattributionPromise
      ?? runDeferredPocketReattribution(
        ctx,
        generation,
        uploadId,
        deferredPocketIds,
        deferredReattributionPreparedPromise
      )
    );
  }, uploadId, (error) => {
    postIngestError(ctx, uploadId, 'embed', error.message);
  }, 'embed');
}

// ── DrilldownGroupNode serialization ─────────────────────────────────────────

/**
 * Classifies raw records into `Protocol.DrilldownCountersType` deltas and sums
 * them bottom-up while serializing the `GroupNodeType` tree.
 */
class DrilldownSerializer {
  private static readonly EMPTY_COUNTERS: Protocol.DrilldownCountersType = {
    'approvedCount': 0,
    'clickCount': 0,
    'leadCount': 0,
    'postbackCount': 0,
    'rejectedCount': 0,
    'revenue': 0,
    'spend': 0,
    'totalCount': 0
  };

  /** Classify one raw record into its counter deltas. */
  private static classify(record: DataRecordType): Protocol.DrilldownCountersType {
    const rawRecordType = record['recordType'];
    const recordType = typeof rawRecordType === 'string' ? rawRecordType : null;
    if (recordType === null) {
      return { ...DrilldownSerializer.EMPTY_COUNTERS, 'totalCount': 1 };
    }
    const delta = ScoreRecordDeltas.fromCanonicalRecord(record, recordType);

    return {
      'approvedCount': delta.approvedDelta,
      'clickCount': delta.clickDelta,
      'leadCount': delta.leadDelta,
      'postbackCount': delta.postbackDelta,
      'rejectedCount': delta.rejectedDelta,
      'revenue': delta.revenueDelta,
      'spend': delta.spendDelta,
      'totalCount': delta.totalDelta
    };
  }

  static emptyCounters(): Protocol.DrilldownCountersType {
    return { ...DrilldownSerializer.EMPTY_COUNTERS };
  }

  static sumCounters(
    a: Protocol.DrilldownCountersType,
    b: Protocol.DrilldownCountersType
  ): Protocol.DrilldownCountersType {
    return {
      'approvedCount': a.approvedCount + b.approvedCount,
      'clickCount': a.clickCount + b.clickCount,
      'leadCount': a.leadCount + b.leadCount,
      'postbackCount': a.postbackCount + b.postbackCount,
      'rejectedCount': a.rejectedCount + b.rejectedCount,
      'revenue': a.revenue + b.revenue,
      'spend': a.spend + b.spend,
      'totalCount': a.totalCount + b.totalCount
    };
  }

  /** Classify and sum a leaf's raw record set; empty counters when null. */
  private static classifyAll(records: DataRecordType[] | null): Protocol.DrilldownCountersType {
    let counters = DrilldownSerializer.EMPTY_COUNTERS;
    if (records === null) {
      return counters;
    }
    for (const record of records) {
      counters = DrilldownSerializer.sumCounters(counters, DrilldownSerializer.classify(record));
    }
    return counters;
  }

  /**
   * Serializes a `GroupNodeType` subtree, computing `counters` bottom-up. A
   * node's own `ungrouped` records (present at leaves, and — when
   * `groupOutliers` is false — alongside `grouped` children at inner nodes
   * carrying the unmatched residue) are classified directly; a node's
   * `grouped` children are serialized first and their counters summed in.
   * `recordCount` is derived from `counters.totalCount` so both figures stay
   * consistent for every node shape, including nodes with both siblings set.
   */
  static serialize(node: GroupNodeType, config: ConfigEntity.Type): Protocol.DrilldownGroupNodeType {
    return DrilldownSerializer.serializeWithRecords(node, config).node;
  }

  private static serializeWithRecords(
    node: GroupNodeType,
    config: ConfigEntity.Type
  ): {
    'node': Protocol.DrilldownGroupNodeType;
    'records': DataRecordType[];
  } {
    let valueStr: null | string = null;
    if (node.value !== null) {
      valueStr = typeof node.value === 'string'
        ? node.value
        : JSON.stringify(node.value);
    }

    let counters = DrilldownSerializer.classifyAll(node.ungrouped);
    const records = node.ungrouped === null ? [] : [...node.ungrouped];
    let grouped: Protocol.DrilldownGroupNodeType[] | null = null;
    if (node.grouped !== null) {
      grouped = [];
      for (const child of node.grouped) {
        const childResult = DrilldownSerializer.serializeWithRecords(child, config);
        grouped.push(childResult.node);
        records.push(...childResult.records);
        counters = DrilldownSerializer.sumCounters(counters, childResult.node.counters);
      }
    }
    const signals = DrilldownSignalMetrics.fromRecords(records, config);

    return {
      'node': {
        'counters': counters,
        'grouped': grouped,
        'property': node.property,
        'recordCount': counters.totalCount,
        'richValue': node.value,
        'signals': signals,
        'value': valueStr
      },
      'records': records
    };
  }
}

class DrilldownDiscoverySerializer {
  static empty(): Protocol.DrilldownDiscoveryType {
    return {
      'availableProperties': [],
      'recommendedGrouping': [],
      'selectedGrouping': [],
      'totalRecords': 0
    };
  }

  static serialize(analysis: DrillDownAnalysisType): Protocol.DrilldownDiscoveryType {
    const selectedRank = new Map(analysis.selectedGrouping.map((name, index) => { return [name, index] as const; }));
    const recommendedRank = new Map(analysis.recommendedGrouping.map((name, index) => { return [name, index] as const; }));
    const availableProperties = Array.from(analysis.properties.values()).map((property) => {
      const valueLimit = property.cardinality <= 20 ? property.cardinality : 12;
      const valueOptions = property.distribution === undefined
        ? undefined
        : Array.from(property.distribution.entries())
          .map(([value, count]) => { return { 'count': count, 'value': value }; })
          .sort((first, second) => {
            if (first.count !== second.count) {
              return second.count - first.count;
            }
            return first.value.localeCompare(second.value);
          })
          .slice(0, valueLimit);
      const result: Protocol.DrilldownPropertyType = {
        'cardinality': property.cardinality,
        'coverage': property.coverage,
        'name': property.name,
        'nullCount': property.nullCount,
        'type': property.type
      };
      if (property.bounds !== undefined) {
        result.bounds = property.bounds;
      }
      if (valueOptions !== undefined && valueOptions.length > 0) {
        result.valueOptions = valueOptions;
      }
      return result;
    });
    availableProperties.sort((a, b) => {
      const selectedDelta = (selectedRank.get(a.name) ?? Number.MAX_SAFE_INTEGER) - (selectedRank.get(b.name) ?? Number.MAX_SAFE_INTEGER);
      if (selectedDelta !== 0) { return selectedDelta; }
      const recommendedDelta = (recommendedRank.get(a.name) ?? Number.MAX_SAFE_INTEGER) - (recommendedRank.get(b.name) ?? Number.MAX_SAFE_INTEGER);
      if (recommendedDelta !== 0) { return recommendedDelta; }
      return a.name.localeCompare(b.name);
    });
    return {
      'availableProperties': availableProperties,
      'recommendedGrouping': [...analysis.recommendedGrouping],
      'selectedGrouping': [...analysis.selectedGrouping],
      'totalRecords': analysis.totalRecords
    };
  }
}

// ── Message handlers ─────────────────────────────────────────────────────────

/**
 * Runs the full ingest pipeline for a single source and posts all progress,
 * completion, reify, and embed messages. Called both from the initial upload
 * path (after auto-proceed) and from `ConfirmSource` after the user confirms
 * a low-confidence detection.
 */
class IngestAndPost {
  static async run(opts: {
    'checkpointStore': CheckpointStoreInterface;
    'ctx': WorkerContextType;
    'forcedModel'?: string;
    'llmClient': LlmClientInterface;
    'llmTelemetry'?: LlmRetryTelemetryType;
    'services': DagServices.Interface;
    'source': SourcePayload.Type;
    'stageConfig': StageConfig.ResolvedType;
    'uploadId': string;
    'generation': IngestGeneration;
  }): Promise<void> {
    const { ctx, uploadId } = opts;
    let stage: Protocol.IngestErrorMsgType['stage'] = 'load';
    enqueueIngestLoad(async () => {
      if (!isCurrentGeneration(opts.generation)) {
        return;
      }
      try {
        const loadResult = await IngestAndPost.#runLoad(opts);
        enqueueIngest(
          () => IngestAndPost.#runFinalize(opts, loadResult, (nextStage) => { stage = nextStage; }),
          uploadId,
          (error, failedStage) => {
            postIngestError(ctx, uploadId, failedStage ?? stage, error.message);
          },
          () => { return stage; }
        );
      } catch (err) {
        // F-D-1: surface mid-pipeline throws as visible ingest errors so the UI
        // can leave loading state with an explanation.
        const error = err instanceof Error ? err : new Error(String(err));
        logger.error(Log.entry({
          'component': 'worker',
          'context': { 'error': error.message, 'stage': stage, 'uploadId': uploadId },
          'message': `ingest failed at stage '${stage}' for uploadId=${uploadId}: ${error.message}`,
          'operation': 'ingest-error'
        }));
        postIngestError(ctx, uploadId, stage, error.message);
      }
    }, uploadId);
  }

  static async #runLoad(
    opts: {
      'checkpointStore': CheckpointStoreInterface;
      'ctx': WorkerContextType;
      'forcedModel'?: string;
      'llmClient': LlmClientInterface;
      'llmTelemetry'?: LlmRetryTelemetryType;
      'services': DagServices.Interface;
      'source': SourcePayload.Type;
      'stageConfig': StageConfig.ResolvedType;
      'uploadId': string;
    }
  ): Promise<IngestLoadResultType> {
    const { checkpointStore, forcedModel, llmClient, services, source, stageConfig, uploadId } = opts;

    // Run the LOAD-only path: no RDF quad projection, no graphio chain, no SPARQL.
    logger.debug(Log.entry({
      'component': 'worker',
      'context': { 'uploadId': uploadId },
      'message': `run-ingest begin uploadId=${uploadId}`,
      'operation': 'run-ingest-begin'
    }));
    const ingestArgs: Parameters<typeof runIngest>[0] = {
      'checkpointStore': checkpointStore,
      'graph': false,
      'llmClient': llmClient,
      'logger': logger,
      'services': services,
      // F-X-30: baselineMax is the one sourceEval field threaded live from
      // the current session's config — it drives the "Baseline history
      // size" UI slider. Every other sourceEval field stays pinned to
      // CONFIG_DEFAULTS at ingest time for reproducibility.
      'sourceEval': activeConfig.sourceEval,
      'sources': [source],
      'stageConfig': stageConfig
    };
    if (forcedModel !== undefined) {
      ingestArgs.forcedModel = forcedModel;
    }
    const loadStartMs = Date.now();
    const { campaignAccumulators, dateWindow, metrics, rejects, sampleRecords } = await runIngest(ingestArgs);
    const loadElapsedMs = Math.max(1, Date.now() - loadStartMs);
    logger.debug(Log.entry({
      'component': 'worker',
      'context': { 'uploadId': uploadId },
      'message': `run-ingest after uploadId=${uploadId}`,
      'operation': 'run-ingest-after'
    }));
    return {
      'campaignAccumulators': campaignAccumulators,
      'elapsedMs': loadElapsedMs,
      'dateWindow': dateWindow,
      'geoSegments': metrics,
      'rejects': rejects,
      'sampleRecords': sampleRecords
    };
  }

  static async #runFinalize(
    opts: {
      'checkpointStore': CheckpointStoreInterface;
      'ctx': WorkerContextType;
      'forcedModel'?: string;
      'llmClient': LlmClientInterface;
      'llmTelemetry'?: LlmRetryTelemetryType;
      'services': DagServices.Interface;
      'source': SourcePayload.Type;
      'stageConfig': StageConfig.ResolvedType;
      'uploadId': string;
      'generation': IngestGeneration;
    },
    loadResult: IngestLoadResultType,
    setStage: (stage: Protocol.IngestErrorMsgType['stage']) => void
  ): Promise<void> {
    const { ctx, stageConfig, uploadId } = opts;
    const generation = opts.generation;
    const MAX_FINALIZE_RETRIES = 64;
    const finalizeRetryCounts = {
      'campaign': 0,
      'sample': 0,
      'touched': 0
    };
    const throwFinalizeRetryExhausted = (lane: keyof typeof finalizeRetryCounts): never => {
      throw new Error(`finalize ${lane} state exceeded ${MAX_FINALIZE_RETRIES} retries for uploadId=${uploadId}`);
    };

    const { campaignAccumulators, geoSegments: metrics, rejects, sampleRecords, elapsedMs } = loadResult;
    const touchedPocketIds = new Set(Object.keys(metrics));
    const incomingRecordIds = new Set<string>();
    const candidateSampleRecords: GeoSegmentMetrics.SampleRecordsType = [];
    for (const rec of sampleRecords) {
      const incomingId = sampleRecordId(rec);
      if (incomingId !== null) {
        if (incomingRecordIds.has(incomingId)) {
          continue;
        }
        incomingRecordIds.add(incomingId);
      }
      candidateSampleRecords.push(rec);
    }

    const recordCount = Object.values(metrics).reduce(
      (sum, b) => { return sum + b.counters.totalCount; },
      0
    );
    const rowsProcessed = recordCount + rejects.length;
    const campaignDelta = buildCampaignDelta(campaignAccumulators);
    const finalizeCommitStats = createFinalizeCommitStats();
    const finalizeRetryContext = createFinalizeRetryContext();

    const stateResult = await (async () => {
      for (;;) {
        const phaseOnePrepared = await prepareCampaignCommitPlan(
          activeCampaignRuntimeState.state,
          activeCampaignRuntimeState.versions,
          campaignDelta,
          campaignAccumulators,
          touchedPocketIds
        );
        if (!isCurrentGeneration(generation)) {
          return null;
        }
        const campaignPreflightFreshness = classifyCampaignCommitFreshness(generation, phaseOnePrepared);
        if (campaignPreflightFreshness === 'generation-stale') {
          return null;
        }
        if (campaignPreflightFreshness !== 'ready') {
          finalizeRetryCounts.campaign += 1;
          if (finalizeRetryCounts.campaign > MAX_FINALIZE_RETRIES) {
            throwFinalizeRetryExhausted('campaign');
          }
          logger.debug(Log.entry({
            'component': 'worker',
            'context': { 'freshness': campaignPreflightFreshness, 'uploadId': uploadId },
            'message': `campaign-state retry for uploadId=${uploadId}`,
            'operation': 'campaign-state-retry'
          }));
          continue;
        }
        finalizeRetryContext.campaignCommitted = await campaignStateLock.run(
          phaseOnePrepared.lockCampaignIds,
          async () => {
            const freshness = classifyCampaignCommitFreshness(generation, phaseOnePrepared);
            if (freshness === 'generation-stale') {
              return null;
            }
            if (freshness !== 'ready') {
              return freshness;
            }
            applyCampaignCommitPlan(phaseOnePrepared.commitPlan);
            bumpScopedVersions(phaseOnePrepared.commitPlan.changedCampaignIds, activeCampaignRuntimeState.versions);

            return {
              'deferredPocketIds': phaseOnePrepared.deferredPocketIds,
              'recordCount': recordCount,
              'rowsProcessed': rowsProcessed,
              'rejects': rejects,
              'elapsedMs': elapsedMs
            };
          }
        );
        if (finalizeRetryContext.campaignCommitted === null) {
          return null;
        }
        if (finalizeRetryContext.campaignCommitted === 'campaign-stale') {
          finalizeRetryCounts.campaign += 1;
          if (finalizeRetryCounts.campaign > MAX_FINALIZE_RETRIES) {
            throwFinalizeRetryExhausted('campaign');
          }
          logger.debug(Log.entry({
            'component': 'worker',
            'context': { 'freshness': finalizeRetryContext.campaignCommitted, 'uploadId': uploadId },
            'message': `campaign-state retry for uploadId=${uploadId}`,
            'operation': 'campaign-state-retry'
          }));
          continue;
        }
        const campaignCommitted = finalizeRetryContext.campaignCommitted;
        finalizeRetryContext.deferredReattributionPreparedPromise = campaignCommitted.deferredPocketIds.size === 0
          ? undefined
          : (async () => {
            const deferredCampaignStateSnapshot = capturePocketCampaignStateSnapshot(
              activeCampaignRuntimeState.state,
              campaignCommitted.deferredPocketIds
            );
            return await prepareDeferredPocketReattribution(
              campaignCommitted.deferredPocketIds,
              deferredCampaignStateSnapshot.campaignIds
            );
          })();

        touchAndSampleLoop:
        for (;;) {
          if (!isCurrentGeneration(generation)) {
            return null;
          }
          finalizeRetryContext.samplePrepared = prepareTouchSampleState(generation);
          if (finalizeRetryContext.samplePrepared === null) {
            return null;
          }
          const touchPrepareStartMs = monotonicNowMs();
          finalizeRetryContext.touchedPrepared = await prepareTouchedFinalizeState(
            touchedPocketIds,
            candidateSampleRecords,
            metrics,
            stageConfig.recordClamp,
            finalizeRetryContext.samplePrepared,
            finalizeCommitStats
          );
          finalizeCommitStats.prepareMs += monotonicNowMs() - touchPrepareStartMs;
          if (finalizeRetryContext.touchedPrepared === 'retry') {
            finalizeRetryCounts.touched += 1;
            if (finalizeRetryCounts.touched > MAX_FINALIZE_RETRIES) {
              throwFinalizeRetryExhausted('touched');
            }
            logger.debug(Log.entry({
              'component': 'worker',
              'context': { 'uploadId': uploadId },
              'message': `touched-state retry for uploadId=${uploadId}`,
              'operation': 'touched-state-retry'
            }));
            continue touchAndSampleLoop;
          }
          const preflightTouchedFreshness = classifyTouchedFinalizeFreshness(generation, finalizeRetryContext.touchedPrepared);
          if (preflightTouchedFreshness === 'generation-stale') {
            return null;
          }
          if (preflightTouchedFreshness !== 'ready') {
            finalizeRetryCounts.touched += 1;
            if (finalizeRetryCounts.touched > MAX_FINALIZE_RETRIES) {
              throwFinalizeRetryExhausted('touched');
            }
            logger.debug(Log.entry({
              'component': 'worker',
              'context': { 'freshness': preflightTouchedFreshness, 'uploadId': uploadId },
              'message': `touched-state retry for uploadId=${uploadId}`,
              'operation': 'touched-state-retry'
            }));
            continue touchAndSampleLoop;
          }
          const touchedPrepared = finalizeRetryContext.touchedPrepared;
          if (touchedPrepared === null) {
            return null;
          }
          const touchedCommitStartMs = monotonicNowMs();
          finalizeRetryContext.touchedCommitted = await pocketStateLock.run(touchedPocketIds, async () => {
            const freshness = classifyTouchedFinalizeFreshness(generation, touchedPrepared);
            if (freshness === 'generation-stale') {
              return null;
            }
            if (freshness !== 'ready') {
              return freshness;
            }
            commitPocketRuntimeState(
              touchedPrepared.metricsSnapshot,
              touchedPocketIds,
              touchedPrepared.pocketProjectionUpdates
            );
            return {
              'metricsSnapshot': touchedPrepared.metricsSnapshot,
              'samplePocketVersionSnapshot': touchedPrepared.samplePocketVersionSnapshot
            } satisfies CommittedTouchedFinalizeStateType;
          });
          finalizeCommitStats.touchedCommitMs += monotonicNowMs() - touchedCommitStartMs;
          const touchedCommitted = finalizeRetryContext.touchedCommitted;
          if (touchedCommitted === null) {
            return null;
          }
          if (touchedCommitted === 'campaign-stale' || touchedCommitted === 'config-stale' || touchedCommitted === 'pocket-stale') {
            finalizeRetryCounts.touched += 1;
            if (finalizeRetryCounts.touched > MAX_FINALIZE_RETRIES) {
              throwFinalizeRetryExhausted('touched');
            }
            logger.debug(Log.entry({
              'component': 'worker',
              'context': { 'freshness': touchedCommitted, 'uploadId': uploadId },
              'message': `touched-state retry for uploadId=${uploadId}`,
              'operation': 'touched-state-retry'
            }));
            continue touchAndSampleLoop;
          }

          const samplePrepared = finalizeRetryContext.samplePrepared;
          if (samplePrepared === null) {
            return null;
          }
          finalizeRetryContext.touchSampleState = createTouchSampleRetryState(touchedPrepared, touchedCommitted, samplePrepared);
          let sampleCommitted: {
            readonly 'dedupedSampleRecords': GeoSegmentMetrics.SampleRecordsType;
            readonly 'deferredReattributionPreparedPromise': Promise<PreparedDeferredPocketReattributionType | 'retry'> | undefined;
            readonly 'deferredPocketIds': ReadonlySet<string>;
            readonly 'elapsedMs': number;
            readonly 'recordCount': number;
            readonly 'rejects': RejectCapture.Type[];
            readonly 'rowsProcessed': number;
            readonly 'touchedPocketIds': ReadonlySet<string>;
          } | 'sample-stale' | 'touched-stale' | null = null;
          sampleCommitLoop:
          for (;;) {
            const touchSampleState = finalizeRetryContext.touchSampleState;
            const preflightFreshness = classifySampleCommitFreshness(
              generation,
              touchSampleState.samplePrepared,
              touchSampleState.touchedCommitted
            );
            if (preflightFreshness === 'generation-stale') {
              return null;
            }
            if (preflightFreshness === 'touched-stale') {
              continue touchAndSampleLoop;
            }
            if (preflightFreshness === 'sample-stale') {
              const refreshed = await refreshTouchSampleRetryStateSample(
                touchSampleState,
                generation,
                touchedPocketIds,
                candidateSampleRecords,
                stageConfig.recordClamp,
                finalizeCommitStats
              );
              if (refreshed === null) {
                return null;
              }
              finalizeRetryContext.touchSampleState = refreshed;
              continue sampleCommitLoop;
            }
            const sampleCommitStartMs = monotonicNowMs();
            sampleCommitted = await sampleStateLock.run(async () => {
              const freshness = classifySampleCommitFreshness(
                generation,
                touchSampleState.samplePrepared,
                touchSampleState.touchedCommitted
              );
              if (freshness === 'generation-stale') {
                return null;
              }
              if (freshness === 'sample-stale' || freshness === 'touched-stale') {
                return freshness;
              }
              commitSampleRuntimeState(
                touchSampleState.sampleCommitPayload.nextRecords,
                touchSampleState.sampleCommitPayload.nextRecordIriIndex,
                touchSampleState.sampleCommitPayload.nextRecordPocketIriIndex,
                touchSampleState.sampleCommitPayload.nextRecordPocketRecordsIndex
              );

              return {
                'dedupedSampleRecords': touchSampleState.sampleCommitPayload.dedupedSampleRecords,
                'deferredReattributionPreparedPromise': finalizeRetryContext.deferredReattributionPreparedPromise,
                'deferredPocketIds': campaignCommitted.deferredPocketIds,
                'touchedPocketIds': touchedPocketIds,
                'recordCount': campaignCommitted.recordCount,
                'rowsProcessed': campaignCommitted.rowsProcessed,
                'rejects': campaignCommitted.rejects,
                'elapsedMs': campaignCommitted.elapsedMs
              };
            });
            finalizeCommitStats.sampleCommitMs += monotonicNowMs() - sampleCommitStartMs;
            if (sampleCommitted !== 'sample-stale' && sampleCommitted !== 'touched-stale') {
              break sampleCommitLoop;
            }
            finalizeRetryCounts.sample += 1;
            if (finalizeRetryCounts.sample > MAX_FINALIZE_RETRIES) {
              throwFinalizeRetryExhausted('sample');
            }
            logger.debug(Log.entry({
              'component': 'worker',
              'context': { 'uploadId': uploadId },
              'message': `sample-state retry for uploadId=${uploadId}`,
              'operation': 'sample-state-retry'
            }));
            if (sampleCommitted === 'touched-stale') {
              continue touchAndSampleLoop;
            }
            const refreshed = await refreshTouchSampleRetryStateSample(
              touchSampleState,
              generation,
              touchedPocketIds,
              candidateSampleRecords,
              stageConfig.recordClamp,
              finalizeCommitStats
            );
            if (refreshed === null) {
              return null;
            }
            finalizeRetryContext.touchSampleState = refreshed;
          }
          logger.debug(Log.entry({
            'component': 'worker',
            'context': {
              'deriveMs': finalizeCommitStats.deriveMs,
              'deriveIndexPlanMs': touchedPrepared.deriveStats.indexPlanMs,
              'deriveIriUpdateMs': touchedPrepared.deriveStats.iriUpdateMs,
              'deriveRecordCommitMs': touchedPrepared.deriveStats.recordCommitMs,
              'patchBuildMs': finalizeCommitStats.patchBuildMs,
              'prepareMs': finalizeCommitStats.prepareMs,
              'rescoreMs': finalizeCommitStats.rescoreMs,
              'sampleCommitMs': finalizeCommitStats.sampleCommitMs,
              'touchedCommitMs': finalizeCommitStats.touchedCommitMs,
              'touchedPocketCount': touchedPocketIds.size,
              'uploadId': uploadId
            },
            'message': `finalize-state after touchedPockets=${String(touchedPocketIds.size)}`,
            'operation': 'finalize-state-after'
          }));
          return sampleCommitted;
        }
      }
    })();
    if (stateResult === null) {
      return;
    }
    const {
      'dedupedSampleRecords': finalizedSampleRecords,
      'deferredReattributionPreparedPromise': deferredReattributionPreparedPromise,
      'deferredPocketIds': deferredPocketIds,
      'elapsedMs': finalizedElapsedMs,
      'recordCount': finalizedRecordCount,
      'rejects': finalizedRejects,
      'rowsProcessed': finalizedRowsProcessed,
      'touchedPocketIds': finalizedTouchedPocketIds
    } = stateResult;

    if (!isCurrentGeneration(generation)) {
      return;
    }

    // Post ingest:progress (F-X-31) — per-upload accepted/rejected/throughput
    // breakdown, distinct from load:progress's coarser phase signal below.
    ctx.postMessage({
      'progress': {
        'acceptedCount': finalizedRecordCount,
        ...(opts.llmTelemetry !== undefined
          ? {
              'llm': {
                'degradedCount': opts.llmTelemetry.degradedCount,
                'retryCount': opts.llmTelemetry.retryCount
              }
            }
          : {}),
        'rejectCount': finalizedRejects.length,
        'rowsProcessed': finalizedRowsProcessed,
        'throughputRps': finalizedRowsProcessed / (finalizedElapsedMs / 1000),
        'uploadId': uploadId
      },
      'type': 'ingest:progress'
    } satisfies Protocol.IngestProgressMsgType);

    // Post load:progress — single snapshot for Wave 1.
    ctx.postMessage({
      'processed': finalizedRecordCount,
      'type': 'load:progress'
    } satisfies Protocol.LoadProgressMsgType);

    // Post the buckets this upload actually touched immediately. Historical
    // pockets whose attribution changed only because this upload completed a
    // cross-upload campaign join are reconciled by the deferred reattribution
    // pass started below.
    postAggregateDelta(ctx, [...finalizedTouchedPocketIds]);
    const deferredReattributionPromise = runDeferredPocketReattribution(
      ctx,
      generation,
      uploadId,
      deferredPocketIds,
      deferredReattributionPreparedPromise
    );

    activeLoadedDateWindow = mergeLoadedDateWindow(activeLoadedDateWindow, loadResult.dateWindow);

    // Post load:complete — signals the UI that the load stage is done and
    // the sample ring is stable for the deferred reify/embed stage (Wave 2).
    ctx.postMessage({
      'recordCount': finalizedRecordCount,
      'dateWindow': activeLoadedDateWindow,
      'sampleCount': activeSampleRuntimeState.records.length,
      'type': 'load:complete'
    } satisfies Protocol.LoadCompleteMsgType);

    // Post reject rows, batched (F-PERF-1).
    postRejectRows(ctx, finalizedRejects, () => { const result = uploadId;
      return result; });

    // Snapshot container reference — guard against clear arriving mid-flight.
    const container = activeContainer;
    if (!isCurrentGeneration(generation) || container === null || finalizedSampleRecords.length === 0) {
      await deferredReattributionPromise;
      return;
    }

    const shouldPrepareReify = !container.reifyPrepared;
    const shouldPrepareEmbed = !container.embedPrepared;
    if (shouldPrepareReify) {
      ctx.postMessage({ 'phase': 'reify', 'status': 'start', 'type': 'prepare:phase' } satisfies Protocol.PreparePhaseMsgType);
    }
    if (shouldPrepareEmbed) {
      ctx.postMessage({ 'phase': 'embed', 'status': 'start', 'type': 'prepare:phase' } satisfies Protocol.PreparePhaseMsgType);
    }

    await containerLifecycleLock.run(async () => {
      await Promise.all([
        shouldPrepareReify ? container.prepareReify() : Promise.resolve(),
        shouldPrepareEmbed ? container.prepareEmbed() : Promise.resolve()
      ]);
    });

    if (!isCurrentGeneration(generation) || activeContainer !== container) {
      return;
    }

    if (shouldPrepareReify) {
      ctx.postMessage({ 'phase': 'reify', 'status': 'done', 'type': 'prepare:phase' } satisfies Protocol.PreparePhaseMsgType);
    }
    if (shouldPrepareEmbed) {
      ctx.postMessage({ 'phase': 'embed', 'status': 'done', 'type': 'prepare:phase' } satisfies Protocol.PreparePhaseMsgType);
    }

    const pipelineStarted = await beginPipelineRun(container, generation);
    if (!pipelineStarted) {
      return;
    }

    const finalized = await (async () => {
      try {
        // Reify and embed are independent once the shared services are prepared.
        // Run them in parallel for throughput; graph/vector mutation already
        // travels through their narrower mutation locks.
        const reifyServices = container.services();
        const reifyPromise = (async () => {
          setStage('reify');
          const reifyGraphPublisher = new AppendOnlyGraphPublisher(reifyServices.graphStore);
          // Persist load-path parse-level rejects to the dead-letter graph now that
          // the graph store is initialised (prepareReify wires TieredGraphStore
          // + Comunica).
          reifyGraphPublisher.publish(RejectsGraph.toTriples(rejects));

          logger.debug(Log.entry({
            'component': 'worker',
            'message': 'reify-stage begin',
            'operation': 'reify-begin'
          }));

          const result: ReifyStage.RunResultType = {
            'entityCount': 0,
            'quadCount': 0,
            'rejectCount': 0,
            'rejects': []
          };
          for await (const batch of ReifyStage.planBatches({
            'batchSize': stageConfig.batchSize,
            'logger': logger,
            'onProgress': ({ processed, total }) => {
              ctx.postMessage({ 'processed': processed, 'total': total, 'type': 'reify:progress' } satisfies Protocol.ReifyProgressMsgType);
            },
            'records': finalizedSampleRecords,
            'services': reifyServices
          })) {
            result.entityCount += batch.entityCount;
            result.quadCount += batch.quadCount;
            result.rejects.push(...batch.rejects);
            result.rejectCount = result.rejects.length;
            reifyGraphPublisher.publish([
              ...withDefaultGraph(batch.dataTriples, LeadographyIris.dataGraph),
              ...batch.provTriples
            ]);
          }

          // Persist reify-level rejects to dead-letter graph.
          reifyGraphPublisher.publish(RejectsGraph.toTriples(result.rejects));

          // Stream reify-level rejects to the Rejects tab too (parity with
          // load-stage rejects above) — never-drop-data must be visible, not
          // just captured.
          postRejectRows(ctx, result.rejects, (reject) => { const result = reject.fileId;
            return result; });
          const graphHandoff = reifyGraphPublisher.handoff();

          logger.debug(Log.entry({
            'component': 'worker',
            'context': {
              'appendCalls': reifyGraphPublisher.stats().appendCalls,
              'appendMs': reifyGraphPublisher.stats().appendMs,
              'cloneMs': reifyGraphPublisher.stats().cloneMs,
              'drainMs': reifyGraphPublisher.stats().drainMs,
              'entityCount': result.entityCount,
              'quadCount': result.quadCount,
              'rejectCount': result.rejectCount
            },
            'message': `reify-stage after entities=${result.entityCount} quads=${result.quadCount} rejects=${result.rejectCount}`,
            'operation': 'reify-after'
          }));
          return {
            'graphHandoff': graphHandoff,
            'reifyResult': result
          };
        })();
        const embedPreparedPromise = (async () => {
          setStage('embed');
          logger.debug(Log.entry({
            'component': 'worker',
            'message': 'embed-stage begin',
            'operation': 'embed-begin'
          }));
          const embedServices = container.services();
          const result: EmbedStage.RunResultType = { 'keywordDocs': [], 'vectorCount': 0 };
          const collectionReady = activeVectorCollectionReady
            ? true
            : await runVecStoreMutation(embedServices.vecStore, async () => {
              return EmbedStage.ensureCollection(embedServices);
            });
          if (!collectionReady) {
            activeVectorCollectionReady = false;
            logger.debug(Log.entry({
              'component': 'worker',
              'message': 'embed-stage collection unavailable',
              'operation': 'embed-empty'
            }));
            return {
              'detachedCorefVecStorePromise': Promise.resolve(null),
              'embedResult': result,
              'vectorDrainPromise': Promise.resolve()
            };
          }
          activeVectorCollectionReady = true;
          const collection = embedServices.config.vectorCollection;
          const vectorPublisher = new AppendOnlyVectorPublisher(embedServices.vecStore, collection);
          const publishedKeywordDocIds = new Set<string>();
          for await (const batch of EmbedStage.planBatches({
            'batchSize': stageConfig.batchSize,
            'logger': logger,
            'onProgress': ({ processed, total }) => {
              ctx.postMessage({ 'processed': processed, 'total': total, 'type': 'embed:progress' } satisfies Protocol.EmbedProgressMsgType);
            },
            'records': finalizedSampleRecords,
            'services': embedServices
          })) {
            result.keywordDocs.push(...batch.keywordDocs);
            result.vectorCount += batch.items.length;
            const uniqueKeywordDocs = batch.keywordDocs.filter((doc) => {
              if (publishedKeywordDocIds.has(doc.id)) {
                return false;
              }
              publishedKeywordDocIds.add(doc.id);
              return true;
            });
            vectorPublisher.publish(batch.items, uniqueKeywordDocs);
          }
          const vectorHandoff = vectorPublisher.handoff();
          const detachedCorefVecStorePromise = vectorHandoff === null
            ? Promise.resolve(null)
            : vectorHandoff.nextDetachedSnapshotPromise.then((snapshot) => {
              return snapshot?.vecStore ?? null;
            });
          return {
            'detachedCorefVecStorePromise': detachedCorefVecStorePromise,
            'embedResult': result,
            'vectorHandoff': vectorHandoff
          };
        })();
        const corefPlanningPromise = (async () => {
          const embedPrepared = await embedPreparedPromise;
          const { embedResult } = embedPrepared;
          const graphPublisherPromise = reifyPromise.then(({ graphHandoff }) => {
            return new AppendOnlyGraphPublisher(
              reifyServices.graphStore,
              graphHandoff ?? undefined
            );
          });
          if (embedResult.keywordDocs.length === 0) {
            const corefGraphPublisher = await graphPublisherPromise;
            return {
              'corefPublisher': corefGraphPublisher,
              'corefResult': { 'ambiguousCount': 0, 'sameAsCount': 0 } satisfies CorefStage.RunResultType,
              'embedResult': embedResult,
              'vectorHandoff': embedPrepared.vectorHandoff
            };
          }
          logger.debug(Log.entry({
            'component': 'worker',
            'message': 'coref-plan begin',
            'operation': 'coref-plan-begin'
          }));
          const corefServices = container.services();
          const detachedCorefVecStore = await embedPrepared.detachedCorefVecStorePromise;
          const corefCandidateIndex = new EntityCandidateIndex(
            corefServices.embedder,
            detachedCorefVecStore ?? corefServices.vecStore,
            { 'collection': corefServices.config.vectorCollection }
          );
          const connectCandidates = async () => {};
          const lookupCandidatesByIds = detachedCorefVecStore === null
            ? async (iris: readonly string[]) => {
              return await vectorMutationLock.run(async () => {
                return await corefCandidateIndex.findCandidatesByIds(iris, 5);
              });
            }
            : async (iris: readonly string[]) => {
              return await corefCandidateIndex.findCandidatesByIds(iris, 5);
            };
          let corefResult: CorefStage.RunResultType = { 'ambiguousCount': 0, 'sameAsCount': 0 };
          let corefGraphPublisher: AppendOnlyGraphPublisher | null = null;
          for await (const batch of CorefStage.planBatches({
            'batchSize': stageConfig.batchSize,
            'connectCandidates': connectCandidates,
            'iris': embedResult.keywordDocs.map((doc: { 'id': string; 'text': string }) => { const result = doc.id;
              return result; }),
            'logger': logger,
            'lookupCandidatesByIds': lookupCandidatesByIds,
            'onProgress': () => {},
            'services': corefServices
          })) {
            if (batch.triples.length > 0) {
              corefGraphPublisher ??= await graphPublisherPromise;
              corefGraphPublisher.publish(batch.triples);
            }
            corefResult = {
              'ambiguousCount': corefResult.ambiguousCount + batch.ambiguousCount,
              'sameAsCount': corefResult.sameAsCount + batch.sameAsCount
            };
          }
          corefGraphPublisher ??= await graphPublisherPromise;
          return {
            'corefPublisher': corefGraphPublisher,
            'corefResult': corefResult,
            'embedResult': embedResult,
            'vectorHandoff': embedPrepared.vectorHandoff
          };
        })();

        const [reifyPlanned, corefPlanned] = await Promise.all([
          reifyPromise,
          corefPlanningPromise
        ]);
        const { corefPublisher, corefResult, embedResult, vectorHandoff } = corefPlanned;
        const { reifyResult } = reifyPlanned;
        const semanticCommitPublisher = vectorHandoff === null
          ? null
          : new AppendOnlyVectorPublisher(
            reifyServices.vecStore,
            reifyServices.config.vectorCollection,
            vectorHandoff
          );
        const pendingSemanticVersion = semanticCommitPublisher?.pendingCommittedVersion()
          ?? activeSemanticRuntimeState.version;
        const persistenceGraphSnapshotPromise = corefPublisher.captureDetachedGraphSnapshotPromise();
        const persistenceSemanticSnapshotPromise = semanticCommitPublisher?.captureDetachedSemanticSnapshotPromise() ?? null;

        setStage('coref');
        logger.debug(Log.entry({
          'component': 'worker',
          'message': 'coref-stage begin',
          'operation': 'coref-begin'
        }));
        await Promise.all([
          corefPublisher?.drain(),
          semanticCommitPublisher?.drain()
        ]);

        logger.debug(Log.entry({
          'component': 'worker',
          'context': {
            'appendCalls': semanticCommitPublisher?.stats().appendCalls ?? 0,
            'appendMs': semanticCommitPublisher?.stats().appendMs ?? 0,
            'cloneMs': semanticCommitPublisher?.stats().cloneMs ?? 0,
            'drainMs': semanticCommitPublisher?.stats().drainMs ?? 0,
            'vectorCount': embedResult.vectorCount
          },
          'message': `embed-stage after vectors=${embedResult.vectorCount}`,
          'operation': 'embed-after'
        }));

        logger.debug(Log.entry({
          'component': 'worker',
          'context': {
            'ambiguousCount': corefResult.ambiguousCount,
            'appendCalls': corefPublisher?.stats().appendCalls ?? 0,
            'appendMs': corefPublisher?.stats().appendMs ?? 0,
            'cloneMs': corefPublisher?.stats().cloneMs ?? 0,
            'drainMs': corefPublisher?.stats().drainMs ?? 0,
            'sameAsCount': corefResult.sameAsCount
          },
          'message': `coref-stage after sameAs=${corefResult.sameAsCount} ambiguous=${corefResult.ambiguousCount}`,
          'operation': 'coref-after'
        }));
        ctx.postMessage({
          'entityCount': reifyResult.entityCount,
          'quadCount': reifyResult.quadCount,
          'type': 'reify:complete'
        } satisfies Protocol.ReifyCompleteMsgType);

        return {
          'corefResult': corefResult,
          'embedResult': embedResult,
          'pendingSemanticVersion': pendingSemanticVersion,
          'persistenceGraphSnapshotPromise': persistenceGraphSnapshotPromise,
          'persistenceSemanticSnapshotPromise': persistenceSemanticSnapshotPromise,
          'reifyResult': reifyResult
        };
      } finally {
        endPipelineRun();
      }
    })();

    if (finalized === undefined) {
      schedulePostFinalizeTail({
        container,
        'corefResult': { 'ambiguousCount': 0, 'sameAsCount': 0 },
        ctx,
        'deferredPocketIds': deferredPocketIds,
        'deferredReattributionPreparedPromise': deferredReattributionPreparedPromise,
        'deferredReattributionPromise': deferredReattributionPromise,
        'embedResult': { 'keywordDocs': [], 'vectorCount': 0 },
        generation,
        'reifyResult': { 'entityCount': 0, 'quadCount': 0, 'rejectCount': 0, 'rejects': [] },
        uploadId
      });
      return;
    }

    const {
      reifyResult,
      embedResult,
      corefResult
    } = finalized;
    ctx.postMessage({ 'type': 'pipeline:ready', 'vectorCount': embedResult.vectorCount } satisfies Protocol.PipelineReadyMsgType);
    setStage('persist');
    schedulePostFinalizeTail({
      container,
      corefResult,
      ctx,
      'deferredPocketIds': deferredPocketIds,
      'deferredReattributionPreparedPromise': deferredReattributionPreparedPromise,
      'deferredReattributionPromise': deferredReattributionPromise,
      embedResult,
      generation,
      reifyResult,
      uploadId
    });
  }
}

class Clear {
  static async handle(_msg: Protocol.ClearMsgType, ctx: WorkerContextType): Promise<void> {
    const generation = invalidateIngestGeneration();
    let container: ServiceContainer | null = null;

    container = activeContainer;
    activeContainer = null;
    activePendingUploads.clear();
    activePocketRuntimeState = createEmptyPocketRuntimeState();
    activeSampleRuntimeState = createEmptySampleRuntimeState();
    activeLoadedDateWindow = null;
    activeCampaignRuntimeState.state = createEmptyCampaignState();
    activeConfig = ConfigEntity.CONFIG_DEFAULTS;
    activeConfigVersion = 0;
    activeGraphRuntimeState = createEmptyGraphRuntimeState();
    activeSemanticRuntimeState = createEmptySemanticRuntimeState();
    activeCampaignRuntimeState.versions = new Map<string, number>();
    queryStateSnapshotCache = null;
    aggregateDeltaCache = null;
    dataGapsCache = null;
    anomaliesCache = null;
    autoExperimentReplayCache = null;
    autoInsightReplayCache = null;
    persistenceMetricsJsonCache = null;
    persistenceSampleJsonCache = null;
    activeVectorCollectionReady = false;
    registry.clear();
    lastTimelineQuery = null;
    lastDrilldownQuery = null;
    keywordIndex = new MiniSearch<{ 'id': string; 'text': string }>(createKeywordIndexOptions());
    Query.invalidateCaches();

    await waitForPipelineRunsToDrain();
    if (persistenceStore !== null) {
      await WorkerPersistence.clear(persistenceStore);
      postPersistenceStatus(ctx, 'cleared', null, null);
    }
    if (container !== null) {
      const containerForDispose: ServiceContainer = container;
      await containerLifecycleLock.run(() => {
        return containerForDispose.disposeAll();
      });
    }

    if (!isCurrentGeneration(generation)) {
      return;
    }

    postAggregateDelta(ctx);
    scheduleMetricsDiagnostics(
      ctx,
      'clear',
      captureMetricsDiagnosticsTicket(ConfigEntity.CONFIG_DEFAULTS.sourceEval.minBaselineSamples)
    );
    ctx.postMessage({ 'type': 'cleared' } satisfies Protocol.ClearedMsgType);
  }
}

class Upload {
  static async handle(msg: Protocol.UploadMsgType, ctx: WorkerContextType): Promise<void> {
    const generation = ingestGeneration;
    logger.info(Log.entry({
      'component': 'worker',
      'context': { 'uploadId': msg.uploadId },
      'message': `upload received uploadId=${msg.uploadId}`,
      'operation': 'upload'
    }));

    // Acquire or create the persistent service container.
    activeContainer ??= new ServiceContainer({ 'forBrowser': IS_BROWSER, 'logger': logger });
    const container = activeContainer;

    // ── prepare:load — constructs geo/time/scoring/adapters/coinsort. ─────
    // No TieredGraphStore, no Comunica, no embedder on the load path.
    const loadWasPrepared = container.loadPrepared;
    if (!loadWasPrepared) {
      ctx.postMessage({ 'phase': 'load', 'status': 'start', 'type': 'prepare:phase' } satisfies Protocol.PreparePhaseMsgType);
    }
    await containerLifecycleLock.run(() => { return container.prepareLoad(); });
    if (!isCurrentGeneration(generation)) {
      return;
    }
    if (!loadWasPrepared) {
      ctx.postMessage({ 'phase': 'load', 'status': 'done', 'type': 'prepare:phase' } satisfies Protocol.PreparePhaseMsgType);
    }

    const services = container.services();

    const source: SourcePayload.Type = {
      'fileId': msg.uploadId,
      'fileName': msg.file.name,
      'formatHint': null,
      'mimeType': msg.file.type.length > 0 ? msg.file.type : null,
      'sizeBytes': msg.file.size,
      'source': msg.file as Blob,
      'uploadedAt': Date.now()
    };

    // F-PERF-12: sample-detect and opening the checkpoint store are
    // independent of each other's result — run them concurrently instead of
    // waiting for detect before even starting the (later-needed) store open.
    // Harmless to open unconditionally: if the file isn't auto-proceeded
    // below, the opened store is simply never used again.
    const [detection, checkpointStore] = await Promise.all([
      SampleDetect.detect({ 'adapters': services.adapters, 'blob': msg.file }),
      openCheckpointStore()
    ]);
    if (!isCurrentGeneration(generation)) {
      return;
    }
    const autoProceeded = detection.confidence >= services.config.llmConfidenceThreshold;

    ctx.postMessage({
      'autoProceeded': autoProceeded,
      'confidence': detection.confidence,
      'detectedModel': detection.model,
      'fileName': msg.file.name,
      'recordType': detection.recordType,
      'type': 'source:detected',
      'uploadId': msg.uploadId
    } satisfies Protocol.SourceDetectedMsgType);

    if (!autoProceeded) {
      activePendingUploads.set(msg.uploadId, { 'file': msg.file, 'generation': generation, 'source': source });

      // Run induction pass for unknown/ambiguous detections.
      if (detection.model === 'unknown' || detection.model === 'ambiguous') {
        const slice = msg.file.slice(0, 65536);
        const text = await slice.text();
        const firstChar = text.trimStart()[0];
        const isCsv = firstChar !== '[' && firstChar !== '{';
        if (isCsv) {
          const inducedRows = SampleCsv.parse(text, 20);
          if (inducedRows.length > 0) {
            const llmClient = WorkerLlmFactory.create(activeLlmConfig, {
              'contextLabel': `schema-induction:${msg.uploadId}`
            });
            const inductionResult = await InductionPass.run({
              'adapters': services.adapters,
              'fileName': msg.file.name,
              'llmClient': llmClient,
              'rows': inducedRows,
              'totalRows': inducedRows.length,
              'uploadId': msg.uploadId
            });
            ctx.postMessage({
              'columns': inductionResult.columns,
              'fileName': msg.file.name,
              'fingerprintGuess': inductionResult.fingerprintGuess,
              'inducedSchemaId': inductionResult.inducedSchemaId,
              'type': 'schema:proposed',
              'uploadId': msg.uploadId
            } satisfies Protocol.SchemaProposedMsgType);
          }
        }
      }

      return;
    }

    // Resolve adaptive load-stage knobs (allow set-cap override for recordClamp).
    const stageConfig = StageConfig.resolve();
    // Construct an LLM client from the latest config received from the main
    // thread. Degrades to NoopLlmClient when no config is present or when
    // instantiation throws (e.g. gemini-nano / web-llm require main-thread APIs).
    const llmTelemetry: LlmRetryTelemetryType = { 'degradedCount': 0, 'retryCount': 0 };
    const llmClient = WorkerLlmFactory.create(activeLlmConfig, {
      'contextLabel': `upload:${msg.uploadId}`,
      'telemetry': llmTelemetry
    });

    enqueueIngest(() => IngestAndPost.run({
      'checkpointStore': checkpointStore,
      'ctx': ctx,
      'llmClient': llmClient,
      'llmTelemetry': llmTelemetry,
      'services': services,
      'source': source,
      'stageConfig': stageConfig,
      'generation': generation,
      'uploadId': msg.uploadId
    }), msg.uploadId);
  }
}
class ConfirmSource {
  static async handle(msg: Protocol.ConfirmSourceMsgType, ctx: WorkerContextType): Promise<void> {
    const pending = activePendingUploads.get(msg.uploadId);
    if (pending === undefined) {
      logger.warn(Log.entry({
        'component': 'worker',
        'context': { 'uploadId': msg.uploadId },
        'message': `confirm-source for unknown uploadId=${msg.uploadId}`,
        'operation': 'confirm-source-miss'
      }));
      return;
    }
    if (!isCurrentGeneration(pending.generation)) {
      activePendingUploads.delete(msg.uploadId);
      return;
    }
    activePendingUploads.delete(msg.uploadId);

    if (activeContainer === null) {
      return; // Container cleared before confirm arrived.
    }
    const services = activeContainer.services();
    const stageConfig = StageConfig.resolve();
    const generation = ingestGeneration;
    const llmTelemetry: LlmRetryTelemetryType = { 'degradedCount': 0, 'retryCount': 0 };
    const llmClient = WorkerLlmFactory.create(activeLlmConfig, {
      'contextLabel': `confirm-source:${msg.uploadId}`,
      'telemetry': llmTelemetry
    });
    const checkpointStore = await openCheckpointStore();
    if (!isCurrentGeneration(generation)) {
      return;
    }

    enqueueIngest(() => IngestAndPost.run({
      'checkpointStore': checkpointStore,
      'ctx': ctx,
      'forcedModel': msg.model,
      'llmClient': llmClient,
      'llmTelemetry': llmTelemetry,
      'services': services,
      'source': pending.source,
      'stageConfig': stageConfig,
      'generation': generation,
      'uploadId': msg.uploadId
    }), msg.uploadId);
  }
}

class ConfirmMapping {
  static async handle(msg: Protocol.ConfirmMappingMsgType, ctx: WorkerContextType): Promise<void> {
    const pending = activePendingUploads.get(msg.uploadId);
    if (pending === undefined) {
      logger.warn(Log.entry({
        'component': 'worker',
        'context': { 'uploadId': msg.uploadId },
        'message': `confirm-mapping for unknown uploadId=${msg.uploadId}`,
        'operation': 'confirm-mapping-miss'
      }));
      return;
    }
    if (!isCurrentGeneration(pending.generation)) {
      activePendingUploads.delete(msg.uploadId);
      return;
    }
    activePendingUploads.delete(msg.uploadId);

    if (activeContainer === null) {
      return;
    }

    const services = activeContainer.services();
    const stageConfig = StageConfig.resolve();
    const generation = ingestGeneration;
    const llmTelemetry: LlmRetryTelemetryType = { 'degradedCount': 0, 'retryCount': 0 };
    const llmClient = WorkerLlmFactory.create(activeLlmConfig, {
      'contextLabel': `confirm-mapping:${msg.uploadId}`,
      'telemetry': llmTelemetry
    });
    const checkpointStore = await openCheckpointStore();
    if (!isCurrentGeneration(generation)) {
      return;
    }

    const inducedServices: DagServices.Interface = {
      'adapters': new InducedAdapter.Decorator(services.adapters, msg.mapping),
      ...(services.bus !== undefined ? { 'bus': services.bus } : {}),
      'coinsort': services.coinsort,
      'config': services.config,
      'embedder': services.embedder,
      'geo': services.geo,
      'graphStore': services.graphStore,
      'iriMint': services.iriMint,
      'llm': services.llm,
      'scoring': services.scoring,
      'time': services.time,
      'vecStore': services.vecStore
    };

    enqueueIngest(() => IngestAndPost.run({
      'checkpointStore': checkpointStore,
      'ctx': ctx,
      'forcedModel': InducedAdapter.ADAPTER_ID,
      'llmClient': llmClient,
      'llmTelemetry': llmTelemetry,
      'services': inducedServices,
      'source': pending.source,
      'stageConfig': stageConfig,
      'generation': generation,
      'uploadId': msg.uploadId
    }), msg.uploadId);
  }
}

/**
 * Handles the operator declining a schema-mapping proposal outright (F-S-13's
 * "Remove file" action). The retained Blob for this upload is never ingested —
 * instead the file is routed through the SAME dead-letter mechanism every
 * other pipeline-stage reject uses (`RejectsGraph.write` + `postRejectRows`),
 * so declining a mapping is visible in the Rejects tab rather than the file
 * silently vanishing.
 */
class RejectMapping {
  static async handle(msg: Protocol.RejectMappingMsgType, ctx: WorkerContextType): Promise<void> {
    const pending = activePendingUploads.get(msg.uploadId);
    if (pending === undefined) {
      logger.warn(Log.entry({
        'component': 'worker',
        'context': { 'uploadId': msg.uploadId },
        'message': `reject-mapping for unknown uploadId=${msg.uploadId}`,
        'operation': 'reject-mapping-miss'
      }));
      return;
    }
    if (!isCurrentGeneration(pending.generation)) {
      activePendingUploads.delete(msg.uploadId);
      return;
    }
    activePendingUploads.delete(msg.uploadId);

    // A schema-mapping proposal only ever exists after Upload.handle's
    // prepareLoad() has already run for this session, so activeContainer is
    // guaranteed non-null here — but prepareReify() may not have run yet
    // (the induction/pending-mapping branch returns before IngestAndPost.run
    // ever calls it), so the graph store this write needs may not exist yet.
    const generation = ingestGeneration;
    activeContainer ??= new ServiceContainer({ 'forBrowser': IS_BROWSER, 'logger': logger });
    await containerLifecycleLock.run(async () => {
      if (!isCurrentGeneration(generation)) { return; }
      await activeContainer?.prepareLoad();
      await activeContainer?.prepareReify();
    });
    if (!isCurrentGeneration(generation) || activeContainer === null) {
      return;
    }
    const services = activeContainer.services();

    const reject: RejectCapture.Type = {
      'detectedModel': null,
      'fileId': msg.uploadId,
      'rawRow': null,
      'reason': msg.reason,
      'rowIndex': null,
      'stage': 'schema-mapping',
      'timestamp': Date.now()
    };

    await RejectsGraph.write([reject], services.graphStore);
    bumpActiveGraphVersion();
    postRejectRows(ctx, [reject], () => { const result = msg.uploadId;
      return result; });
  }
}

/** One decoded canonical record paired with the subject IRI it was fetched from. */
type DecodedRecordType = { 'iri': string; 'record': Record<string, unknown> };

const VIEWPORT_RECORD_DECODE_BATCH_SIZE = 96;
const VIEWPORT_RECORD_REQUEST_CACHE_MAX = 64;
const VIEWPORT_RECORD_REQUEST_TTL_MS = 8_000;

type ViewportRecordsPayloadType = {
  'points': Protocol.RecordPointType[];
  'returned': number;
  'total': number;
};

/**
 * GraphRecordFetch — geohash-pushed-down candidate fetch + typed decode +
 * dimension-key filter for viewport record queries. Viewport LOD needs a
 * bucket's graph-backed record points reconstructed on demand.
 */
class GraphRecordFetch {
  static async #decodeRecord(
    iri: string,
    dataGraphNode: ReturnType<typeof DataFactory.namedNode>,
    graphStore: TieredGraphStore
  ): Promise<DecodedRecordType[]> {
    const subjectNode = DataFactory.namedNode(iri);
    const iriQuads = graphStore.rawStore.getQuads(subjectNode, null, null, dataGraphNode) as unknown as QuadInterface[];
    for (const [, schema] of EntitySchemaByType.map) {
      const instances = LeadographyRegistry.fromQuads(schema, iriQuads) as unknown as Record<string, unknown>[];
      if (instances.length > 0) {
        return instances.map((record) => { return { 'iri': iri, 'record': record }; });
      }
    }
    return [];
  }

  static async forDimensionKey(
    dk: GeoSegmentMetrics.DimensionKeyType,
    graphStore: TieredGraphStore
  ): Promise<DecodedRecordType[]> {
    // Geohash-narrowed candidate fetch. geohash is stored as a plain string
    // literal — no xsd datatype — so the SPARQL match is always correct.
    // Dimension-key filtering (country, localHour, device) happens below on
    // typed decoded values, eliminating the xsd:integer vs plain-string mismatch.
    const sparql = DrilldownQuery.build(dk);

    const result = await graphStore.sparqlSelect(sparql);
    if (!result.success || result.data === null) {
      return [];
    }

    // Collect candidate record IRIs from the geohash-narrowed SELECT.
    const seenIris = new Set<string>();
    const candidateIris: string[] = [];
    for (const binding of result.data) {
      const iriVal = binding.bindings['record'];
      if (iriVal?.type === 'uri' && !seenIris.has(iriVal.value)) {
        seenIris.add(iriVal.value);
        candidateIris.push(iriVal.value);
      }
    }

    if (candidateIris.length === 0) {
      return [];
    }

    // Data graph the ABox quads live in — used per-IRI to fetch each subject's quads.
    const dataGraphNode = DataFactory.namedNode(LeadographyIris.dataGraph);

    const decoded: DecodedRecordType[] = [];
    for (let i = 0; i < candidateIris.length; i += VIEWPORT_RECORD_DECODE_BATCH_SIZE) {
      const batch = candidateIris.slice(i, i + VIEWPORT_RECORD_DECODE_BATCH_SIZE);
      const decodedBatch = await Promise.all(
        batch.map((iri) => { return GraphRecordFetch.#decodeRecord(iri, dataGraphNode, graphStore); })
      );
      for (const entry of decodedBatch) {
        if (entry.length > 0) {
          decoded.push(...entry);
        }
      }
    }

    // Dimension-key filter on typed decoded values.
    // Fold-internal sentinels ('000' for no-geo, 'ZZ' for no-country) mean
    // "absent" in the graph: no-geo records emit no geohash triple, no-country
    // records emit no country triple. json-tology's `fromQuads` OMITS the key
    // entirely for a nullable property with no matching quad (`undefined`,
    // confirmed by direct decode inspection) rather than filling in an
    // explicit `null` — so an absence check must accept BOTH `null` and
    // `undefined` (F-U-11's sentinel-bucket fix), not just `null`.
    const isAbsent = (value: unknown): boolean => { return value === null || value === undefined; };
    return decoded.filter(({ record }) => {
      if (dk.geohash === '000') {
        if (!isAbsent(record['geohash'])) { return false; }
      } else if (record['geohash'] !== dk.geohash) { return false; }
      if (dk.country === 'ZZ') {
        if (!isAbsent(record['country'])) { return false; }
      } else if (record['country'] !== dk.country) { return false; }
      if (dk.daypart === 0) {
        const lh = record['localHour'];
        if (!isAbsent(lh) && lh !== 0) { return false; }
      } else if (record['localHour'] !== dk.daypart) { return false; }
      if (dk.device === null) {
        if (!isAbsent(record['device'])) { return false; }
      } else if (record['device'] !== dk.device) { return false; }
      return true;
    });
  }
}

async function recordsForPocketIds(
  graphStore: TieredGraphStore,
  pocketIds: readonly string[]
): Promise<DecodedRecordType[]> {
  const uniquePocketIds = new Set(pocketIds);
  const fetches: Promise<DecodedRecordType[]>[] = [];
  for (const pocketId of uniquePocketIds) {
    const bucket = activePocketRuntimeState.metrics[pocketId];
    if (bucket === undefined) {
      continue;
    }
    fetches.push(GraphRecordFetch.forDimensionKey(bucket.dimensionKey, graphStore));
  }
  if (fetches.length === 0) {
    return [];
  }
  const settled = await Promise.all(fetches);
  const decoded: DecodedRecordType[] = [];
  for (const batch of settled) {
    if (batch.length > 0) {
      decoded.push(...batch);
    }
  }
  return decoded;
}

class Query {
  static readonly #cacheTtlMs = 5000;
  static readonly #payloadCache = new Map<string, {
    'expiresAtMs': number;
    'payload': Protocol.DrilldownPayloadType | Protocol.EvidencePayloadType | null;
    'points': Protocol.MapPointType[] | null;
  }>();
  static readonly #inFlight = new Map<string, Promise<{
    'payload': Protocol.DrilldownPayloadType | Protocol.EvidencePayloadType | null;
    'points': Protocol.MapPointType[] | null;
  }>>();

  static #cacheFingerprint(): string {
    return buildProjectionFingerprint(activeConfig, activePocketRuntimeState.metricsVersion, activeSampleRuntimeState.version);
  }

  static scopedPocketIdsForScope(scope: Protocol.DrilldownScopeType): ReadonlySet<string> | null {
    if (scope.kind === 'pocket') {
      return new Set([scope.pocketId]);
    }
    if (scope.kind === 'pockets') {
      return new Set(scope.pocketIds);
    }
    if (scope.kind === 'filters') {
      return Query.#filterScopePocketIds(scope);
    }
    return null;
  }

  static #scopedPocketIdsFor(msg: Protocol.QueryMsgType): ReadonlySet<string> | null {
    if (msg.queryVariant === 'evidence') {
      return new Set([msg.pocketId]);
    }
    if (msg.queryVariant !== 'drilldown') {
      return null;
    }
    return Query.scopedPocketIdsForScope(msg.scope);
  }

  static #filterScopePocketIds(
    scope: Protocol.DrilldownFilterScopeType
  ): ReadonlySet<string> {
    const pocketIds = new Set<string>();
    for (const pocket of activePocketRuntimeState.projections.values()) {
      const geo = pocket.geoType === 'none' ? 'unresolved' : 'resolved';
      if (!Query.matchesRequired(pocket.country, scope.country)) {
        continue;
      }
      if (!Query.matchesOptional(pocket.device, scope.device)) {
        continue;
      }
      if (!Query.matchesRequired(geo, scope.geo)) {
        continue;
      }
      if (!Query.matchesOptional(pocket.source, scope.source)) {
        continue;
      }
      if (!Query.matchesRequired(pocket.tier, scope.tier)) {
        continue;
      }
      pocketIds.add(pocket.pocketId);
    }
    return pocketIds;
  }

  static captureScopedFreshnessForScope(scope: Protocol.DrilldownScopeType): ScopedQueryFreshnessType | null {
    const scopedPocketIds = Query.scopedPocketIdsForScope(scope);
    if (scopedPocketIds === null) {
      return null;
    }
    return {
      'configVersion': activeConfigVersion,
      'pocketVersionSnapshot': captureScopedVersions(scopedPocketIds, activePocketRuntimeState.versions),
      'scopedPocketIds': scopedPocketIds
    };
  }

  static #captureScopedFreshness(msg: Protocol.QueryMsgType): ScopedQueryFreshnessType | null {
    const scopedPocketIds = Query.#scopedPocketIdsFor(msg);
    if (scopedPocketIds === null) {
      return null;
    }
    return {
      'configVersion': activeConfigVersion,
      'pocketVersionSnapshot': captureScopedVersions(scopedPocketIds, activePocketRuntimeState.versions),
      'scopedPocketIds': scopedPocketIds
    };
  }

  static isScopedFreshnessCurrent(freshness: ScopedQueryFreshnessType): boolean {
    return activeConfigVersion === freshness.configVersion
      && areScopedVersionsCurrent(freshness.pocketVersionSnapshot, activePocketRuntimeState.versions);
  }

  static #cacheFingerprintForScopedFreshness(freshness: ScopedQueryFreshnessType): string {
    return JSON.stringify({
      'configVersion': freshness.configVersion,
      'pocketVersions': [...freshness.pocketVersionSnapshot.entries()].sort(([left], [right]) => {
        return left.localeCompare(right);
      })
    });
  }

  static #cacheKeyFromFingerprint(msg: Protocol.QueryMsgType, fingerprint: string): string {
    const base = {
      'drilldownConfig': msg.queryVariant === 'drilldown' ? msg.drilldownConfig : null,
      'pocketId': msg.queryVariant === 'evidence' ? msg.pocketId : null,
      'queryVariant': msg.queryVariant,
      'scope': msg.queryVariant === 'drilldown' ? msg.scope : null,
      'fingerprint': fingerprint
    };
    return JSON.stringify(base);
  }

  static #cacheGet(
    key: string
  ): {
    'payload': Protocol.DrilldownPayloadType | Protocol.EvidencePayloadType | null;
    'points': Protocol.MapPointType[] | null;
  } | null {
    const cached = Query.#payloadCache.get(key);
    if (cached === undefined || cached.expiresAtMs <= Date.now()) {
      if (cached !== undefined) {
        Query.#payloadCache.delete(key);
      }
      return null;
    }
    return cached;
  }

  static #cacheSet(
    key: string,
    payload: Protocol.DrilldownPayloadType | Protocol.EvidencePayloadType | null,
    points: Protocol.MapPointType[] | null
  ): void {
    Query.#payloadCache.set(key, { 'expiresAtMs': Date.now() + Query.#cacheTtlMs, 'payload': payload, 'points': points });
  }

  static #clearCaches(): void {
    Query.#payloadCache.clear();
    Query.#inFlight.clear();
  }

  static invalidateCaches(): void {
    Query.#clearCaches();
  }

  static async handle(msg: Protocol.QueryMsgType, ctx: WorkerContextType): Promise<void> {
    let lastPayload:
      | {
        'payload': Protocol.DrilldownPayloadType | Protocol.EvidencePayloadType | null;
        'points': Protocol.MapPointType[] | null;
      }
      | null = null;
    for (let attempt = 0; attempt < DIRECT_QUERY_SNAPSHOT_RETRY_LIMIT; attempt += 1) {
      const scopedFreshness = Query.#captureScopedFreshness(msg);
      const snapshot = await captureQueryStateSnapshotForPocketIds(scopedFreshness?.scopedPocketIds ?? null);
      if (scopedFreshness !== null && snapshot.configVersion !== scopedFreshness.configVersion) {
        continue;
      }
      const cacheFingerprint = scopedFreshness !== null
        ? Query.#cacheFingerprintForScopedFreshness(scopedFreshness)
        : snapshot.fingerprint;
      const cacheKey = Query.#cacheKeyFromFingerprint(msg, cacheFingerprint);
      const cached = Query.#cacheGet(cacheKey);
      if (cached !== null) {
        lastPayload = cached;
        if (
          scopedFreshness !== null
            ? !Query.isScopedFreshnessCurrent(scopedFreshness)
            : (!isQueryStateSnapshotCurrent(snapshot) || Query.#cacheFingerprint() !== snapshot.fingerprint)
        ) {
          continue;
        }
        ctx.postMessage({
          'payload': cached.payload,
          'queryId': msg.queryId,
          'type': 'query:result'
        } satisfies Protocol.QueryResultMsgType);
        if (cached.points !== null) {
          ctx.postMessage({
            'points': cached.points,
            'queryId': msg.queryId,
            'type': 'drilldown:map'
          } satisfies Protocol.DrilldownMapResultMsgType);
        }
        return;
      }

      let inFlight = Query.#inFlight.get(cacheKey);
      if (inFlight === undefined) {
        inFlight = Query.#computePayload(msg, snapshot)
          .then((result) => {
            Query.#cacheSet(cacheKey, result.payload, result.points);
            return result;
          })
          .finally(() => { Query.#inFlight.delete(cacheKey); });
        Query.#inFlight.set(cacheKey, inFlight);
      }

      const payloadResult = await inFlight;
      lastPayload = payloadResult;
      if (
        scopedFreshness !== null
          ? !Query.isScopedFreshnessCurrent(scopedFreshness)
          : (!isQueryStateSnapshotCurrent(snapshot) || Query.#cacheFingerprint() !== snapshot.fingerprint)
      ) {
        continue;
      }
      ctx.postMessage({
        'payload': payloadResult.payload,
        'queryId': msg.queryId,
        'type': 'query:result'
      } satisfies Protocol.QueryResultMsgType);
      if (payloadResult.points !== null) {
        ctx.postMessage({
          'points': payloadResult.points,
          'queryId': msg.queryId,
          'type': 'drilldown:map'
        } satisfies Protocol.DrilldownMapResultMsgType);
      }
      return;
    }

    if (lastPayload === null) {
      return;
    }
    ctx.postMessage({
      'payload': lastPayload.payload,
      'queryId': msg.queryId,
      'type': 'query:result'
    } satisfies Protocol.QueryResultMsgType);
    if (lastPayload.points !== null) {
      ctx.postMessage({
        'points': lastPayload.points,
        'queryId': msg.queryId,
        'type': 'drilldown:map'
      } satisfies Protocol.DrilldownMapResultMsgType);
    }
  }

  static async replayIfCurrent(
    msg: Protocol.QueryMsgType,
    ctx: WorkerContextType,
    guard: ProjectionReplayGuardType
  ): Promise<void> {
    const scopedFreshness = Query.#captureScopedFreshness(msg);
    const snapshot = await captureQueryStateSnapshotForPocketIds(scopedFreshness?.scopedPocketIds ?? null);
    if (scopedFreshness !== null && snapshot.configVersion !== scopedFreshness.configVersion) {
      return;
    }
    const cacheFingerprint = scopedFreshness !== null
      ? Query.#cacheFingerprintForScopedFreshness(scopedFreshness)
      : snapshot.fingerprint;
    const cacheKey = Query.#cacheKeyFromFingerprint(msg, cacheFingerprint);
    const cached = Query.#cacheGet(cacheKey);
    if (cached !== null) {
      if (
        !isProjectionReplayGuardCurrent(guard)
        || (
          scopedFreshness !== null
            ? !Query.isScopedFreshnessCurrent(scopedFreshness)
            : !isQueryStateSnapshotCurrent(snapshot)
        )
      ) {
        return;
      }
      ctx.postMessage({
        'payload': cached.payload,
        'queryId': msg.queryId,
        'type': 'query:result'
      } satisfies Protocol.QueryResultMsgType);
      if (cached.points !== null) {
        ctx.postMessage({
          'points': cached.points,
          'queryId': msg.queryId,
          'type': 'drilldown:map'
        } satisfies Protocol.DrilldownMapResultMsgType);
      }
      return;
    }

    const payloadResult = await Query.#computePayload(msg, snapshot);
    if (
      !isProjectionReplayGuardCurrent(guard)
      || (
        scopedFreshness !== null
          ? !Query.isScopedFreshnessCurrent(scopedFreshness)
          : (!isQueryStateSnapshotCurrent(snapshot) || Query.#cacheFingerprint() !== snapshot.fingerprint)
      )
    ) {
      return;
    }
    Query.#cacheSet(cacheKey, payloadResult.payload, payloadResult.points);
    ctx.postMessage({
      'payload': payloadResult.payload,
      'queryId': msg.queryId,
      'type': 'query:result'
    } satisfies Protocol.QueryResultMsgType);
    if (payloadResult.points !== null) {
      ctx.postMessage({
        'points': payloadResult.points,
        'queryId': msg.queryId,
        'type': 'drilldown:map'
      } satisfies Protocol.DrilldownMapResultMsgType);
    }
  }

  static async #computePayload(msg: Protocol.QueryMsgType, snapshot: QueryStateSnapshotType): Promise<{
    'payload': Protocol.DrilldownPayloadType | Protocol.EvidencePayloadType | null;
    'points': Protocol.MapPointType[] | null;
  }> {
    if (msg.queryVariant !== 'drilldown') {
      const bucket = snapshot.metrics[msg.pocketId];
      if (bucket === undefined) {
        return {
          'payload': null,
          'points': null
        };
      }
      const coord = PocketCoord.resolve(
        bucket.dimensionKey.country,
        bucket.dimensionKey.geohash
      );
      const tier = bucket.metrics.tier ?? 'uncertain';
      // The floor a tier is measured against, per scoreBandTier's banding:
      // scale is at/above scaleFloor, watchlist at/above watchFloor, and both
      // uncertain (at/above) and poison (below) are measured against
      // poisonFloor — the real, user-tunable thresholds from activeConfig.
      const tierFloor: Record<Protocol.LeadTierType, number> = {
        'poison': snapshot.config.tierThresholds.poisonFloor,
        'scale': snapshot.config.tierThresholds.scaleFloor,
        'uncertain': snapshot.config.tierThresholds.poisonFloor,
        'watchlist': snapshot.config.tierThresholds.watchFloor
      };
      const thresholdCrossed = String(tierFloor[tier]);

      // Duplicate count: identity-cluster size for the pocket's representative
      // record, same pocket→entityIri resolution the trace-lineage capability
      // uses (bucket.sampleIris[0]) and the same identity query LineageQuery
      // already runs for the lineage panel.
      let duplicateCount = 0;
      const representativeIri = bucket.sampleIris[0];
      if (representativeIri !== undefined) {
        const services = ActiveServices.get();
        if (services !== null) {
          const lineageEntries = await LineageQuery.run(representativeIri, services.graphStore);
          duplicateCount = lineageEntries.filter((e) => { return e.relation === 'identity'; }).length;
        }
      }

      const netRevenue = nonNegative(bucket.counters.revenue + bucket.counters.saleValue - bucket.counters.refundValue);
      const spend = nonNegative(bucket.attributedSpend ?? bucket.counters.spend);
      const platformReportedConversions = nonNegative(bucket.counters.reportedConversions);
      const postbacks = nonNegative(bucket.counters.postbackCount);
      const truthGap = Math.max(0, platformReportedConversions - postbacks);
      const truthGapRate = platformReportedConversions > 0 ? clamp01(truthGap / platformReportedConversions) : 0;
      const truthDelta: Protocol.EvidenceTruthDeltaType = {
        'approvedPostbacks': bucket.counters.approvedCount,
        'clicks': bucket.counters.clickCount,
        'complaints': bucket.counters.complaintCount,
        'crmDuplicates': bucket.counters.duplicateCount,
        'crmValidContacts': bucket.counters.validContactCount,
        'leads': bucket.counters.leadCount,
        'margin': bucket.metrics.margin,
        'netRevenue': netRevenue,
        'payout': nonNegative(bucket.counters.payout),
        'platformReportedConversions': platformReportedConversions,
        'postbacks': postbacks,
        'rejectedPostbacks': bucket.counters.rejectedCount,
        'spend': spend,
        'truthGap': truthGap,
        'truthGapRate': truthGapRate,
        'unsubscribes': bucket.counters.unsubscribeCount
      };

      refreshProfitDiscovery();
      const pocketProjection = activePocketRuntimeState.projections.get(msg.pocketId) ?? bucketToPocket(msg.pocketId, bucket);
      const evidence: Protocol.EvidencePayloadType = {
        'campaignIds': pocketProjection.campaignIds,
        'confidence': bucket.metrics.trafficQuality ?? 0,
        'duplicateCount': duplicateCount,
        'inputs': {
          'approvedLeadRate': bucket.metrics.approvedLeadRate,
          'clickCount': bucket.counters.clickCount,
          'cpl': bucket.metrics.cpl,
          'daypart': bucket.dimensionKey.daypart,
          'device': bucket.dimensionKey.device,
          'duplicateCount': bucket.counters.duplicateCount,
          'leadCount': bucket.counters.leadCount,
          'margin': bucket.metrics.margin,
          'offerId': bucket.facets.offerIds.length === 1 ? bucket.facets.offerIds[0]! : null,
          'platform': bucket.platforms.length > 0 ? bucket.platforms.join(', ') : null,
          'postbackCount': bucket.counters.postbackCount,
          'rejectedCount': bucket.counters.rejectedCount,
          'reportedConversions': bucket.counters.reportedConversions,
          'revenuePerLead': bucket.metrics.revenuePerLead,
          'spend': spend,
          'truthGapRate': truthGapRate
        },
        'lat': coord.lat,
        'lng': coord.lng,
        'pocketId': msg.pocketId,
        'profitAction': pocketProjection.profitAction ?? null,
        'profitDiscovery': pocketProjection.profitDiscovery ?? null,
        'profitMetrics': pocketProjection.profitMetrics ?? null,
        'sampleIris': bucket.sampleIris,
        'sampleSize': bucket.counters.totalCount,
        'sourceRows': bucket.sourceRows ?? [],
        'thresholdCrossed': thresholdCrossed,
        'tier': tier,
        'truthDelta': truthDelta
      };
      return {
        'payload': evidence,
        'points': null
      };
    }

    const buckets = Query.bucketsForScope(msg.scope, snapshot.metrics);
    if (buckets.length === 0) {
      const emptyPayload = Query.emptyPayload(msg.scope);
      return {
        'payload': emptyPayload,
        'points': []
      };
    }

    const { discovery, groupRoot, mapPoints, retainedCount } = await Query.drilldownFromRetained(msg, buckets, snapshot);
    const drilldown: Protocol.DrilldownPayloadType = {
      'counters': Query.sumBucketCounters(buckets),
      'discovery': discovery,
      'groupRoot': groupRoot,
      'retainedCount': retainedCount,
      'sampleIris': Query.sampleIrisForBuckets(buckets),
      'scope': msg.scope
    };
    return {
      'payload': drilldown,
      'points': mapPoints
    };
  }

  static graphRecordFilter(
    msg: DrilldownRecordFilterMsgType,
    services: DagServices.Interface,
    snapshot: QueryStateSnapshotType
  ): GraphRecordFilterType {
    const buckets = Query.bucketsForScope(msg.scope, snapshot.metrics);
    const hasConfigFilters = (msg.drilldownConfig.filter?.length ?? 0) > 0;
    if (buckets.length === 0) {
      return { 'allowedRecordIris': new Set() };
    }
    if (!hasConfigFilters && Query.isOpenFilterScope(msg.scope)) {
      return { 'allowedRecordIris': null };
    }

    const scoped = Query.recordsForBuckets(buckets, snapshot);
    const allowedRecordIris = new Set<string>();
    for (const entry of scoped) {
      if (!Query.recordMatchesGraphDrilldown(entry.record, msg)) { continue; }
      const iri = Query.recordIriFor(services, entry.sourceRecord, entry.retainedIndex);
      if (iri !== null) { allowedRecordIris.add(iri); }
    }
    return { 'allowedRecordIris': allowedRecordIris };
  }

  private static bucketsForScope(
    scope: Protocol.DrilldownScopeType,
    metrics: GeoSegmentMetrics.FoldAccumulatorType
  ): ScopedBucketType[] {
    if (scope.kind === 'pocket') {
      const bucket = metrics[scope.pocketId];
      return bucket === undefined ? [] : [{ 'bucket': bucket, 'pocketId': scope.pocketId }];
    }
    if (scope.kind === 'pockets') {
      const ids = new Set(scope.pocketIds);
      return Object.entries(metrics)
        .filter(([pocketId, bucket]) => { return ids.has(pocketId) && Query.bucketMatchesFilterScope(bucket, scope); })
        .map(([pocketId, bucket]) => { return { 'bucket': bucket, 'pocketId': pocketId }; });
    }
    return Object.entries(metrics)
      .filter(([, bucket]) => { return Query.bucketMatchesFilterScope(bucket, scope); })
      .map(([pocketId, bucket]) => { return { 'bucket': bucket, 'pocketId': pocketId }; });
  }

  private static isOpenFilterScope(scope: Protocol.DrilldownScopeType): boolean {
    return scope.kind === 'filters'
      && scope.country === null
      && scope.device === null
      && scope.geo === null
      && scope.projection === null
      && scope.source === null
      && scope.tier === null;
  }

  private static bucketMatchesFilterScope(
    bucket: GeoSegmentMetrics.Type,
    scope: Protocol.DrilldownFilterScopeType | Protocol.DrilldownPocketSetScopeType
  ): boolean {
    const coord = PocketCoord.resolve(bucket.dimensionKey.country, bucket.dimensionKey.geohash);
    const geo = coord.geoType === 'none' ? 'unresolved' : 'resolved';
    return Query.matchesRequired(bucket.dimensionKey.country, scope.country)
      && Query.matchesOptional(bucket.dimensionKey.device, scope.device)
      && Query.matchesRequired(geo, scope.geo)
      && Query.matchesOptional(Query.sourceForBucket(bucket), scope.source)
      && Query.matchesRequired(bucket.metrics.tier ?? 'uncertain', scope.tier);
  }

  private static matchesOptional(value: string | null, allowList: readonly string[] | null): boolean {
    if (allowList === null || value === null) { return true; }
    return allowList.includes(value);
  }

  private static matchesRequired(value: string, allowList: readonly string[] | null): boolean {
    if (allowList === null) { return true; }
    return allowList.includes(value);
  }

  private static sourceForBucket(bucket: GeoSegmentMetrics.Type): string | null {
    if (bucket.platforms.length === 0) { return null; }
    return bucket.platforms.join(', ');
  }

  private static emptyPayload(scope: Protocol.DrilldownScopeType): Protocol.DrilldownPayloadType {
    return {
      'counters': DrilldownSerializer.emptyCounters(),
      'discovery': DrilldownDiscoverySerializer.empty(),
      'groupRoot': null,
      'retainedCount': 0,
      'sampleIris': [],
      'scope': scope
    };
  }

  private static sampleIrisForBuckets(buckets: readonly ScopedBucketType[]): string[] {
    const seen = new Set<string>();
    const sampleIris: string[] = [];
    for (const { bucket } of buckets) {
      for (const iri of bucket.sampleIris) {
        if (!seen.has(iri)) {
          seen.add(iri);
          sampleIris.push(iri);
        }
      }
    }
    return sampleIris;
  }

  private static sumBucketCounters(buckets: readonly ScopedBucketType[]): Protocol.DrilldownCountersType {
    let counters = DrilldownSerializer.emptyCounters();
    for (const { bucket } of buckets) {
      counters = DrilldownSerializer.sumCounters(counters, bucket.counters);
    }
    return counters;
  }

  private static async drilldownFromRetained(
    msg: Protocol.DrilldownQueryMsgType,
    buckets: readonly ScopedBucketType[],
    snapshot: QueryStateSnapshotType
  ): Promise<{
    'discovery': Protocol.DrilldownDiscoveryType;
    'groupRoot': Protocol.DrilldownGroupNodeType | null;
    'mapPoints': Protocol.MapPointType[];
    'retainedCount': number;
  }> {
    const scoped = Query.recordsForBuckets(buckets, snapshot);
    const records = scoped.map((entry) => { const result = entry.record;
      return result; });

    if (records.length === 0) {
      return { 'discovery': DrilldownDiscoverySerializer.empty(), 'groupRoot': null, 'mapPoints': [], 'retainedCount': 0 };
    }

    // Build map points from decoded records. json-tology decodes latitude and
    // longitude as typed numbers, so a typeof guard is sufficient.
    const mapPoints: Protocol.MapPointType[] = [];
    for (const { bucket, 'record': rec } of scoped) {
      const lat = typeof rec['latitude'] === 'number' ? rec['latitude'] : null;
      const lng = typeof rec['longitude'] === 'number' ? rec['longitude'] : null;
      if (lat !== null && lng !== null && Number.isFinite(lat) && Number.isFinite(lng)) {
        mapPoints.push({ 'lat': lat, 'lng': lng, 'magnitude': undefined, 'tier': bucket.metrics.tier ?? 'uncertain' });
      }
    }

    const [discoveryResult, tree] = await Promise.all([
      (async () => {
        const analysisEngine = new DrillDown();
        return DrilldownDiscoverySerializer.serialize(analysisEngine.analyze(records, msg.drilldownConfig));
      })(),
      (async () => {
        return new DrillDown().group(records, msg.drilldownConfig);
      })()
    ]);

    return {
      'discovery': discoveryResult,
      'groupRoot': DrilldownSerializer.serialize(tree, snapshot.config),
      'mapPoints': mapPoints,
      'retainedCount': records.length
    };
  }

  private static recordsForBuckets(
    buckets: readonly ScopedBucketType[],
    snapshot: QueryStateSnapshotType
  ): ScopedDrilldownRecordType[] {
    const result: ScopedDrilldownRecordType[] = [];
    for (const { bucket, pocketId } of buckets) {
      const records = snapshot.sampleRecordsByPocket.get(pocketId) ?? [];
      for (let retainedIndex = 0; retainedIndex < records.length; retainedIndex += 1) {
        const record = records[retainedIndex];
        if (record === undefined) { continue; }
        result.push({
          'bucket': bucket,
          'pocketId': pocketId,
          'record': Query.drilldownRecord(record, bucket, pocketId),
          'retainedIndex': retainedIndex,
          'sourceRecord': record
        });
      }
    }
    return result;
  }

  private static recordMatchesGraphDrilldown(record: DataRecordType, msg: DrilldownRecordFilterMsgType): boolean {
    const configFilters = msg.drilldownConfig.filter ?? [];
    if (configFilters.length > 0 && filterEngine.applyFilters([record], [...configFilters]).length === 0) {
      return false;
    }

    const projection = msg.scope.projection ?? null;
    if (projection === null) { return true; }
    return Query.recordMatchesProjection(record, projection);
  }

  private static recordMatchesProjection(record: DataRecordType, projection: Protocol.DrilldownProjectionScopeType): boolean {
    const value = Query.projectedRecordValue(record, projection.field);
    return value !== null && projection.values.includes(value);
  }

  private static projectedRecordValue(record: DataRecordType, field: string): string | null {
    const direct = record[field];
    if (direct !== undefined && direct !== null) { return String(direct); }
    const drilldown = record['drilldown'];
    if (typeof drilldown === 'object' && drilldown !== null) {
      const nested = (drilldown as Record<string, unknown>)[field];
      if (nested !== undefined && nested !== null) { return String(nested); }
    }
    const drilldownField = `drilldown${field.charAt(0).toUpperCase()}${field.slice(1)}`;
    const enriched = record[drilldownField];
    return enriched === undefined || enriched === null ? null : String(enriched);
  }

  private static recordIriFor(services: DagServices.Interface, record: DataRecordType, retainedIndex: number): string | null {
    const recordType = typeof record['recordType'] === 'string' ? record['recordType'] : null;
    if (recordType === null) { return null; }
    const requiredKeys = REQUIRED_GRAPH_KEYS_BY_TYPE.get(recordType);
    if (requiredKeys === undefined) { return null; }
    const requiredFields: Record<string, unknown> = {};
    for (const key of requiredKeys) {
      requiredFields[key] = record[key];
    }
    const sourceFileId = typeof record['sourceFileId'] === 'string' ? record['sourceFileId'] : 'reify-stage';
    const sourceRowNumber = typeof record['sourceRowNumber'] === 'number' ? record['sourceRowNumber'] : retainedIndex;
    return services.iriMint.forRecord({
      'recordType': recordType,
      'requiredFields': requiredFields,
      'sourceLocator': { 'sourceFileId': sourceFileId, 'sourceRowNumber': sourceRowNumber }
    });
  }

  private static drilldownRecord(record: DataRecordType, bucket: GeoSegmentMetrics.Type, pocketId: string): DataRecordType {
    const coord = PocketCoord.resolve(bucket.dimensionKey.country, bucket.dimensionKey.geohash);
    const geo = coord.geoType === 'none' ? 'unresolved' : 'resolved';
    const source = Query.sourceForBucket(bucket);
    return {
      ...record,
      'drilldown': {
        'approvedCount': bucket.counters.approvedCount,
        'approvedLeadRate': bucket.metrics.approvedLeadRate,
        'campaignAttributedSpend': bucket.attributedSpend,
        'clickCount': bucket.counters.clickCount,
        'confidence': bucket.metrics.confidence,
        'country': bucket.dimensionKey.country,
        'cpl': bucket.metrics.cpl,
        'daypart': bucket.dimensionKey.daypart,
        'device': bucket.dimensionKey.device,
        'geo': geo,
        'geohash': bucket.dimensionKey.geohash,
        'leadCount': bucket.counters.leadCount,
        'margin': bucket.metrics.margin,
        'offer': bucket.facets.offerIds.length === 1 ? bucket.facets.offerIds[0]! : null,
        'page': bucket.dimensionKey.page,
        'pocketId': pocketId,
        'postbackCount': bucket.counters.postbackCount,
        'region': bucket.facets.regions.length === 1 ? bucket.facets.regions[0]! : null,
        'rejectedCount': bucket.counters.rejectedCount,
        'revenue': bucket.counters.revenue,
        'revenuePerLead': bucket.metrics.revenuePerLead,
        'score': bucket.metrics.trafficQuality,
        'source': source,
        'spend': bucket.counters.spend,
        'tier': bucket.metrics.tier ?? 'uncertain',
        'totalCount': bucket.counters.totalCount
      },
      'drilldownApprovedLeadRate': bucket.metrics.approvedLeadRate,
      'drilldownCountry': bucket.dimensionKey.country,
      'drilldownDevice': bucket.dimensionKey.device,
      'drilldownGeo': geo,
      'drilldownPocketId': pocketId,
      'drilldownScore': bucket.metrics.trafficQuality,
      'drilldownSource': source,
      'drilldownTier': bucket.metrics.tier ?? 'uncertain'
    };
  }

  static recordBucketKey(record: DataRecordType): string | null {
    const rawCountry = record['country'];
    const rawDaypart = record['localHour'];
    const rawDevice = record['device'];
    const rawGeohash = record['geohash'];
    const rawPage = record['page'];
    const country = typeof rawCountry === 'string' && rawCountry.length > 0 ? rawCountry : 'ZZ';
    const daypart = typeof rawDaypart === 'number' && Number.isFinite(rawDaypart) ? rawDaypart : 0;
    const device = typeof rawDevice === 'string' && rawDevice.length > 0 ? rawDevice : null;
    const geohash = typeof rawGeohash === 'string' && rawGeohash.length > 0 ? rawGeohash : '000';
    const page = typeof rawPage === 'string' && rawPage.length > 0 ? rawPage : null;
    return Query.recordBucketKeyFromParts(country, daypart, device, geohash, page);
  }

  static recordBucketKeyFromDimensionKey(dimensionKey: GeoSegmentMetrics.DimensionKeyType): string {
    const result = Query.recordBucketKeyFromParts(
      dimensionKey.country,
      dimensionKey.daypart,
      dimensionKey.device,
      dimensionKey.geohash,
      dimensionKey.page
    );
    return result;
  }

  private static recordBucketKeyFromParts(country: string, daypart: number, device: string | null, geohash: string, page: string | null): string {
    const result = `${country}\u001f${daypart.toString()}\u001f${device ?? ''}\u001f${geohash}\u001f${page ?? ''}`;
    return result;
  }
}

// ── Shared projection error guard (F-U-8) ────────────────────────────────────

class QueryErrorGuard {
  /**
   * Runs a projection query handler, catching a thrown exception and posting
   * a `query:error` message instead of leaving the UI's loading state stuck
   * with no explanation — the same pattern `IngestAndPost.run`'s try/catch
   * established for ingest failures (F-D-1), generalized to every projection
   * query (drilldown, evidence, insight, ask, timeline, experiment) through
   * one shared call site rather than a per-handler copy.
   */
  static async run(
    ctx: WorkerContextType,
    queryId: string,
    projection: Protocol.QueryErrorMsgType['projection'],
    fn: () => Promise<void> | void
  ): Promise<void> {
    try {
      await fn();
    } catch (err) {
      const error = err instanceof Error ? err : new Error(String(err));
      logger.error(Log.entry({
        'component': 'worker',
        'context': { 'error': error.message, 'projection': projection, 'queryId': queryId },
        'message': `${projection} query failed for queryId=${queryId}: ${error.message}`,
        'operation': 'query-error'
      }));
      ctx.postMessage({
        'message': error.message,
        'projection': projection,
        'queryId': queryId,
        'type': 'query:error'
      } satisfies Protocol.QueryErrorMsgType);
    }
  }
}

/** The pocket a record IRI was sampled into (`GeoSegmentMetrics.Type.sampleIris`), with its resolved map coordinate — undefined when the record isn't in any bucket's bounded sample or its geo is unresolvable. */
function pocketForRecordIri(recordIri: string): { 'lat': number; 'lng': number; 'pocketId': string } | undefined {
  return activeSampleRuntimeState.recordIriIndex.get(recordIri);
}

function pocketForSemanticHitId(id: string): { 'lat': number; 'lng': number; 'pocketId': string } | undefined {
  if (id.startsWith('pocket:')) {
    const pocketId = id.slice('pocket:'.length);
    const pocket = activePocketRuntimeState.projections.get(pocketId);
    if (pocket !== undefined) {
      return { 'lat': pocket.lat, 'lng': pocket.lng, 'pocketId': pocket.pocketId };
    }
  }
  return pocketForRecordIri(id);
}

class SemanticQuery {
  static async handle(msg: Protocol.SemanticQueryMsgType, ctx: WorkerContextType): Promise<void> {
    const guard = captureProjectionReplayGuard();
    const services = ActiveServices.get();
    if (services === null) {
      ctx.postMessage({
        'hits': [],
        'queryId': msg.queryId,
        'type': 'semantic:result'
      } satisfies Protocol.SemanticResultMsgType);
      return;
    }

    const topK = msg.topK ?? 10;
    const collection = services.config.vectorCollection;
    const detached = await captureDetachedSemanticSnapshot();
    if (detached === null) {
      if (!isProjectionReplayGuardCurrent(guard)) {
        return;
      }
      ctx.postMessage({
        'hits': [],
        'queryId': msg.queryId,
        'type': 'semantic:result'
      } satisfies Protocol.SemanticResultMsgType);
      return;
    }
    const keywordIndexForQuery = detached.keywordIndex;
    const vecStoreForQuery = detached.vecStore;
    let hits: Awaited<ReturnType<typeof HybridSearch.query>> = [];
    try {
      hits = await HybridSearch.query({
        'collection': collection,
        'embedder': services.embedder,
        'keywordIndex': keywordIndexForQuery,
        'queryText': msg.queryText,
        'topK': topK,
        'vecStore': vecStoreForQuery
      });
    } catch { /* default [] */ }

    const semanticHits: Protocol.SemanticHitType[] = hits.map((h) => {
      const pocket = pocketForSemanticHitId(h.id);
      return {
        'embeddingText': h.text,
        'id': h.id,
        'lat': pocket?.lat,
        'lng': pocket?.lng,
        'pocketId': pocket?.pocketId,
        'score': h.score
      };
    });

    if (!isProjectionReplayGuardCurrent(guard)) {
      return;
    }

    ctx.postMessage({
      'hits': semanticHits,
      'queryId': msg.queryId,
      'type': 'semantic:result'
    } satisfies Protocol.SemanticResultMsgType);
  }
}

class InsightQuery {
  static async handle(msg: Protocol.InsightQueryMsgType, ctx: WorkerContextType): Promise<void> {
    const guard = captureGraphReplayGuard();
    const result = await runInsightPreset(msg.preset, msg.params);
    if (!result.ready) {
      // The reify/embed phases haven't completed yet — pockets and the map
      // are usually already visible at this point (they populate at
      // load:complete, well before the graph index Insights queries), so a
      // caller can easily hit this window. Reported as not-ready rather than
      // a silent empty success so the UI can say so instead of showing a
      // blank table indistinguishable from "no matching rows".
      ctx.postMessage({
        'columns': [],
        'preset': msg.preset,
        'queryId': msg.queryId,
        'ready': false,
        'rows': [],
        'type': 'insight:result'
      } satisfies Protocol.InsightResultMsgType);
      return;
    }

    if (!isGraphReplayGuardCurrent(guard)) {
      return;
    }

    ctx.postMessage({
      'columns': result.columns,
      'preset': msg.preset,
      'queryId': msg.queryId,
      'ready': result.ready,
      'rows': result.rows,
      'type': 'insight:result'
    } satisfies Protocol.InsightResultMsgType);
  }
}

class QueryGraphQuery {
  static async handle(msg: Protocol.QueryGraphQueryMsgType, ctx: WorkerContextType): Promise<void> {
    const guard = captureGraphReplayGuard();
    const graphStore = await captureQueryableGraphStore();
    if (graphStore === null) {
      ctx.postMessage({
        'columns': [],
        'queryId': msg.queryId,
        'rows': [],
        'type': 'query-graph:result'
      } satisfies Protocol.QueryGraphResultMsgType);
      return;
    }

    let columns: string[] = [];
    let rows: Protocol.InsightRowType[] = [];
    try {
      const runArgs: Parameters<typeof QueryGraphHandler.run>[0] = {
        'entityType': msg.entityType,
        'filters': msg.filters,
        'graphStore': graphStore
      };
      if (msg.groupBy !== undefined) {
        runArgs.groupBy = msg.groupBy;
      }
      if (msg.limit !== undefined) {
        runArgs.limit = msg.limit;
      }
      const result = await QueryGraphHandler.run(runArgs);
      columns = result.columns;
      rows = result.rows;
    } catch {
      // Error response: return empty columns/rows
    }

    if (!isGraphReplayGuardCurrent(guard)) {
      return;
    }

    ctx.postMessage({
      'columns': columns,
      'queryId': msg.queryId,
      'rows': rows,
      'type': 'query-graph:result'
    } satisfies Protocol.QueryGraphResultMsgType);
  }
}

class ComposeSparqlQuery {
  static async handle(msg: Protocol.ComposeSparqlQueryMsgType, ctx: WorkerContextType): Promise<void> {
    const guard = captureGraphReplayGuard();
    const graphStore = await captureQueryableGraphStore();
    const result = await ComposeSparqlHandler.run({
      'graphStore': graphStore,
      'query': msg.query
    });

    if (!isGraphReplayGuardCurrent(guard)) {
      return;
    }

    ctx.postMessage({
      'columns': result.columns,
      'error': result.error,
      'queryId': msg.queryId,
      'rows': result.rows,
      'type': 'compose-sparql:result'
    } satisfies Protocol.ComposeSparqlResultMsgType);
  }
}

class InsightList {
  static handle(msg: Protocol.InsightListMsgType, ctx: WorkerContextType): void {
    const presets = Insights.list();
    const summaries: Protocol.PresetSummaryType[] = presets.map((p) => {
      return {
        'description': p.description,
        'id': p.id,
        'label': p.label,
        'params': p.params.map((param) => {
          const paramEntry: { 'default'?: number | string; 'label': string; 'name': string } = {
            'label': param.label,
            'name': param.name
          };
          if (param.default !== undefined) {
            paramEntry.default = param.default;
          }
          return paramEntry;
        })
      };
    });
    ctx.postMessage({
      'presets': summaries,
      'queryId': msg.queryId,
      'type': 'insight:catalog'
    } satisfies Protocol.InsightCatalogMsgType);
  }
}

class SetCap {
  static async handle(msg: Protocol.SetCapMsgType, ctx: WorkerContextType): Promise<void> {
    const generation = ingestGeneration;
    const newClamp = Math.max(1, msg.cap);
    for (;;) {
      const prepared = (() => {
        // Update the FIFO registry cap for Wave 2 graphio stage use.
        // On the load-only path the graph is not populated, so no SPARQL re-derive
        // is performed here. The sample ring is trimmed to the new cap instead.
        if (!isCurrentGeneration(generation)) {
          return null;
        }
        const nextSampleRecords = [...activeSampleRuntimeState.records];
        const overflow = nextSampleRecords.length - newClamp;
        if (overflow > 0) {
          nextSampleRecords.splice(0, overflow);
        }
        const nextSampleRecordIds = new Set(buildSampleRecordIdSet(nextSampleRecords));
        const pocketIds = new Set(Object.keys(activePocketRuntimeState.metrics));
        return {
          'metricsSnapshot': cloneAllMetricBuckets(activePocketRuntimeState.metrics),
          'metricsVersion': activePocketRuntimeState.metricsVersion,
          'nextSampleRecordIds': nextSampleRecordIds,
          'nextSampleRecords': nextSampleRecords,
          'pocketIds': pocketIds,
          'sampleRecordPocketRecordsIndexSnapshot': activeSampleRuntimeState.recordPocketRecordsIndex,
          'sampleVersion': activeSampleRuntimeState.version
        };
      })();

      if (prepared === null) {
        return;
      }

      const derivedState = await ParallelFinalizeDeriver.derive({
        'candidateSampleRecords': [],
        'existingSampleRecordIds': prepared.nextSampleRecordIds,
        'existingSampleRecordIriIndex': new Map<string, { 'lat': number; 'lng': number; 'pocketId': string }>(),
        'existingSampleRecordPocketIriIndex': new Map<string, ReadonlySet<string>>(),
        'existingSampleRecordPocketRecordsIndex': prepared.sampleRecordPocketRecordsIndexSnapshot,
        'existingSampleRecords': prepared.nextSampleRecords,
        'metrics': prepared.metricsSnapshot,
        'pocketIds': prepared.pocketIds,
        'recordClamp': prepared.nextSampleRecords.length
      });
      const derivedStateResponse = derivedState.response;

      const committed = await sampleStateLock.run(async () => {
        if (!isCurrentGeneration(generation)) {
          return null;
        }
        if (
          activePocketRuntimeState.metricsVersion !== prepared.metricsVersion
          || activeSampleRuntimeState.version !== prepared.sampleVersion
        ) {
          return 'retry' as const;
        }
        registry.setCap(newClamp);
        commitSampleRuntimeState(
          prepared.nextSampleRecords,
          derivedStateResponse.sampleRecordIndexCommitPlan.nextSampleRecordIriIndex,
          derivedStateResponse.sampleRecordIndexCommitPlan.nextSampleRecordPocketIriIndex,
          derivedStateResponse.sampleRecordIndexCommitPlan.nextSampleRecordPocketRecordsIndex
        );
        return 'committed' as const;
      });

      if (committed === 'retry') {
        continue;
      }
      if (committed === null) {
        return;
      }
      break;
    }

    if (!isCurrentGeneration(generation)) {
      return;
    }

    const services = ActiveServices.get();
    if (services !== null) {
      await refreshKeywordIndex(services);
    }
    if (!isCurrentGeneration(generation)) {
      return;
    }

    postAggregateDelta(ctx);
    await refreshPocketSemanticDocuments(services, undefined, 'cap-refresh');
    postDataGaps(ctx, ConfigEntity.CONFIG_DEFAULTS.sourceEval.minBaselineSamples);
    postAnomalies(ctx);
    postAutoExperiments(ctx);
    RepostStaleProjections.run(ctx);
  }
}

/**
 * Validate tier-threshold ordering once (same predicate scoreBandTier enforces)
 * so the recalc loop never calls into a throwing classifier — keeps the hot
 * loop free of a per-iteration try-catch.
 */
function thresholdsValid(t: ConfigEntity.Type['tierThresholds']): boolean {
  return t.poisonFloor >= 0
    && t.scaleFloor <= 1
    && t.poisonFloor <= t.watchFloor
    && t.watchFloor <= t.scaleFloor;
}

/**
 * Re-derive every stored bucket's metrics from the fold accumulator using the
 * supplied config — NO re-ingest. The raw `counters`, `clickSeries`, and
 * `cplSeries` retained per bucket are sufficient to reconstruct the full
 * composite (`trafficQuality`), tiering, and confidence via the same
 * `EvaluateBucket.evaluate` used at fold time.
 *
 * Applied immediately from stored data:
 *   - `scoringWeights` — projected onto the composite weights → changes `trafficQuality`.
 *   - `tierThresholds` — re-bands the recomputed score into tiers.
 *   - `sourceEval.driftSigma` — sigma cutoff for the Kalman spike gate.
 *
 * Ingest-only (NOT applied here; take effect on the NEXT upload):
 *   - `performance` (batchSizeMax/Min, recordClampMax/Min) — batch/ring sizing.
 *   - `identity` / `llm` — co-reference and LLM-gate during decode.
 *   - the remaining `sourceEval` knobs — upstream source-cadence windows.
 */
class Recalc {
  static async fromConfig(config: ConfigEntity.Type, ctx: WorkerContextType, generation = ingestGeneration): Promise<void> {
    // Invalid threshold ordering would make EvaluateBucket throw; abort cleanly.
    if (!thresholdsValid(config.tierThresholds)) {
      return;
    }
    const updated = await (async () => {
      for (;;) {
        const prepared = (() => {
          if (!isCurrentGeneration(generation)) {
            return null;
          }
          const metricsRef = activePocketRuntimeState.metrics;
          const metricsVersion = activePocketRuntimeState.metricsVersion;
          const configVersion = activeConfigVersion;
          const pocketIds = new Set(Object.keys(metricsRef));
          const pocketVersionSnapshot = captureScopedVersions(
            pocketIds,
            activePocketRuntimeState.versions
          );
          if (
            activePocketRuntimeState.metrics !== metricsRef
            || activePocketRuntimeState.metricsVersion !== metricsVersion
            || activeConfigVersion !== configVersion
          ) {
            return 'retry' as const;
          }
          return {
            'configVersion': configVersion,
            'metricsSnapshot': cloneAllMetricBuckets(metricsRef),
            'metricsVersion': metricsVersion,
            'pocketVersionSnapshot': pocketVersionSnapshot
          };
        })();
        if (prepared === null) {
          return null;
        }
        if (prepared === 'retry') {
          continue;
        }

        const updatedBuckets: [string, GeoSegmentMetrics.Type][] = [];
        for (const [pocketId, bucket] of Object.entries(prepared.metricsSnapshot)) {
          bucket.metrics = BucketScore.derive(bucket, {
            'signals': config.signals,
            'sourceEval': config.sourceEval,
            'tierThresholds': config.tierThresholds
          });
          updatedBuckets.push([pocketId, bucket]);
        }
        const recalculatedPocketIds = new Set(updatedBuckets.map(([pocketId]) => { return pocketId; }));
        const pocketProjectionUpdates = buildPocketProjectionUpdates(
          prepared.metricsSnapshot,
          recalculatedPocketIds
        );

        const committed = (() => {
          if (!isCurrentGeneration(generation)) {
            return null;
          }
          if (
            activeConfigVersion !== prepared.configVersion
            || activePocketRuntimeState.metricsVersion !== prepared.metricsVersion
            || !areScopedVersionsCurrent(prepared.pocketVersionSnapshot, activePocketRuntimeState.versions)
          ) {
            return 'retry' as const;
          }
          activeConfig = config;
          bumpActiveConfigVersion();
          commitPocketRuntimeState(
            prepared.metricsSnapshot,
            recalculatedPocketIds,
            pocketProjectionUpdates
          );
          return [...pocketProjectionUpdates.values()].filter((pocket) => {
            return pocket !== null;
          });
        })();
        if (committed === 'retry') {
          logger.debug(Log.entry({
            'component': 'worker',
            'message': 'recalc retry due to concurrent metrics/config mutation',
            'operation': 'recalc-retry'
          }));
          continue;
        }
        return committed;
      }
    })();

    if (updated === null || !isCurrentGeneration(generation)) {
      return;
    }

    if (updated.length > 0) {
      const updatedPocketIds = updated.map((pocket) => { return pocket.pocketId; });
      postAggregateDelta(ctx, updatedPocketIds);
      await refreshPocketSemanticDocuments(ActiveServices.get(), updatedPocketIds, 'recalc');
    }
    RepostStaleProjections.run(ctx);
    postDataGaps(ctx, config.sourceEval.minBaselineSamples);
    postAnomalies(ctx);
    postAutoExperiments(ctx);
  }
}

class Retune {
  static async handle(msg: Protocol.RetuneMsgType, ctx: WorkerContextType): Promise<void> {
    const generation = ingestGeneration;
    // Build a minimal config from the retune message, filling non-recalc
    // groups from defaults (they are not used by Recalc.fromConfig).
    const config: ConfigEntity.Type = {
      ...ConfigEntity.CONFIG_DEFAULTS,
      'signals': msg.signals,
      'tierThresholds': msg.thresholds
    };
    await Recalc.fromConfig(config, ctx, generation);
  }
}

class SetConfig {
  static async handle(msg: Protocol.SetConfigMsgType, ctx: WorkerContextType): Promise<void> {
    const generation = ingestGeneration;
    await Recalc.fromConfig(msg.config, ctx, generation);
  }
}

class SetLlmConfig {
  static handle(msg: Protocol.SetLlmConfigMsgType): void {
    activeLlmConfig = msg.config;
  }
}

class TripsQuery {
  static async handle(msg: Protocol.TripsQueryMsgType, ctx: WorkerContextType): Promise<void> {
    const guard = captureGraphReplayGuard();
    const graphStore = await captureDetachedGraphStore();
    if (graphStore === null) {
      ctx.postMessage({
        'degenerateCount': 0,
        'queryId': msg.queryId,
        'trips': [],
        'type': 'trips:result'
      } satisfies Protocol.TripsResultMsgType);
      return;
    }

    const services = ActiveServices.get();
    if (services === null) {
      ctx.postMessage({
        'degenerateCount': 0,
        'queryId': msg.queryId,
        'trips': [],
        'type': 'trips:result'
      } satisfies Protocol.TripsResultMsgType);
      return;
    }

    const scopedFreshness = Query.captureScopedFreshnessForScope(msg.scope);
    const snapshot = await captureQueryStateSnapshotForPocketIds(scopedFreshness?.scopedPocketIds ?? null);
    const recordFilter = Query.graphRecordFilter(msg, services, snapshot);

    const sparql = `
SELECT ?click ?clickId ?clickLat ?clickLng ?clickTime ?lead ?leadLat ?leadLng ?leadTime
WHERE {
  GRAPH <urn:leadography:graph:data> {
    ?click <urn:leadography:predicate:recordType> "click_fact" .
    ?click <urn:leadography:predicate:clickId> ?clickId .
    ?click <urn:leadography:predicate:latitude> ?clickLat .
    ?click <urn:leadography:predicate:longitude> ?clickLng .
    ?click <${LeadographyIris.occurredAtEpochMsPred}> ?clickTime .

    ?lead <urn:leadography:predicate:recordType> "lead_fact" .
    ?lead <urn:leadography:predicate:clickId> ?clickId .
    ?lead <urn:leadography:predicate:latitude> ?leadLat .
    ?lead <urn:leadography:predicate:longitude> ?leadLng .
    ?lead <${LeadographyIris.occurredAtEpochMsPred}> ?leadTime .
  }
}
LIMIT 500
`.trim();

    let result: Awaited<ReturnType<typeof graphStore.sparqlSelect>> | null = null;
    try {
      result = await graphStore.sparqlSelect(sparql);
    } catch { /* default null */ }

    const trips: Protocol.TripPathType[] = [];
    let degenerateCount = 0;
    const COORD_EPSILON = 0.001;

    if (result !== null && result.success && result.data !== null) {
      for (const binding of result.data) {
        const bm = binding.bindings;
        const clickIriV = bm['click'];
        const leadIriV = bm['lead'];
        const clickLatV = bm['clickLat'];
        const clickLngV = bm['clickLng'];
        const clickTimeV = bm['clickTime'];
        const leadLatV = bm['leadLat'];
        const leadLngV = bm['leadLng'];
        const leadTimeV = bm['leadTime'];
        if (clickIriV === undefined || leadIriV === undefined ||
            clickLatV === undefined || clickLngV === undefined || clickTimeV === undefined ||
            leadLatV === undefined || leadLngV === undefined || leadTimeV === undefined) {
          continue;
        }
        if (recordFilter.allowedRecordIris !== null
            && (!recordFilter.allowedRecordIris.has(clickIriV.value) || !recordFilter.allowedRecordIris.has(leadIriV.value))) {
          continue;
        }
        const fromLat = Number(clickLatV.value);
        const fromLng = Number(clickLngV.value);
        const toLat = Number(leadLatV.value);
        const toLng = Number(leadLngV.value);
        const startMs = Number(clickTimeV.value);
        const endMs = Number(leadTimeV.value);
        if (!Number.isFinite(fromLat) || !Number.isFinite(fromLng) ||
            !Number.isFinite(toLat) || !Number.isFinite(toLng) ||
            !Number.isFinite(startMs) || !Number.isFinite(endMs)) {
          continue;
        }
        if (Math.abs(fromLat - toLat) < COORD_EPSILON && Math.abs(fromLng - toLng) < COORD_EPSILON) {
          degenerateCount++;
          continue;
        }
        trips.push({ 'endMs': endMs, 'fromLat': fromLat, 'fromLng': fromLng, 'startMs': startMs, 'toLat': toLat, 'toLng': toLng });
      }
    }

    logger.info(Log.entry({
      'component': 'worker',
      'context': { 'degenerateCount': degenerateCount, 'queryId': msg.queryId, 'tripCount': trips.length },
      'message': `trips:query complete trips=${trips.length} degenerate=${degenerateCount}`,
      'operation': 'trips-query'
    }));

    if (!isGraphReplayGuardCurrent(guard)) {
      return;
    }

    ctx.postMessage({
      'degenerateCount': degenerateCount,
      'queryId': msg.queryId,
      'trips': trips,
      'type': 'trips:result'
    } satisfies Protocol.TripsResultMsgType);
  }
}

class TimelineQueryHandler {
  static async run(
    msg: Protocol.TimelineQueryMsgType,
    snapshot: QueryStateSnapshotType
  ): Promise<Protocol.TimelineResultMsgType> {
    const graphStore = await captureDetachedGraphStore();
    if (graphStore === null) {
      return {
        'buckets': [],
        'queryId': msg.queryId,
        'range': { 'maxMs': 0, 'minMs': 0 },
        'type': 'timeline:result'
      } satisfies Protocol.TimelineResultMsgType;
    }
    const services = ActiveServices.get();
    if (services === null) {
      return {
        'buckets': [],
        'queryId': msg.queryId,
        'range': { 'maxMs': 0, 'minMs': 0 },
        'type': 'timeline:result'
      } satisfies Protocol.TimelineResultMsgType;
    }
    return await TimelineQuery.handle(graphStore, logger, msg.queryId, Query.graphRecordFilter(msg, services, snapshot));
  }

  static async handle(msg: Protocol.TimelineQueryMsgType, ctx: WorkerContextType): Promise<void> {
    let lastResult: Protocol.TimelineResultMsgType | null = null;
    for (let attempt = 0; attempt < DIRECT_QUERY_SNAPSHOT_RETRY_LIMIT; attempt += 1) {
      const scopedFreshness = Query.captureScopedFreshnessForScope(msg.scope);
      const snapshot = await captureQueryStateSnapshotForPocketIds(scopedFreshness?.scopedPocketIds ?? null);
      const result = await TimelineQueryHandler.run(msg, snapshot);
      lastResult = result;
      if (
        scopedFreshness !== null
          ? !Query.isScopedFreshnessCurrent(scopedFreshness)
          : !isQueryStateSnapshotCurrent(snapshot)
      ) {
        continue;
      }
      ctx.postMessage(result satisfies Protocol.TimelineResultMsgType);
      return;
    }
    if (lastResult !== null) {
      ctx.postMessage(lastResult satisfies Protocol.TimelineResultMsgType);
    }
  }

  static async replayIfCurrent(
    msg: Protocol.TimelineQueryMsgType,
    ctx: WorkerContextType,
    guard: ProjectionReplayGuardType
  ): Promise<void> {
    const scopedFreshness = Query.captureScopedFreshnessForScope(msg.scope);
    const snapshot = await captureQueryStateSnapshotForPocketIds(scopedFreshness?.scopedPocketIds ?? null);
    const result = await TimelineQueryHandler.run(msg, snapshot);
    if (
      !isProjectionReplayGuardCurrent(guard)
      || (
        scopedFreshness !== null
          ? !Query.isScopedFreshnessCurrent(scopedFreshness)
          : !isQueryStateSnapshotCurrent(snapshot)
      )
    ) {
      return;
    }
    ctx.postMessage(result satisfies Protocol.TimelineResultMsgType);
  }
}

class WindowedPocketsQueryHandler {
  static async handle(msg: Protocol.WindowedPocketsQueryMsgType, ctx: WorkerContextType): Promise<void> {
    const guard = captureGraphReplayGuard();
    const graphStore = await captureDetachedGraphStore();
    if (graphStore === null || msg.pocketIds.length === 0) {
      ctx.postMessage({
        'context': msg.context,
        'densities': [],
        'queryId': msg.queryId,
        'type': 'pockets:windowed:result'
      } satisfies Protocol.WindowedPocketsResultMsgType);
      return;
    }
    const result = await WindowedPocketsQuery.handle(
      graphStore,
      logger,
      msg.queryId,
      msg.property,
      msg.start,
      msg.end,
      msg.context,
      async () => {
        const decoded = await recordsForPocketIds(graphStore, msg.pocketIds);
        const rows: Array<{ 'lat': number; 'lng': number; 'tsMs': number }> = [];
        for (const { record } of decoded) {
          const lat = typeof record['latitude'] === 'number' ? record['latitude'] : null;
          const lng = typeof record['longitude'] === 'number' ? record['longitude'] : null;
          const tsMs = typeof record['occurredAtEpochMs'] === 'number' && Number.isFinite(record['occurredAtEpochMs'])
            ? Math.trunc(record['occurredAtEpochMs'])
            : null;
          if (lat === null || lng === null || tsMs === null) {
            continue;
          }
          rows.push({ 'lat': lat, 'lng': lng, 'tsMs': tsMs });
        }
        return rows;
      }
    );
    if (!isGraphReplayGuardCurrent(guard)) {
      return;
    }
    ctx.postMessage(result satisfies Protocol.WindowedPocketsResultMsgType);
  }
}

class GeohashLodQueryHandler {
  static handle(msg: Protocol.GeohashLodQueryMsgType, ctx: WorkerContextType): void {
    const guard = captureProjectionReplayGuard();
    if (msg.pocketIds.length === 0) {
      ctx.postMessage({
        'context': msg.context,
        'cells': [],
        'queryId': msg.queryId,
        'type': 'pockets:geohash-lod:result'
      } satisfies Protocol.GeohashLodResultMsgType);
      return;
    }
    const pocketIds = new Set(msg.pocketIds);
    const queryIndex = MapQueryIndex.build({
      'pocketIds': pocketIds,
      'projections': activePocketRuntimeState.projections,
      'sampleRecordsByPocket': activeSampleRuntimeState.recordPocketRecordsIndex
    });
    const result = queryIndex.geohashLod({
      'context': msg.context,
      'pocketIds': [...pocketIds],
      'precision': msg.precision,
      'queryId': msg.queryId,
      'viewport': msg.viewport
    });
    if (!isProjectionReplayGuardCurrent(guard)) {
      ctx.postMessage({
        'message': 'geohash LOD query context is stale',
        'projection': 'timeline',
        'queryId': msg.queryId,
        'type': 'query:error'
      } satisfies Protocol.QueryErrorMsgType);
      return;
    }
    ctx.postMessage(result satisfies Protocol.GeohashLodResultMsgType);
  }
}

/**
 * Re-runs and re-posts the timeline and drilldown projections when they have
 * previously been requested. `Recalc.fromConfig` and `SetCap.handle` already
 * push fresh `aggregate:delta`/`data-gaps`/`anomalies` on every tuning
 * change; Timeline and Drilldown are pull-based, so this keeps requested
 * projections current after tuning changes. Called at the end of both — a no-op
 * for whichever projection was never requested this session.
 */
class RepostStaleProjections {
  static run(ctx: WorkerContextType): void {
    const guard = captureProjectionReplayGuard();
    if (lastTimelineQuery !== null) {
      const query = lastTimelineQuery;
      void QueryErrorGuard.run(ctx, query.queryId, 'timeline', () => {
        const result = TimelineQueryHandler.replayIfCurrent(query, ctx, guard);
        return result;
      });
    }
    if (lastDrilldownQuery !== null) {
      const query = lastDrilldownQuery;
      void QueryErrorGuard.run(ctx, query.queryId, 'drilldown', () => {
        const result = Query.replayIfCurrent(query, ctx, guard);
        return result;
      });
    }
  }
}

class Remap {
  static handle(_msg: Protocol.RemapMsgType, _ctx: WorkerContextType): void {
    // Full re-ingest requires retaining the original File reference.
    // When a remap arrives, the worker acknowledges but cannot re-run the
    // pipeline without the original binary source. The UI should re-upload
    // with the corrected mapping applied at the schema-mapping panel.
    // No-op: the UI-level remap flow handles this via re-upload.
  }
}

class MyrmIntentQuery {
  static async handle(msg: Protocol.MyrmIntentQueryMsgType, ctx: WorkerContextType): Promise<void> {
    const context = {
      'pendingSchemaMapping': msg.pendingSchemaMapping === true,
      'pendingSourceConfirm': msg.pendingSourceConfirm === true
    };
    const rankOptions = {
      'context': context,
      ...(msg.topK !== undefined ? { 'topK': msg.topK } : {})
    };
    const services = ActiveServices.get();
    let classification = MyrmSkillIndex.emptyClassification(context);

    if (services !== null) {
      try {
        if (myrmSkillVectors?.indexHash !== MyrmSkillIndex.indexHash) {
          const vectors = await services.embedder.embedBatch(MyrmSkillIndex.documents.map((doc) => { const result = doc.text;
            return result; }));
          myrmSkillVectors = {
            'indexHash': MyrmSkillIndex.indexHash,
            'vectors': MyrmSkillIndex.documents.map((doc, index) => {
              return {
                'capabilityName': doc.capabilityName,
                'vector': vectors[index] ?? []
              };
            })
          };
        }
        const cachedVectors = myrmSkillVectors;
        if (cachedVectors === null) { throw new Error('MYRM skill vectors unavailable'); }
        const queryVector = await services.embedder.embed(msg.queryText);
        classification = MyrmSkillIndex.classifyVector(
          queryVector,
          cachedVectors.vectors,
          rankOptions
        );
      } catch {
        classification = MyrmSkillIndex.emptyClassification(context);
      }
    }

    ctx.postMessage({
      'capabilityNames': [...classification.capabilityNames],
      'hits': classification.hits.map((hit) => {
        return {
          'capabilityName': hit.capabilityName,
          'cosineScore': hit.cosineScore,
          'score': hit.score
        };
      }),
      'indexHash': MyrmSkillIndex.indexHash,
      'method': classification.method,
      'queryId': msg.queryId,
      'type': 'myrm:intent:result'
    } satisfies Protocol.MyrmIntentResultMsgType);
  }
}

async function runInsightPreset(
  preset: string,
  params?: Record<string, number | string>,
  graphStore?: TieredGraphStore | null
): Promise<{ 'columns': string[]; 'ready': boolean; 'rows': Protocol.InsightRowType[]; }> {
  const store = graphStore ?? await captureQueryableGraphStore();
  if (store === null) {
    return { 'columns': [], 'ready': false, 'rows': [] };
  }
  try {
    const runArgs: Parameters<typeof Insights.run>[0] = { 'graphStore': store, 'preset': preset };
    if (params !== undefined) {
      runArgs.params = params;
    }
    const result = await Insights.run(runArgs);
    return { 'columns': [...result.columns], 'ready': true, 'rows': [...result.rows] };
  } catch {
    return { 'columns': [], 'ready': true, 'rows': [] };
  }
}

function runExperimentRows(
  analysis: Protocol.ExperimentAnalysisType,
  params: Protocol.ExperimentQueryParamsType | undefined
): Protocol.ExperimentRowType[] {
  if (analysis === 'holdout') {
    refreshProfitDiscovery();
    const pockets: HoldoutSuggester.PocketSummaryType[] = [];
    for (const [pocketId, bucket] of Object.entries(activePocketRuntimeState.metrics)) {
      const projection = activePocketRuntimeState.projections.get(pocketId);
      pockets.push({
        'confidence': bucket.metrics.confidence,
        'expectedDollarImpact': projection === undefined ? 0 : ProfitActions.of(projection).expectedImpact,
        'pocketId': pocketId,
        'sampleSize': bucket.counters.totalCount,
        'tier': bucket.metrics.tier ?? null,
        'trafficQuality': bucket.metrics.trafficQuality
      });
    }
    return HoldoutSuggester.suggest(pockets);
  }
  if (analysis === 'creative') {
    const dimField = (
      typeof params?.dimensionField === 'string' && params.dimensionField.length > 0
        ? params.dimensionField
        : 'platform'
    ) as CreativeAngleCorrelator.DimensionFieldType;
    const sig = (
      typeof params?.signal === 'string' && params.signal.length > 0
        ? params.signal
        : 'approvedLeadRate'
    ) as CreativeAngleCorrelator.CorrelationSignalType;
    const records: TrafficJoinRecord.Type[] = activeSampleRuntimeState.records.flatMap((raw) => {
      const projected = TrafficJoinProjector.fromSampleRecord(raw);
      return projected !== null ? [projected] : [];
    });
    return CreativeAngleCorrelator.correlate({
      'dimensionField': dimField,
      'records': records,
      'signal': sig
    });
  }

  // landing — split sample records into before/after time-halves by index
  const mid = Math.floor(activeSampleRuntimeState.records.length / 2);

  const buildSnapshots = (recs: Record<string, unknown>[]): LandingPageDiff.PageSnapshotType[] => {
    const groups = new Map<string | null, { 'approved': number; 'total': number }>();
    for (const r of recs) {
      const url = typeof r['landingPageUrl'] === 'string' ? r['landingPageUrl'] : null;
      const acc = groups.get(url) ?? { 'approved': 0, 'total': 0 };
      acc.total += 1;
      if (r['leadQualityStatus'] === 'approved') { acc.approved += 1; }
      groups.set(url, acc);
    }
    const result: LandingPageDiff.PageSnapshotType[] = [];
    for (const [url, acc] of groups) {
      result.push({
        'approvedLeadRate': acc.total === 0 ? null : acc.approved / acc.total,
        'landingPageUrl': url,
        'sampleSize': acc.total
      });
    }
    return result;
  };

  return LandingPageDiff.diff({
    'after': buildSnapshots(activeSampleRuntimeState.records.slice(mid)),
    'before': buildSnapshots(activeSampleRuntimeState.records.slice(0, mid))
  });
}

class ExperimentQuery {
  static handle(msg: Protocol.ExperimentQueryMsgType, ctx: WorkerContextType): void {
    const { analysis, params, queryId } = msg;
    const rows = runExperimentRows(analysis, params);

    ctx.postMessage({
      'analysis': analysis,
      'queryId': queryId,
      'rows': rows,
      'type': 'experiment:result'
    } satisfies Protocol.ExperimentResultMsgType);
  }
}

async function postAutoInsights(ctx: WorkerContextType): Promise<void> {
  try {
    const graphVersion = activeGraphRuntimeState.version;
    const cached = autoInsightReplayCache;
    if (cached !== null && cached.graphVersion === graphVersion) {
      return;
    }
    const guard = captureGraphReplayGuard();
    const graphStore = await captureQueryableGraphStore();
    if (graphStore === null) {
      return;
    }
    const presets = Insights.list();
    const results = await Promise.all(presets.map(async (preset) => {
      const result = await runInsightPreset(preset.id, undefined, graphStore);
      return { 'preset': preset, 'result': result };
    }));
    if (!isGraphReplayGuardCurrent(guard)) {
      return;
    }
    if (!results.some((item) => { return item.result.ready; })) {
      return;
    }
    autoInsightReplayCache = { 'graphVersion': graphVersion };
    for (const item of results) {
      if (!item.result.ready) {
        continue;
      }
      ctx.postMessage({
        'auto': true,
        'columns': item.result.columns,
        'preset': item.preset.id,
        'queryId': `auto-insight-${item.preset.id}-${graphVersion}`,
        'ready': item.result.ready,
        'rows': item.result.rows,
        'type': 'insight:result'
      } satisfies Protocol.InsightResultMsgType);
    }
  } catch {
    return;
  }
}

function postAutoExperiments(ctx: WorkerContextType): void {
  const metricsVersion = activePocketRuntimeState.metricsVersion;
  const sampleVersion = activeSampleRuntimeState.version;
  const cached = autoExperimentReplayCache;
  if (cached !== null && cached.metricsVersion === metricsVersion && cached.sampleVersion === sampleVersion) {
    return;
  }
  autoExperimentReplayCache = { 'metricsVersion': metricsVersion, 'sampleVersion': sampleVersion };
  const analyses: readonly Protocol.ExperimentAnalysisType[] = ['holdout', 'creative', 'landing'];
  for (const analysis of analyses) {
    const rows = runExperimentRows(analysis, undefined);
    ctx.postMessage({
      'analysis': analysis,
      'auto': true,
      'queryId': `auto-experiment-${analysis}-${metricsVersion}-${sampleVersion}`,
      'rows': rows,
      'type': 'experiment:result'
    } satisfies Protocol.ExperimentResultMsgType);
  }
}

class ExplainBadDataQueryHandler {
  static async handle(msg: Protocol.ExplainBadDataQueryMsgType, ctx: WorkerContextType): Promise<void> {
    const guard = captureGraphReplayGuard();
    const graphStore = await captureDetachedGraphStore();
    if (graphStore === null) {
      ctx.postMessage({
        'queryId': msg.queryId,
        'result': { 'aggregation': { 'byReason': {}, 'byStage': {} }, 'entries': [], 'total': 0 },
        'type': 'explain-bad-data:result'
      } satisfies Protocol.ExplainBadDataResultMsgType);
      return;
    }

    const opts: { 'limit'?: number; 'stage'?: string } = {};
    if (msg.limit !== undefined) {
      opts.limit = msg.limit;
    }
    if (msg.stage !== undefined) {
      opts.stage = msg.stage;
    }

    let result: Protocol.ExplainBadDataResultType = {
      'aggregation': { 'byReason': {}, 'byStage': {} },
      'entries': [],
      'total': 0
    };
    try {
      result = await RejectsQuery.run(graphStore, opts);
    } catch { /* default empty result */ }

    if (!isGraphReplayGuardCurrent(guard)) {
      return;
    }

    ctx.postMessage({
      'queryId': msg.queryId,
      'result': result,
      'type': 'explain-bad-data:result'
    } satisfies Protocol.ExplainBadDataResultMsgType);
  }
}

class LineageQueryHandler {
  static async handle(msg: Protocol.LineageQueryMsgType, ctx: WorkerContextType): Promise<void> {
    const guard = captureGraphReplayGuard();
    const graphStore = await captureDetachedGraphStore();
    if (graphStore === null) {
      ctx.postMessage({
        'entries': [],
        'queryId': msg.queryId,
        'type': 'lineage:result'
      } satisfies Protocol.LineageResultMsgType);
      return;
    }

    let entries: Protocol.LineageEntryType[] = [];
    try {
      entries = await LineageQuery.run(msg.entityIri, graphStore);
    } catch { /* default [] */ }

    if (!isGraphReplayGuardCurrent(guard)) {
      return;
    }

    ctx.postMessage({
      'entries': entries,
      'queryId': msg.queryId,
      'type': 'lineage:result'
    } satisfies Protocol.LineageResultMsgType);
  }
}

// ── Graph subgraph query handler ──────────────────────────────────────────────

class GraphQueryHandler {
  static async handle(msg: Protocol.GraphQueryMsgType, ctx: WorkerContextType): Promise<void> {
    const graphStore = await captureDetachedGraphStore();
    if (graphStore === null) {
      ctx.postMessage({
        'queryId': msg.queryId,
        'subgraph': {
          'depth': 0,
          'edges': [],
          'nodes': [],
          'nodesExplored': 0
        },
        'type': 'graph:result'
      } satisfies Protocol.GraphResultMsgType);
      return;
    }

    let subgraph: Protocol.GraphSubgraphType = {
      'depth': 0,
      'edges': [],
      'nodes': [],
      'nodesExplored': 0
    };
    for (let attempt = 0; attempt < DIRECT_QUERY_SNAPSHOT_RETRY_LIMIT; attempt += 1) {
      try {
        const scopedFreshness = Query.captureScopedFreshnessForScope(msg.scope);
        const snapshot = await captureQueryStateSnapshotForPocketIds(scopedFreshness?.scopedPocketIds ?? null);
        const services = ActiveServices.get();
        if (services === null) {
          break;
        }
        subgraph = await GraphQuery.handle(msg, graphStore, Query.graphRecordFilter(msg, services, snapshot), (progress) => {
          ctx.postMessage({
            'queryId': msg.queryId,
            'subgraph': progress,
            'type': 'graph:progress'
          } satisfies Protocol.GraphProgressMsgType);
        });
        if (
          scopedFreshness !== null
            ? Query.isScopedFreshnessCurrent(scopedFreshness)
            : isQueryStateSnapshotCurrent(snapshot)
        ) {
          break;
        }
      } catch {
        break;
      }
    }

    ctx.postMessage({
      'queryId':  msg.queryId,
      'subgraph': subgraph,
      'type':     'graph:result'
    } satisfies Protocol.GraphResultMsgType);
  }
}

// ── Record-level LOD tier — individual records for the visible viewport ──────

const VIEWPORT_RECORD_DATE_FIELD: Readonly<Record<string, string>> = {
  'approvedAtEpochMs': 'approvedAtEpochMs',
  'occurredAtEpochMs': 'occurredAtEpochMs',
  'rejectedAtEpochMs': 'rejectedAtEpochMs'
};

function viewportRecordDateField(property: string | null | undefined): string | null {
  const field = property === null || property === undefined ? CanonicalDateField.primary : CanonicalDateField.resolve(property);
  return field === null ? null : VIEWPORT_RECORD_DATE_FIELD[field] ?? null;
}

class ViewportRecordsHandler {
  static readonly #inFlight = new Map<string, Promise<ViewportRecordsPayloadType>>();
  static readonly #cache = new Map<string, { 'expiresAtMs': number; 'payload': ViewportRecordsPayloadType }>();

  static #trimCache(now: number): void {
    for (const [key, value] of ViewportRecordsHandler.#cache) {
      if (value.expiresAtMs <= now) {
        ViewportRecordsHandler.#cache.delete(key);
      }
    }
    while (ViewportRecordsHandler.#cache.size > VIEWPORT_RECORD_REQUEST_CACHE_MAX) {
      const oldest = ViewportRecordsHandler.#cache.keys().next();
      if (oldest.done) { break; }
      ViewportRecordsHandler.#cache.delete(oldest.value);
    }
  }

  static #scopeKey(scope: Protocol.DrilldownScopeType): string {
    return JSON.stringify(scope);
  }

  static #requestKey(
    msg: Protocol.ViewportRecordsQueryMsgType,
    scopeKey: string
  ): string {
    return [
      msg.context.datasetGeneration,
      msg.context.dateWindowKey,
      msg.context.filterKey,
      msg.context.mapMode,
      msg.context.viewportKey,
      activeConfigVersion,
      activePocketRuntimeState.metricsVersion,
      activeSampleRuntimeState.version,
      scopeKey
    ].join('|');
  }

  static #computePayload(
    msg: Protocol.ViewportRecordsQueryMsgType,
    scopedPocketIds: ReadonlySet<string>
  ): ViewportRecordsPayloadType {
    return currentMapQueryIndex().viewportRecords({
      'dateField': viewportRecordDateField(msg.dateWindow?.property),
      'dateWindow': msg.dateWindow,
      'pocketIds': [...scopedPocketIds],
      'viewport': msg.viewport
    });
  }

  static async handle(msg: Protocol.ViewportRecordsQueryMsgType, ctx: WorkerContextType): Promise<void> {
    try {
      await ViewportRecordsHandler.#handleCurrent(msg, ctx);
    } catch (err) {
      const error = err instanceof Error ? err : new Error(String(err));
      logger.error(Log.entry({
        'component': 'worker',
        'context': { 'error': error.message, 'queryId': msg.queryId },
        'message': `viewport records query failed for queryId=${msg.queryId}: ${error.message}`,
        'operation': 'viewport-records-error'
      }));
      ctx.postMessage({
        'context': msg.context,
        'points': [],
        'queryId': msg.queryId,
        'returned': 0,
        'total': 0,
        'type': 'records:viewport:result'
      } satisfies Protocol.ViewportRecordsResultMsgType);
    }
  }

  static async #handleCurrent(msg: Protocol.ViewportRecordsQueryMsgType, ctx: WorkerContextType): Promise<void> {
    const scopeKey = ViewportRecordsHandler.#scopeKey(msg.scope);
    let lastPayload: ViewportRecordsPayloadType | null = null;
    for (let attempt = 0; attempt < DIRECT_QUERY_SNAPSHOT_RETRY_LIMIT; attempt += 1) {
      const scopedFreshness = Query.captureScopedFreshnessForScope(msg.scope);
      if (scopedFreshness === null) { break; }
      const requestKey = ViewportRecordsHandler.#requestKey(msg, scopeKey);
      const now = Date.now();
      const cached = ViewportRecordsHandler.#cache.get(requestKey);
      if (cached !== undefined && cached.expiresAtMs > now) {
        lastPayload = cached.payload;
        if (!Query.isScopedFreshnessCurrent(scopedFreshness)) {
          continue;
        }
        ctx.postMessage({
          'context': msg.context,
          'points': cached.payload.points,
          'queryId': msg.queryId,
          'returned': cached.payload.returned,
          'total': cached.payload.total,
          'type': 'records:viewport:result'
        } satisfies Protocol.ViewportRecordsResultMsgType);
        return;
      }

      let inFlight = ViewportRecordsHandler.#inFlight.get(requestKey);
      if (inFlight === undefined) {
        inFlight = Promise.resolve()
          .then(() => { return ViewportRecordsHandler.#computePayload(msg, scopedFreshness.scopedPocketIds); })
          .then((payload) => {
            ViewportRecordsHandler.#cache.set(requestKey, {
              'expiresAtMs': now + VIEWPORT_RECORD_REQUEST_TTL_MS,
              'payload': payload
            });
            ViewportRecordsHandler.#trimCache(Date.now());
            return payload;
          })
          .finally(() => { ViewportRecordsHandler.#inFlight.delete(requestKey); });
        ViewportRecordsHandler.#inFlight.set(requestKey, inFlight);
      }

      let payload: ViewportRecordsPayloadType;
      try {
        payload = await inFlight;
      } catch {
        payload = { 'points': [], 'returned': 0, 'total': 0 };
      }
      lastPayload = payload;
      if (!Query.isScopedFreshnessCurrent(scopedFreshness)) {
        continue;
      }
      ctx.postMessage({
        'context': msg.context,
        'points': payload.points,
        'queryId': msg.queryId,
        'returned': payload.returned,
        'total': payload.total,
        'type': 'records:viewport:result'
      } satisfies Protocol.ViewportRecordsResultMsgType);
      return;
    }

    if (lastPayload !== null) {
      ctx.postMessage({
        'context': msg.context,
        'points': lastPayload.points,
        'queryId': msg.queryId,
        'returned': lastPayload.returned,
        'total': lastPayload.total,
        'type': 'records:viewport:result'
      } satisfies Protocol.ViewportRecordsResultMsgType);
    }
  }
}

// ── Campaign-association arcs ────────────────────────────────────────────────

class ArcAssociationsHandler {
  static readonly #maxPocketsPerCampaign = 64;
  static readonly #maxPairsPerCampaign = 512;
  static readonly #maxAssociations = 4_096;

  static #result(): Pick<Protocol.ArcAssociationsResultMsgType, 'associations' | 'summary'> {
    const versionKey = campaignVersionKey();
    const cached = arcAssociationCache;
    if (cached !== null && cached.generation === ingestGeneration && cached.campaignVersionKey === versionKey) {
      return cached.result;
    }
    const result = ArcAssociationIndex.build({
      'campaignAcc': activeCampaignRuntimeState.state.campaignAcc,
      'maxAssociations': ArcAssociationsHandler.#maxAssociations,
      'maxPairsPerCampaign': ArcAssociationsHandler.#maxPairsPerCampaign,
      'maxPocketsPerCampaign': ArcAssociationsHandler.#maxPocketsPerCampaign
    });
    arcAssociationCache = {
      'campaignVersionKey': versionKey,
      'generation': ingestGeneration,
      'result': result
    };
    return result;
  }

  /**
   * Builds pocket-pair association arcs from `activeCampaignRuntimeState.state.campaignAcc.campaignCellClicks`
   * — the cross-upload accumulator that already maps each pocket (bucket key)
   * to the click count it contributed per campaignId (F-LIVE-1). Two pockets
   * that both received clicks for the same campaign are joined by an arc
   * weighted by the shared click volume (`min` of the two pockets' click
   * counts for that campaign, summed across every shared campaign) — the
   * strongest cross-pocket join already computed by the pipeline, requiring
   * no new graph traversal.
   */
  static handle(msg: Protocol.ArcAssociationsQueryMsgType, ctx: WorkerContextType): void {
    let result: Pick<Protocol.ArcAssociationsResultMsgType, 'associations' | 'summary'> = {
      'associations': [],
      'summary': {
        'candidateCount': 0,
        'maxAssociations': ArcAssociationsHandler.#maxAssociations,
        'maxPairsPerCampaign': ArcAssociationsHandler.#maxPairsPerCampaign,
        'maxPocketsPerCampaign': ArcAssociationsHandler.#maxPocketsPerCampaign,
        'omittedCandidateCount': 0,
        'returned': 0,
        'truncatedCampaignCount': 0
      }
    };
    try {
      result = ArcAssociationsHandler.#result();
    } catch { /* default [] */ }

    ctx.postMessage({
      'associations': result.associations,
      'context': msg.context,
      'queryId': msg.queryId,
      'summary': result.summary,
      'type': 'arcs:associations:result'
    } satisfies Protocol.ArcAssociationsResultMsgType);
  }
}

// ── Boot hydration ────────────────────────────────────────────────────────────

class Hydrate {
  static async boot(ctx: typeof workerContext): Promise<void> {
    try {
      persistenceStore = await PersistenceStoreBoot.open();
    } catch (err) {
      const error = err instanceof Error ? err : new Error(String(err));
      postPersistenceStatus(ctx, 'error', null, error.message);
      return;
    }
    const metadata = await WorkerPersistence.metadata(persistenceStore);
    const result = await WorkerPersistence.hydrate(persistenceStore);
    if (result === null) {
      postPersistenceStatus(ctx, 'ready', null, 'No durable worker snapshot found.');
      return;
    }
    logger.info(Log.entry({
      'component': 'worker',
      'message': 'hydrating persisted state',
      'operation': 'hydrate'
    }));
    // Restore fold accumulator.
    activePocketRuntimeState.metrics = result.metrics;
    activeCampaignRuntimeState.versions = new Map<string, number>();
    activePocketRuntimeState.versions = new Map<string, number>();
    rebuildAllPocketProjections();
    bumpActiveMetricsVersion();
    await restoreSampleRuntimeState(result.sampleRecords, activePocketRuntimeState.metrics);
    activeLoadedDateWindow = result.loadedDateWindow;
    const restoredRecordCount = Object.values(activePocketRuntimeState.metrics).reduce((sum, bucket) => {
      return sum + bucket.counters.totalCount;
    }, 0);
    ctx.postMessage({
      'dateWindow': activeLoadedDateWindow,
      'recordCount': restoredRecordCount,
      'sampleCount': activeSampleRuntimeState.records.length,
      'type': 'load:complete'
    } satisfies Protocol.LoadCompleteMsgType);
    Query.invalidateCaches();
    // Restore graph + vectors when there is content in the snapshot. Graph/vector
    // restore errors are isolated so fold-derived pockets still post below.
    if (result.graphNQuads.length > 0) {
      try {
        activeContainer ??= new ServiceContainer({ 'forBrowser': IS_BROWSER, 'logger': logger });
        await activeContainer.prepareLoad();
        await activeContainer.prepareReify();
        // Load N-Quads into graph store.
        const graphStore = activeContainer.graphStoreInstance();
        if (graphStore !== null) {
          await graphStore.loadNQuads(result.graphNQuads);
          bumpActiveGraphVersion();
        }
        // Prepare embed phase, then populate the live vec store from snapshot.
        await activeContainer.prepareEmbed();
        let vectorCount = 0;
        const liveVec = activeContainer.vecStoreInstance();
        if (liveVec !== null) {
          for (const [colName, colSnap] of Object.entries(result.vecSnapshot.collections)) {
            await liveVec.createCollection(colName, colSnap.dimensions);
            const embeddedItems = colSnap.items.map((snap) => {
              return {
                'id': snap.id,
                'vector': new Float32Array(snap.vector),
                ...(snap.text !== undefined ? { 'text': snap.text } : {}),
                ...(snap.metadata !== undefined ? { 'metadata': snap.metadata } : {})
              };
            });
            if (embeddedItems.length > 0) {
              await liveVec.upsert(colName, embeddedItems);
            }
            vectorCount += embeddedItems.length;
          }
          if (vectorCount > 0) {
            bumpActiveSemanticVersion();
          }
        }
        // Hydration posts the same ready signal as a completed embed stage so
        // graph, insight, and search surfaces can query the restored indexes.
        ctx.postMessage({ 'type': 'embed:complete', 'vectorCount': vectorCount } satisfies Protocol.EmbedCompleteMsgType);
      } catch (err) {
        const error = err instanceof Error ? err : new Error(String(err));
        logger.error(Log.entry({
          'component': 'worker',
          'context': { 'error': error.message },
          'message': `hydrate: graph/vec restore failed, continuing with fold-only state: ${error.message}`,
          'operation': 'hydrate-restore-error'
        }));
      }
    }
    // Restore keyword index from persisted JSON.
    if (result.keywordJson !== '{}') {
      try {
        const restoredIndex = MiniSearch.loadJSON<{ 'id': string; 'text': string }>(result.keywordJson, {
          'fields': ['text'],
          'idField': 'id',
          'storeFields': ['id', 'text']
        });
        keywordIndex = restoredIndex;
        bumpActiveSemanticVersion();
      } catch { /* ignore corrupt index — start fresh */ }
    }
    // Re-post the aggregate so the UI reflects persisted state immediately.
    postAggregateDelta(ctx);
    await refreshPocketSemanticDocuments(activeContainer?.services() ?? null, undefined, 'hydrate');
    postDataGaps(ctx, ConfigEntity.CONFIG_DEFAULTS.sourceEval.minBaselineSamples);
    postAnomalies(ctx);
    postAutoExperiments(ctx);
    void postAutoInsights(ctx);
    scheduleMetricsDiagnostics(
      ctx,
      'hydrate',
      captureMetricsDiagnosticsTicket(ConfigEntity.CONFIG_DEFAULTS.sourceEval.minBaselineSamples)
    );
    postPersistenceStatus(ctx, 'restored', metadata, null);
  }
}

// ── Message dispatcher ───────────────────────────────────────────────────────

workerContext.addEventListener('message', (event: MessageEvent) => {
  const msg = event.data as Protocol.UiToWorkerMsgType;

  logger.debug(Log.entry({
    'component': 'worker',
    'context': { 'type': msg.type },
    'message': `message received type=${msg.type}`,
    'operation': 'dispatch'
  }));

  if (msg.type === 'upload') {
    // F-D-1: IngestAndPost.run already reports its own failures as a visible
    // ingest:error; this catches anything that can still throw before that
    // point (e.g. sample-detect, induction pass) so the dispatch is never a
    // silently unhandled rejection either way.
    Upload.handle(msg, workerContext).catch((err: unknown) => {
      const error = err instanceof Error ? err : new Error(String(err));
      logger.error(Log.entry({
        'component': 'worker',
        'context': { 'error': error.message, 'uploadId': msg.uploadId },
        'message': `upload handling failed for uploadId=${msg.uploadId}: ${error.message}`,
        'operation': 'ingest-error'
      }));
      workerContext.postMessage({
        'message': error.message,
        'stage': 'load',
        'type': 'ingest:error',
        'uploadId': msg.uploadId
      } satisfies Protocol.IngestErrorMsgType);
    });
    return;
  }
  if (msg.type === 'confirm-source') {
    void ConfirmSource.handle(msg, workerContext);
    return;
  }
  if (msg.type === 'confirm-mapping') {
    void ConfirmMapping.handle(msg, workerContext);
    return;
  }
  if (msg.type === 'reject-mapping') {
    void RejectMapping.handle(msg, workerContext);
    return;
  }
  if (msg.type === 'query') {
    const projection = msg.queryVariant === 'drilldown' ? 'drilldown' : 'evidence';
    if (msg.queryVariant === 'drilldown') {
      lastDrilldownQuery = msg;
    }
    void QueryErrorGuard.run(workerContext, msg.queryId, projection, () => { const result = Query.handle(msg, workerContext); return result; });
    return;
  }
  if (msg.type === 'semantic:query') {
    void QueryErrorGuard.run(workerContext, msg.queryId, 'ask', () => { const result = SemanticQuery.handle(msg, workerContext); return result; });
    return;
  }
  if (msg.type === 'myrm:intent:query') {
    void MyrmIntentQuery.handle(msg, workerContext);
    return;
  }
  if (msg.type === 'insight:query') {
    void QueryErrorGuard.run(workerContext, msg.queryId, 'insight', () => { const result = InsightQuery.handle(msg, workerContext); return result; });
    return;
  }
  if (msg.type === 'query-graph:query') {
    void QueryGraphQuery.handle(msg, workerContext);
    return;
  }
  if (msg.type === 'compose-sparql:query') {
    void ComposeSparqlQuery.handle(msg, workerContext);
    return;
  }
  if (msg.type === 'insight:list') {
    InsightList.handle(msg, workerContext);
    return;
  }
  if (msg.type === 'clear') {
    void Clear.handle(msg, workerContext);
    return;
  }
  if (msg.type === 'set-cap') {
    void SetCap.handle(msg, workerContext);
    return;
  }
  if (msg.type === 'retune') {
    Retune.handle(msg, workerContext);
    return;
  }
  if (msg.type === 'set-config') {
    SetConfig.handle(msg, workerContext);
    return;
  }
  if (msg.type === 'remap') {
    Remap.handle(msg, workerContext);
    return;
  }
  if (msg.type === 'set-llm-config') {
    SetLlmConfig.handle(msg);
    return;
  }
  if (msg.type === 'trips:query') {
    void TripsQuery.handle(msg, workerContext);
    return;
  }
  if (msg.type === 'timeline:query') {
    lastTimelineQuery = msg;
    void QueryErrorGuard.run(workerContext, msg.queryId, 'timeline', () => { const result = TimelineQueryHandler.handle(msg, workerContext); return result; });
    return;
  }
  if (msg.type === 'pockets:windowed') {
    void QueryErrorGuard.run(workerContext, msg.queryId, 'timeline', () => { const result = WindowedPocketsQueryHandler.handle(msg, workerContext); return result; });
    return;
  }
  if (msg.type === 'pockets:geohash-lod') {
    void QueryErrorGuard.run(workerContext, msg.queryId, 'timeline', () => { const result = GeohashLodQueryHandler.handle(msg, workerContext); return result; });
    return;
  }
  if (msg.type === 'experiment:query') {
    void QueryErrorGuard.run(workerContext, msg.queryId, 'experiment', () => { ExperimentQuery.handle(msg, workerContext); });
    return;
  }
  if (msg.type === 'lineage:query') {
    void LineageQueryHandler.handle(msg, workerContext);
    return;
  }
  if (msg.type === 'graph:query') {
    void GraphQueryHandler.handle(msg, workerContext);
    return;
  }
  if (msg.type === 'explain-bad-data:query') {
    void ExplainBadDataQueryHandler.handle(msg, workerContext);
    return;
  }
  if (msg.type === 'records:viewport') {
    void ViewportRecordsHandler.handle(msg, workerContext);
    return;
  }
  if (msg.type === 'arcs:associations') {
    ArcAssociationsHandler.handle(msg, workerContext);
    return;
  }
  if (msg.type === 'myrm:save-turn') {
    myrmGraph.saveTurn(msg.turn);
    return;
  }
  if (msg.type === 'myrm:load-context') {
    const turns = myrmGraph.loadContext();
    workerContext.postMessage({ 'turns': turns, 'type': 'myrm:context' } satisfies Protocol.MyrmContextMsgType);
    return;
  }
  if (msg.type === 'myrm:clear-context') {
    myrmGraph.clear();
    return;
  }
});

void Hydrate.boot(workerContext);
