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
 * `activeContainer`, `activeMetrics`, `keywordIndex`, and `registry` persist
 * across uploads so re-uploads ACCUMULATE into the same graph.
 * `Clear.handle` fully resets all persistent state.
 *
 * @module
 */

import type { CheckpointStoreInterface } from '@studnicky/dagonizer/contracts';
import type { LlmClientInterface } from '@studnicky/dagonizer/patterns';
import type { QuadInterface } from '@studnicky/json-tology/interfaces';
import type { NamedNode } from 'n3';

import { FunctionTransport, Logger, safeStringify } from '@studnicky/logger';
import { CircuitBreaker } from '@studnicky/resilience';
import MiniSearch from 'minisearch';
import { DataFactory, Store } from 'n3';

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

import { AnomalyDetector } from '../alerts/AnomalyDetector.js';
import { DrillDown } from '../drilldown/modules/DrillDown.js';
import { filterEngine } from '../drilldown/modules/rules/filterEngine.js';
import { CreativeAngleCorrelator } from '../experiments/CreativeAngleCorrelator.js';
import { HoldoutSuggester } from '../experiments/HoldoutSuggester.js';
import { LandingPageDiff } from '../experiments/LandingPageDiff.js';
import { CountryCentroid } from '../geo/CountryCentroid.js';
import { RejectsGraph } from '../graph/RejectsGraph.js';
import { Insights } from '../insights/Insights.js';
import { NoopLlmClient } from '../llm/NoopLlmClient.js';
import { ProviderInstantiator } from '../llm/providers/ProviderInstantiator.js';
import { ResilientLlmClient } from '../llm/ResilientLlmClient.js';
import { MyrmSkillIndex } from '../myrm/MyrmSkillIndex.js';
import { EntitySchemaByType } from '../ontology/EntitySchemaByType.js';
import { LeadographyIris } from '../ontology/LeadographyIris.js';
import { LeadographyRegistry } from '../ontology/LeadographyRegistry.js';
import { TrafficJoinProjector } from '../schemas/analysis/TrafficJoinProjector.js';
import { ConfigEntity } from '../schemas/config/ConfigEntity.js';
import { BucketScore } from '../scoring/BucketScore.js';
import { SpendAttribution } from '../scoring/SpendAttribution.js';
import { HybridSearch } from '../semantic/HybridSearch.js';
import { BusEmbedRunner } from './BusEmbedRunner.js';
import { openCheckpointStore } from './checkpoint/openCheckpointStore.js';
import { ComposeSparqlHandler } from './ComposeSparqlHandler.js';
import { ComputeDataGaps } from './computeDataGaps.js';
import { CorefStage } from './CorefStage.js';
import { DrilldownQuery } from './DrilldownQuery.js';
import { GeohashLodQuery } from './geohashLodQuery.js';
import { GraphQuery } from './GraphQuery.js';
import { InducedAdapter } from './InducedAdapter.js';
import { InductionPass } from './inductionPass.js';
import { LineageQuery } from './lineageQuery.js';
import { Log } from './Log.js';
import { IndexedDbPersistenceStore } from './persistence/IndexedDbPersistenceStore.js';
import { InMemoryPersistenceStore } from './persistence/InMemoryPersistenceStore.js';
import { WorkerPersistence } from './persistence/WorkerPersistence.js';
import { postRejectRows } from './postRejectRows.js';
import { QueryGraphHandler } from './QueryGraphHandler.js';
import { RecordRegistry } from './RecordRegistry.js';
import { ReifyStage } from './ReifyStage.js';
import { RejectsQuery } from './rejectsQuery.js';
import { runIngest } from './runIngest.js';
import { SampleDetect } from './sampleDetect.js';
import { ServiceContainer } from './ServiceContainer.js';
import { StageConfig } from './StageConfig.js';
import { TimelineQuery } from './timelineQuery.js';
import { ViewportRecordsCap } from './ViewportRecordsCap.js';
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
  readonly #graph: NamedNode;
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
let activeMetrics: GeoSegmentMetrics.FoldAccumulatorType = {};

/**
 * Campaign-level spend/click accumulator, persisted across uploads (F-LIVE-1).
 * Each upload's own `runIngest()` call only ever sees that one file's data,
 * so a single upload can never itself join an ad-spend campaign to its
 * affiliate-click traffic when the two arrive in separate upload messages —
 * only this cross-upload accumulator can. Merged into on every upload;
 * `SpendReattribution.rescoreAll` (below) re-derives every bucket in
 * `activeMetrics` against it after each merge.
 */
let activeCampaignAcc: GeoSegmentMetrics.CampaignAccumulatorsType = {
  'campaignCellClicks': {},
  'campaignSpend': {}
};

/**
 * Capped FIFO sample ring of decoded canonical records from all uploads.
 * Bounded to the resolved `recordClamp`. Retained for the deferred reify
 * and embed stages (Wave 2). Not written to the graph on the load path.
 */
let activeSampleRecords: GeoSegmentMetrics.SampleRecordsType = [];

type ScopedDrilldownRecordType = {
  readonly 'bucket': GeoSegmentMetrics.Type;
  readonly 'record': DataRecordType;
  readonly 'retainedIndex': number;
  readonly 'sourceRecord': DataRecordType;
};

type GraphRecordFilterType = {
  readonly 'allowedRecordIris': ReadonlySet<string> | null;
};

type DrilldownRecordFilterMsgType = {
  readonly 'drilldownConfig': Protocol.GraphQueryMsgType['drilldownConfig'];
  readonly 'scope': Protocol.DrilldownScopeType;
};

function collectRequiredKeys(schema: Record<string, unknown>): string[] {
  const keys: string[] = [];
  const properties = schema['properties'];
  if (typeof properties === 'object' && properties !== null) {
    for (const propertySchema of Object.values(properties)) {
      if (typeof propertySchema !== 'object' || propertySchema === null) { continue; }
      const nestedRequired = (propertySchema as Record<string, unknown>)['required'];
      if (!Array.isArray(nestedRequired)) { continue; }
      for (const key of nestedRequired) {
        if (typeof key === 'string') { keys.push(key); }
      }
    }
  }
  const topRequired = schema['required'];
  if (Array.isArray(topRequired)) {
    for (const key of topRequired) {
      if (typeof key === 'string') { keys.push(key); }
    }
  }
  return keys;
}

const REQUIRED_GRAPH_KEYS_BY_TYPE: ReadonlyMap<string, readonly string[]> = new Map(
  Array.from(EntitySchemaByType.map.entries()).map(([recordType, schema]) => {
    return [recordType, collectRequiredKeys(schema)] as const;
  })
);

/**
 * Latest applied scoring config. Starts at `ConfigEntity.CONFIG_DEFAULTS` (the
 * config every ingest uses, since `activeContainer` is always constructed
 * without an override) and is overwritten by `Recalc.fromConfig` — the single
 * path reached by `SetConfig.handle` and `Retune.handle` — so it always
 * reflects the last-applied `tierThresholds`/`signals`/`sourceEval`.
 */
let activeConfig: ConfigEntity.Type = ConfigEntity.CONFIG_DEFAULTS;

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

/**
 * MiniSearch keyword index — populated from vecStore items after each upload
 * and rebuilt after eviction.
 */
let keywordIndex = new MiniSearch<{ 'id': string; 'text': string }>({
  'fields': ['text'],
  'idField': 'id',
  'storeFields': ['id', 'text']
});

let myrmSkillVectors: {
  'indexHash': string;
  'vectors': readonly MyrmSkillIndex.DocumentVectorType[];
} | null = null;

/** FIFO record IRI registry for cap-based eviction. Default cap: 10 000. */
const registry = new RecordRegistry();

/** Blobs retained for low-confidence uploads pending user confirmation. */
const activePendingUploads = new Map<string, { 'file': File; 'source': SourcePayload.Type }>();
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
  static create(config: LlmWorkerConfigType | null): NoopLlmClient | ResilientLlmClient {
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
        'maxBackoffMs': 5_000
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

function bucketToPocket(
  pocketId: string,
  bucket: GeoSegmentMetrics.Type
): Protocol.GeoSegmentMetricsType {
  const coord = PocketCoord.resolve(
    bucket.dimensionKey.country,
    bucket.dimensionKey.geohash
  );
  return {
    'count': bucket.counters.totalCount,
    'country': bucket.dimensionKey.country,
    'daypart': bucket.dimensionKey.daypart !== null ? String(bucket.dimensionKey.daypart) : null,
    'device': bucket.dimensionKey.device,
    'geoType': coord.geoType,
    'h3Cell': bucket.dimensionKey.geohash,
    'lat': coord.lat,
    'lng': coord.lng,
    'offer': bucket.facets.offerIds.length === 1 ? bucket.facets.offerIds[0]! : null,
    'page': bucket.dimensionKey.page,
    'pocketId': pocketId,
    'sampleIris': [...bucket.sampleIris],
    'score': bucket.metrics.trafficQuality ?? 0,
    'source': bucket.platforms.length > 0 ? bucket.platforms.join(', ') : null,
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
          'sampleIris': [...bucket.sampleIris]
        };
      } else {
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

// ── Cross-upload spend re-attribution (F-LIVE-1) ─────────────────────────────

class SpendReattribution {
  /**
   * Re-runs `SpendAttribution.attribute` + `BucketScore.derive` over every
   * bucket in `metrics`, using `campaignAcc` and `config`.
   *
   * Attribution is a join across an ad-spend accumulator and an
   * affiliate-click accumulator for the same campaign — the two frequently
   * arrive in separate upload messages, so a bucket's attribution can only
   * be resolved (or can change) once the persisted, cross-upload
   * `campaignAcc` has both sides. That means every bucket, not just the
   * ones the latest upload touched, must be re-derived on every call: an
   * older bucket's attribution can still be affected by a later upload.
   *
   * Pure given its inputs — calling this twice with an unchanged `metrics`/
   * `campaignAcc`/`config` produces byte-identical output and an empty
   * `changed` list (idempotent).
   *
   * @returns pocketIds whose derived `metrics` actually changed this pass.
   */
  static rescoreAll(
    metrics: GeoSegmentMetrics.FoldAccumulatorType,
    campaignAcc: GeoSegmentMetrics.CampaignAccumulatorsType,
    config: ConfigEntity.Type
  ): string[] {
    const changed: string[] = [];
    for (const [pocketId, bucket] of Object.entries(metrics)) {
      const before = safeStringify(bucket.metrics);
      const attributed = SpendAttribution.attribute(campaignAcc, pocketId);
      bucket.attributedSpend = attributed > 0 ? attributed : null;
      bucket.metrics = BucketScore.derive(bucket, {
        'signals': config.signals,
        'sourceEval': config.sourceEval,
        'tierThresholds': config.tierThresholds
      });
      if (safeStringify(bucket.metrics) !== before) {
        changed.push(pocketId);
      }
    }
    return changed;
  }
}

// ── Keyword index refresh ─────────────────────────────────────────────────────

async function refreshKeywordIndex(services: DagServices.Interface): Promise<void> {
  const collection = services.config.vectorCollection;
  let itemCount = 0;
  try {
    itemCount = await services.vecStore.count(collection);
  } catch { /* default 0 */ }
  keywordIndex.removeAll();
  if (itemCount === 0) {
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
  if (docs.length > 0) {
    keywordIndex.addAll(docs);
  }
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
  const pockets: Protocol.GeoSegmentMetricsType[] = [];
  if (pocketIds === undefined) {
    for (const [pocketId, bucket] of Object.entries(activeMetrics)) {
      pockets.push(bucketToPocket(pocketId, bucket));
    }
  } else {
    for (const pocketId of pocketIds) {
      const bucket = activeMetrics[pocketId];
      if (bucket === undefined) { continue; }
      pockets.push(bucketToPocket(pocketId, bucket));
    }
  }
  ctx.postMessage({ 'pockets': pockets, 'type': 'aggregate:delta' } satisfies Protocol.AggregateDeltaMsgType);
}

function postDataGaps(ctx: WorkerContextType, minBaselineSamples: number): void {
  const result = ComputeDataGaps.fromFold(activeMetrics, minBaselineSamples);
  const allGaps: DataGap.Type[] = [];
  for (const bucketGaps of result.gaps.values()) {
    for (const gap of bucketGaps) {
      allGaps.push(gap);
    }
  }
  ctx.postMessage({
    'gaps': allGaps,
    'globalWarnings': result.globalWarnings,
    'lowSamplePocketIds': [...result.lowSamplePocketIds],
    'type': 'data:gap'
  } satisfies Protocol.DataGapsMsgType);
}

function postAnomalies(ctx: WorkerContextType): void {
  const pockets: AnomalyDetector.ScoredPocketType[] = [];
  for (const [pocketId, bucket] of Object.entries(activeMetrics)) {
    pockets.push({ 'metrics': bucket.metrics, 'pocketId': pocketId });
  }
  const anomalies = AnomalyDetector.detect(pockets);
  // Anomalies surface as an in-app toast via the ANOMALIES_DETECTED FSM event —
  // no external delivery (no Slack/Discord; consistent with RT-1 zero-origin).
  ctx.postMessage({
    'anomalies': anomalies,
    'type': 'anomaly:detected'
  } satisfies Protocol.AnomalyDetectedMsgType);
}

// ── DrilldownGroupNode serialization ─────────────────────────────────────────

/**
 * Classifies raw records into `Protocol.DrilldownCountersType` deltas and sums
 * them bottom-up while serializing the `GroupNodeType` tree. The classifier
 * mirrors `ScoreRecordNode.computeDeltas` (click/lead/postback/approved/
 * rejected/spend/revenue) for the subset of counters the drilldown tree
 * needs — it is a standalone mirror rather than a shared import so the live
 * scoring path is untouched.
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
    const rawStatus = record['status'];
    const rawClicks = record['clicks'];
    const rawSpend = record['spend'];
    const rawRevenue = record['revenue'];

    const recordType = typeof rawRecordType === 'string' ? rawRecordType : null;
    const status = typeof rawStatus === 'string' ? rawStatus : null;
    const clicks = typeof rawClicks === 'number' && rawClicks > 0 ? rawClicks : 0;
    const spend = typeof rawSpend === 'number' && rawSpend > 0 ? rawSpend : 0;
    const revenue = typeof rawRevenue === 'number' && rawRevenue > 0 ? rawRevenue : 0;

    const isPostbackFact = recordType === 'postback_fact';
    const isQualityFact = recordType === 'quality_fact';
    const isSpendFact = recordType === 'spend_fact';
    const isApproved = status === 'approved';
    const isRejected = status === 'rejected';

    const clickDelta = (() => {
      if (recordType === 'click_fact') { return 1; }
      if (isSpendFact) { return clicks; }
      return 0;
    })();
    const leadDelta = recordType === 'lead_fact' ? 1 : 0;
    const postbackDelta = isPostbackFact ? 1 : 0;
    const approvedDelta = (isPostbackFact || isQualityFact) && isApproved ? 1 : 0;
    const rejectedDelta = (isPostbackFact || isQualityFact) && isRejected ? 1 : 0;
    const spendDelta = isSpendFact ? spend : 0;
    const revenueDelta = isPostbackFact ? revenue : 0;

    return {
      'approvedCount': approvedDelta,
      'clickCount': clickDelta,
      'leadCount': leadDelta,
      'postbackCount': postbackDelta,
      'rejectedCount': rejectedDelta,
      'revenue': revenueDelta,
      'spend': spendDelta,
      'totalCount': 1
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
  static serialize(node: GroupNodeType): Protocol.DrilldownGroupNodeType {
    let valueStr: null | string = null;
    if (node.value !== null) {
      valueStr = typeof node.value === 'string'
        ? node.value
        : JSON.stringify(node.value);
    }

    let counters = DrilldownSerializer.classifyAll(node.ungrouped);
    let grouped: Protocol.DrilldownGroupNodeType[] | null = null;
    if (node.grouped !== null) {
      grouped = [];
      for (const child of node.grouped) {
        const serializedChild = DrilldownSerializer.serialize(child);
        grouped.push(serializedChild);
        counters = DrilldownSerializer.sumCounters(counters, serializedChild.counters);
      }
    }

    return {
      'counters': counters,
      'grouped': grouped,
      'property': node.property,
      'recordCount': counters.totalCount,
      'richValue': node.value,
      'value': valueStr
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
    'services': DagServices.Interface;
    'source': SourcePayload.Type;
    'stageConfig': StageConfig.ResolvedType;
    'uploadId': string;
  }): Promise<void> {
    const { ctx, uploadId } = opts;
    let stage: Protocol.IngestErrorMsgType['stage'] = 'load';
    try {
      await IngestAndPost.#run(opts, (nextStage) => { stage = nextStage; });
    } catch (err) {
      // F-D-1: a mid-pipeline throw (e.g. CorefStage's candidate lookup against
      // a store under load) used to leave the UI's progress indicator hanging
      // forever with no explanation. Surface it as a real, visible error
      // instead of a silent, unrecoverable stall.
      const error = err instanceof Error ? err : new Error(String(err));
      logger.error(Log.entry({
        'component': 'worker',
        'context': { 'error': error.message, 'stage': stage, 'uploadId': uploadId },
        'message': `ingest failed at stage '${stage}' for uploadId=${uploadId}: ${error.message}`,
        'operation': 'ingest-error'
      }));
      ctx.postMessage({
        'message': error.message,
        'stage': stage,
        'type': 'ingest:error',
        'uploadId': uploadId
      } satisfies Protocol.IngestErrorMsgType);
    }
  }

  static async #run(
    opts: {
      'checkpointStore': CheckpointStoreInterface;
      'ctx': WorkerContextType;
      'forcedModel'?: string;
      'llmClient': LlmClientInterface;
      'services': DagServices.Interface;
      'source': SourcePayload.Type;
      'stageConfig': StageConfig.ResolvedType;
      'uploadId': string;
    },
    setStage: (stage: Protocol.IngestErrorMsgType['stage']) => void
  ): Promise<void> {
    const { checkpointStore, ctx, forcedModel, llmClient, services, source, stageConfig, uploadId } = opts;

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
    const { campaignAccumulators, metrics, rejects, sampleRecords } = await runIngest(ingestArgs);
    const loadElapsedMs = Math.max(1, Date.now() - loadStartMs);
    logger.debug(Log.entry({
      'component': 'worker',
      'context': { 'uploadId': uploadId },
      'message': `run-ingest after uploadId=${uploadId}`,
      'operation': 'run-ingest-after'
    }));

    // Merge this upload's fold deltas into the persistent accumulator.
    FoldAccumulator.merge(activeMetrics, metrics);

    // F-LIVE-1: merge this upload's campaign accumulator into the persistent
    // cross-upload one, then re-run attribution + scoring over every bucket.
    // Cross-platform campaigns (an ad-spend file joined to an affiliate-click
    // file) usually arrive as separate upload messages — this upload's own
    // runIngest() call above never sees both sides, only the persisted
    // activeCampaignAcc does.
    SpendAttribution.mergeAccumulators(activeCampaignAcc, campaignAccumulators);
    const rescoredPocketIds = SpendReattribution.rescoreAll(activeMetrics, activeCampaignAcc, activeConfig);

    // Merge the per-upload sample ring into the persistent ring (capped).
    for (const rec of sampleRecords) {
      activeSampleRecords.push(rec);
      if (activeSampleRecords.length > stageConfig.recordClamp) {
        activeSampleRecords.shift();
      }
    }

    // Compute total rows accepted into the fold for progress reporting.
    const recordCount = Object.values(metrics).reduce(
      (sum, b) => { return sum + b.counters.totalCount; },
      0
    );

    // Post ingest:progress (F-X-31) — per-upload accepted/rejected/throughput
    // breakdown, distinct from load:progress's coarser phase signal below.
    const rowsProcessed = recordCount + rejects.length;
    ctx.postMessage({
      'progress': {
        'acceptedCount': recordCount,
        'rejectCount': rejects.length,
        'rowsProcessed': rowsProcessed,
        'throughputRps': rowsProcessed / (loadElapsedMs / 1000),
        'uploadId': uploadId
      },
      'type': 'ingest:progress'
    } satisfies Protocol.IngestProgressMsgType);

    // Post load:progress — single snapshot for Wave 1.
    ctx.postMessage({
      'processed': recordCount,
      'type': 'load:progress'
    } satisfies Protocol.LoadProgressMsgType);

    // Post the buckets this upload actually touched (F-PERF-4), plus any
    // bucket the cross-upload rescore pass above re-derived a genuinely
    // different score for (F-LIVE-1) — the reducer merges per-pocket, so a
    // genuine delta covering both sets is enough to reconcile the UI.
    const touchedPocketIds = new Set(Object.keys(metrics));
    for (const pocketId of rescoredPocketIds) { touchedPocketIds.add(pocketId); }
    postAggregateDelta(ctx, [...touchedPocketIds]);
    postDataGaps(ctx, ConfigEntity.CONFIG_DEFAULTS.sourceEval.minBaselineSamples);
    postAnomalies(ctx);

    // Post load:complete — signals the UI that the load stage is done and
    // the sample ring is stable for the deferred reify/embed stage (Wave 2).
    ctx.postMessage({
      'recordCount': recordCount,
      'sampleCount': activeSampleRecords.length,
      'type': 'load:complete'
    } satisfies Protocol.LoadCompleteMsgType);

    // Post reject rows, batched (F-PERF-1).
    postRejectRows(ctx, rejects, () => { const result = uploadId;
      return result; });

    // Snapshot container reference — guard against clear arriving mid-flight.
    const container = activeContainer;
    if (container === null) {
      return;
    }

    setStage('reify');

    // ── prepare:reify — dynamically imports TieredGraphStore + Comunica. ──
    // First time this runs (after load completes), Comunica is initialised.
    const reifyWasPrepared = container.reifyPrepared;
    if (!reifyWasPrepared) {
      ctx.postMessage({ 'phase': 'reify', 'status': 'start', 'type': 'prepare:phase' } satisfies Protocol.PreparePhaseMsgType);
    }
    await container.prepareReify();
    if (!reifyWasPrepared) {
      ctx.postMessage({ 'phase': 'reify', 'status': 'done', 'type': 'prepare:phase' } satisfies Protocol.PreparePhaseMsgType);
    }

    // Persist load-path parse-level rejects to the dead-letter graph now that the
    // graph store is initialised (prepareReify wires TieredGraphStore + Comunica).
    const reifyServices = container.services();
    await RejectsGraph.write(rejects, reifyServices.graphStore);

    // Deferred REIFY stage: project quads + provenance writes for the capped sample.
    logger.debug(Log.entry({
      'component': 'worker',
      'message': 'reify-stage begin',
      'operation': 'reify-begin'
    }));
    const reifyResult = await ReifyStage.run({
      'batchSize': stageConfig.batchSize,
      'logger': logger,
      'onProgress': ({ processed, total }) => {
        ctx.postMessage({ 'processed': processed, 'total': total, 'type': 'reify:progress' } satisfies Protocol.ReifyProgressMsgType);
      },
      'records': activeSampleRecords,
      'services': reifyServices
    });
    // Persist reify-level rejects to dead-letter graph.
    await RejectsGraph.write(reifyResult.rejects, reifyServices.graphStore);

    // Stream reify-level rejects to the Rejects tab too (parity with load-stage
    // rejects above) — never-drop-data must be visible, not just captured.
    postRejectRows(ctx, reifyResult.rejects, (reject) => { const result = reject.fileId;
      return result; });

    logger.debug(Log.entry({
      'component': 'worker',
      'context': { 'entityCount': reifyResult.entityCount, 'quadCount': reifyResult.quadCount, 'rejectCount': reifyResult.rejectCount },
      'message': `reify-stage after entities=${reifyResult.entityCount} quads=${reifyResult.quadCount} rejects=${reifyResult.rejectCount}`,
      'operation': 'reify-after'
    }));
    ctx.postMessage({
      'entityCount': reifyResult.entityCount,
      'quadCount': reifyResult.quadCount,
      'type': 'reify:complete'
    } satisfies Protocol.ReifyCompleteMsgType);

    setStage('embed');

    // ── prepare:embed — dynamically imports InMemoryVecStore + embedder. ──
    // In browser mode this loads ONNX WASM and calls embedder.connect().
    const embedWasPrepared = container.embedPrepared;
    if (!embedWasPrepared) {
      ctx.postMessage({ 'phase': 'embed', 'status': 'start', 'type': 'prepare:phase' } satisfies Protocol.PreparePhaseMsgType);
    }
    await container.prepareEmbed();
    if (!embedWasPrepared) {
      ctx.postMessage({ 'phase': 'embed', 'status': 'done', 'type': 'prepare:phase' } satisfies Protocol.PreparePhaseMsgType);
    }

    // Deferred EMBED stage: batch embed + vector upsert for the capped sample.
    logger.debug(Log.entry({
      'component': 'worker',
      'message': 'embed-stage begin',
      'operation': 'embed-begin'
    }));
    const embedServices = container.services();
    // F-X-32: bus-driven embed path (sprouted alongside EmbedStage but never
    // swapped in). BusEmbedRunner publishes 'batch' on its own per-call bus
    // and awaits its subscriber's own completion promise directly, so this
    // is not merely a decoupled fire-and-forget — the awaited result below
    // is identical in shape and timing guarantee to the direct EmbedStage
    // call it replaces.
    const embedResult = await BusEmbedRunner.run({
      'batchSize': stageConfig.batchSize,
      'logger': logger,
      'onProgress': ({ processed, total }) => {
        ctx.postMessage({ 'processed': processed, 'total': total, 'type': 'embed:progress' } satisfies Protocol.EmbedProgressMsgType);
      },
      'records': activeSampleRecords,
      'services': embedServices
    });
    logger.debug(Log.entry({
      'component': 'worker',
      'context': { 'vectorCount': embedResult.vectorCount },
      'message': `embed-stage after vectors=${embedResult.vectorCount}`,
      'operation': 'embed-after'
    }));

    setStage('coref');

    // Deferred COREF stage: vector-cosine candidate search + owl:sameAs assertion
    // over the records just embedded. Must run after EmbedStage — candidate
    // lookup uses each record's already-stored vector (findCandidatesById), so
    // it depends on the upsert above having completed. Must also run BEFORE
    // embed:complete is posted below: embed:complete is the signal callers use
    // to know the full deferred pipeline (load → reify → embed → coref) has
    // settled, so a caller that tears down services (e.g. on `clear`) right
    // after seeing it must not race a still-running coref query.
    logger.debug(Log.entry({
      'component': 'worker',
      'message': 'coref-stage begin',
      'operation': 'coref-begin'
    }));
    const corefResult = await CorefStage.run({
      'batchSize': stageConfig.batchSize,
      'iris': embedResult.keywordDocs.map((doc) => { const result = doc.id;
        return result; }),
      'logger': logger,
      'onProgress': () => {},
      'services': embedServices
    });
    logger.debug(Log.entry({
      'component': 'worker',
      'context': { 'ambiguousCount': corefResult.ambiguousCount, 'sameAsCount': corefResult.sameAsCount },
      'message': `coref-stage after sameAs=${corefResult.sameAsCount} ambiguous=${corefResult.ambiguousCount}`,
      'operation': 'coref-after'
    }));

    ctx.postMessage({ 'type': 'embed:complete', 'vectorCount': embedResult.vectorCount } satisfies Protocol.EmbedCompleteMsgType);

    // Rebuild keyword index from the embed pass (more efficient than re-querying vecStore).
    // Deduplicate by id: activeSampleRecords accumulates records from multiple uploads,
    // and scenario-shared entities (same IRI in both everflow + meta, for example) may
    // appear more than once — MiniSearch throws on duplicate id in addAll.
    if (embedResult.keywordDocs.length > 0) {
      keywordIndex.removeAll();
      const seenDocIds = new Set<string>();
      const uniqueKeywordDocs = embedResult.keywordDocs.filter((doc) => {
        if (seenDocIds.has(doc.id)) { return false; }
        seenDocIds.add(doc.id);
        return true;
      });
      keywordIndex.addAll(uniqueKeywordDocs);
    }

    // Graph and vector stores remain alive for drilldown/ask queries.
    // disposeAll() is called only on clear (not between phases).

    setStage('persist');

    // Persist durable state after each successful upload.
    if (persistenceStore !== null) {
      const graphStoreForPersist = container.graphStoreInstance();
      const vecStoreForPersist = container.vecStoreInstance();
      if (graphStoreForPersist !== null && vecStoreForPersist !== null) {
        const graphNQuads = await graphStoreForPersist.serializeHotToNQuads();
        const vecSnapshot = vecStoreForPersist.serialize();
        const keywordJson = JSON.stringify(keywordIndex.toJSON());
        await WorkerPersistence.persist(
          persistenceStore,
          activeMetrics,
          graphNQuads,
          vecSnapshot,
          keywordJson
        );
      }
    }
  }
}

class Upload {
  static async handle(msg: Protocol.UploadMsgType, ctx: WorkerContextType): Promise<void> {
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
    await container.prepareLoad();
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
      activePendingUploads.set(msg.uploadId, { 'file': msg.file, 'source': source });

      // Run induction pass for unknown/ambiguous detections.
      if (detection.model === 'unknown' || detection.model === 'ambiguous') {
        const slice = msg.file.slice(0, 65536);
        const text = await slice.text();
        const firstChar = text.trimStart()[0];
        const isCsv = firstChar !== '[' && firstChar !== '{';
        if (isCsv) {
          const inducedRows = SampleCsv.parse(text, 20);
          if (inducedRows.length > 0) {
            const llmClient = WorkerLlmFactory.create(activeLlmConfig);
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
    const llmClient = WorkerLlmFactory.create(activeLlmConfig);

    await IngestAndPost.run({
      'checkpointStore': checkpointStore,
      'ctx': ctx,
      'llmClient': llmClient,
      'services': services,
      'source': source,
      'stageConfig': stageConfig,
      'uploadId': msg.uploadId
    });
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
    activePendingUploads.delete(msg.uploadId);

    if (activeContainer === null) {
      return; // Container cleared before confirm arrived.
    }
    const services = activeContainer.services();
    const stageConfig = StageConfig.resolve();
    const llmClient = WorkerLlmFactory.create(activeLlmConfig);
    const checkpointStore = await openCheckpointStore();

    await IngestAndPost.run({
      'checkpointStore': checkpointStore,
      'ctx': ctx,
      'forcedModel': msg.model,
      'llmClient': llmClient,
      'services': services,
      'source': pending.source,
      'stageConfig': stageConfig,
      'uploadId': msg.uploadId
    });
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
    activePendingUploads.delete(msg.uploadId);

    if (activeContainer === null) {
      return;
    }

    const services = activeContainer.services();
    const stageConfig = StageConfig.resolve();
    const llmClient = WorkerLlmFactory.create(activeLlmConfig);
    const checkpointStore = await openCheckpointStore();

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

    await IngestAndPost.run({
      'checkpointStore': checkpointStore,
      'ctx': ctx,
      'forcedModel': InducedAdapter.ADAPTER_ID,
      'llmClient': llmClient,
      'services': inducedServices,
      'source': pending.source,
      'stageConfig': stageConfig,
      'uploadId': msg.uploadId
    });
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
    activePendingUploads.delete(msg.uploadId);

    // A schema-mapping proposal only ever exists after Upload.handle's
    // prepareLoad() has already run for this session, so activeContainer is
    // guaranteed non-null here — but prepareReify() may not have run yet
    // (the induction/pending-mapping branch returns before IngestAndPost.run
    // ever calls it), so the graph store this write needs may not exist yet.
    activeContainer ??= new ServiceContainer({ 'forBrowser': IS_BROWSER, 'logger': logger });
    await activeContainer.prepareLoad();
    await activeContainer.prepareReify();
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
    postRejectRows(ctx, [reject], () => { const result = msg.uploadId;
      return result; });
  }
}

/** One decoded canonical record paired with the subject IRI it was fetched from. */
type DecodedRecordType = { 'iri': string; 'record': Record<string, unknown> };

/**
 * GraphRecordFetch — geohash-pushed-down candidate fetch + typed decode +
 * dimension-key filter for viewport record queries. Viewport LOD needs a
 * bucket's graph-backed record points reconstructed on demand.
 */
class GraphRecordFetch {
  static async forDimensionKey(
    dk: GeoSegmentMetrics.DimensionKeyType,
    services: DagServices.Interface
  ): Promise<DecodedRecordType[]> {
    // Geohash-narrowed candidate fetch. geohash is stored as a plain string
    // literal — no xsd datatype — so the SPARQL match is always correct.
    // Dimension-key filtering (country, localHour, device) happens below on
    // typed decoded values, eliminating the xsd:integer vs plain-string mismatch.
    const sparql = DrilldownQuery.build(dk);

    const result = await services.graphStore.sparqlSelect(sparql);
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

    // Per-IRI json-tology typed decode. With unique-per-row IRIs (sourceFileId +
    // sourceRowNumber in the hash) each subject's quads are always singly-valued —
    // fromQuads decodes cleanly without collision-driven array errors.
    const decoded: DecodedRecordType[] = [];
    for (const iri of candidateIris) {
      const subjectNode = DataFactory.namedNode(iri);
      const iriQuads = services.graphStore.rawStore.getQuads(subjectNode, null, null, dataGraphNode) as unknown as QuadInterface[];
      for (const [, schema] of EntitySchemaByType.map) {
        const instances = LeadographyRegistry.fromQuads(schema, iriQuads) as unknown as Record<string, unknown>[];
        if (instances.length > 0) {
          for (const inst of instances) { decoded.push({ 'iri': iri, 'record': inst }); }
          break;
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

class Query {
  static async handle(msg: Protocol.QueryMsgType, ctx: WorkerContextType): Promise<void> {
    if (msg.queryVariant !== 'drilldown') {
      const bucket = activeMetrics[msg.pocketId];
      if (bucket === undefined) {
        ctx.postMessage({
          'payload': null,
          'queryId': msg.queryId,
          'type': 'query:result'
        } satisfies Protocol.QueryResultMsgType);
        return;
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
        'poison': activeConfig.tierThresholds.poisonFloor,
        'scale': activeConfig.tierThresholds.scaleFloor,
        'uncertain': activeConfig.tierThresholds.poisonFloor,
        'watchlist': activeConfig.tierThresholds.watchFloor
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

      const evidence: Protocol.EvidencePayloadType = {
        'confidence': bucket.metrics.trafficQuality ?? 0,
        'duplicateCount': duplicateCount,
        'inputs': {
          'approvedLeadRate': bucket.metrics.approvedLeadRate,
          'clickCount': bucket.counters.clickCount,
          'cpl': bucket.metrics.cpl,
          'daypart': bucket.dimensionKey.daypart,
          'device': bucket.dimensionKey.device,
          'leadCount': bucket.counters.leadCount,
          'margin': bucket.metrics.margin,
          'offerId': bucket.facets.offerIds.length === 1 ? bucket.facets.offerIds[0]! : null,
          'platform': bucket.platforms.length > 0 ? bucket.platforms.join(', ') : null,
          'revenuePerLead': bucket.metrics.revenuePerLead,
          'spend': bucket.counters.spend
        },
        'lat': coord.lat,
        'lng': coord.lng,
        'pocketId': msg.pocketId,
        'sampleSize': bucket.counters.totalCount,
        'thresholdCrossed': thresholdCrossed,
        'tier': tier
      };
      ctx.postMessage({
        'payload': evidence,
        'queryId': msg.queryId,
        'type': 'query:result'
      } satisfies Protocol.QueryResultMsgType);
      return;
    }

    const buckets = Query.bucketsForScope(msg.scope);
    if (buckets.length === 0) {
      const emptyPayload = Query.emptyPayload(msg.scope);
      ctx.postMessage({
        'payload': emptyPayload,
        'queryId': msg.queryId,
        'type': 'query:result'
      } satisfies Protocol.QueryResultMsgType);
      ctx.postMessage({
        'points': [],
        'queryId': msg.queryId,
        'type': 'drilldown:map'
      } satisfies Protocol.DrilldownMapResultMsgType);
      return;
    }

    const { discovery, groupRoot, mapPoints, retainedCount } = Query.drilldownFromRetained(msg, buckets);
    const drilldown: Protocol.DrilldownPayloadType = {
      'counters': Query.sumBucketCounters(buckets),
      'discovery': discovery,
      'groupRoot': groupRoot,
      'retainedCount': retainedCount,
      'sampleIris': Query.sampleIrisForBuckets(buckets),
      'scope': msg.scope
    };
    ctx.postMessage({
      'payload': drilldown,
      'queryId': msg.queryId,
      'type': 'query:result'
    } satisfies Protocol.QueryResultMsgType);
    // Post the parallel map-points message for this drilldown.
    ctx.postMessage({
      'points': mapPoints,
      'queryId': msg.queryId,
      'type': 'drilldown:map'
    } satisfies Protocol.DrilldownMapResultMsgType);
    return;
  }

  static graphRecordFilter(msg: DrilldownRecordFilterMsgType, services: DagServices.Interface): GraphRecordFilterType {
    const buckets = Query.bucketsForScope(msg.scope);
    const hasConfigFilters = (msg.drilldownConfig.filter?.length ?? 0) > 0;
    if (buckets.length === 0) {
      return { 'allowedRecordIris': new Set() };
    }
    if (!hasConfigFilters && Query.isOpenFilterScope(msg.scope)) {
      return { 'allowedRecordIris': null };
    }

    const scoped = Query.recordsForBuckets(buckets);
    const allowedRecordIris = new Set<string>();
    for (const entry of scoped) {
      if (!Query.recordMatchesGraphDrilldown(entry.record, msg)) { continue; }
      const iri = Query.recordIriFor(services, entry.sourceRecord, entry.retainedIndex);
      if (iri !== null) { allowedRecordIris.add(iri); }
    }
    return { 'allowedRecordIris': allowedRecordIris };
  }

  private static bucketsForScope(scope: Protocol.DrilldownScopeType): GeoSegmentMetrics.Type[] {
    if (scope.kind === 'pocket') {
      const bucket = activeMetrics[scope.pocketId];
      return bucket === undefined ? [] : [bucket];
    }
    if (scope.kind === 'pockets') {
      const ids = new Set(scope.pocketIds);
      return Object.entries(activeMetrics)
        .filter(([pocketId, bucket]) => { return ids.has(pocketId) && Query.bucketMatchesFilterScope(bucket, scope); })
        .map(([, bucket]) => { const result = bucket;
          return result; });
    }
    return Object.values(activeMetrics).filter((bucket) => { const result = Query.bucketMatchesFilterScope(bucket, scope);
      return result; });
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

  private static sampleIrisForBuckets(buckets: readonly GeoSegmentMetrics.Type[]): string[] {
    const seen = new Set<string>();
    const sampleIris: string[] = [];
    for (const bucket of buckets) {
      for (const iri of bucket.sampleIris) {
        if (!seen.has(iri)) {
          seen.add(iri);
          sampleIris.push(iri);
        }
      }
    }
    return sampleIris;
  }

  private static sumBucketCounters(buckets: readonly GeoSegmentMetrics.Type[]): Protocol.DrilldownCountersType {
    let counters = DrilldownSerializer.emptyCounters();
    for (const bucket of buckets) {
      counters = DrilldownSerializer.sumCounters(counters, bucket.counters);
    }
    return counters;
  }

  private static drilldownFromRetained(
    msg: Protocol.DrilldownQueryMsgType,
    buckets: readonly GeoSegmentMetrics.Type[]
  ): {
    'discovery': Protocol.DrilldownDiscoveryType;
    'groupRoot': Protocol.DrilldownGroupNodeType | null;
    'mapPoints': Protocol.MapPointType[];
    'retainedCount': number;
  } {
    const scoped = Query.recordsForBuckets(buckets);
    const records = scoped.map((entry) => { const result = entry.record;
      return result; });
    const drillDown = new DrillDown();
    const discovery = DrilldownDiscoverySerializer.serialize(drillDown.analyze(records, msg.drilldownConfig));

    if (records.length === 0) {
      return { 'discovery': discovery, 'groupRoot': null, 'mapPoints': [], 'retainedCount': 0 };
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

    const tree = drillDown.group(records, msg.drilldownConfig);

    return { 'discovery': discovery, 'groupRoot': DrilldownSerializer.serialize(tree), 'mapPoints': mapPoints, 'retainedCount': records.length };
  }

  private static recordsForBuckets(buckets: readonly GeoSegmentMetrics.Type[]): ScopedDrilldownRecordType[] {
    const requested = new Set(buckets);
    const bucketByKey = new Map<string, { readonly 'bucket': GeoSegmentMetrics.Type; readonly 'pocketId': string }>();
    for (const [pocketId, bucket] of Object.entries(activeMetrics)) {
      if (requested.has(bucket)) {
        bucketByKey.set(Query.recordBucketKeyFromDimensionKey(bucket.dimensionKey), { 'bucket': bucket, 'pocketId': pocketId });
      }
    }
    const result: ScopedDrilldownRecordType[] = [];
    for (let retainedIndex = 0; retainedIndex < activeSampleRecords.length; retainedIndex++) {
      const record = activeSampleRecords[retainedIndex];
      if (record === undefined) { continue; }
      const key = Query.recordBucketKey(record);
      if (key === null) { continue; }
      const match = bucketByKey.get(key);
      if (match !== undefined) {
        result.push({
          'bucket': match.bucket,
          'record': Query.drilldownRecord(record, match.bucket, match.pocketId),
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

  private static recordBucketKey(record: DataRecordType): string | null {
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

  private static recordBucketKeyFromDimensionKey(dimensionKey: GeoSegmentMetrics.DimensionKeyType): string {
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
  for (const [pocketId, bucket] of Object.entries(activeMetrics)) {
    if (!bucket.sampleIris.includes(recordIri)) {
      continue;
    }
    const coord = PocketCoord.resolve(bucket.dimensionKey.country, bucket.dimensionKey.geohash);
    if (coord.geoType === 'none') {
      return undefined;
    }
    return { 'lat': coord.lat, 'lng': coord.lng, 'pocketId': pocketId };
  }
  return undefined;
}

class SemanticQuery {
  static async handle(msg: Protocol.SemanticQueryMsgType, ctx: WorkerContextType): Promise<void> {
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
    let hits: Awaited<ReturnType<typeof HybridSearch.query>> = [];
    try {
      hits = await HybridSearch.query({
        'collection': collection,
        'embedder': services.embedder,
        'keywordIndex': keywordIndex,
        'queryText': msg.queryText,
        'topK': topK,
        'vecStore': services.vecStore
      });
    } catch { /* default [] */ }

    const semanticHits: Protocol.SemanticHitType[] = hits.map((h) => {
      const pocket = pocketForRecordIri(h.id);
      return {
        'embeddingText': h.text,
        'id': h.id,
        'lat': pocket?.lat,
        'lng': pocket?.lng,
        'pocketId': pocket?.pocketId,
        'score': h.score
      };
    });

    ctx.postMessage({
      'hits': semanticHits,
      'queryId': msg.queryId,
      'type': 'semantic:result'
    } satisfies Protocol.SemanticResultMsgType);
  }
}

class InsightQuery {
  static async handle(msg: Protocol.InsightQueryMsgType, ctx: WorkerContextType): Promise<void> {
    const services = ActiveServices.get();
    if (services === null) {
      // The reify/embed phases haven't completed yet — pockets and the map
      // are usually already visible at this point (they populate at
      // load:complete, well before the graph index Insights queries), so a
      // caller can easily hit this window. Reported as not-ready rather than
      // a silent empty success so the UI can say so instead of showing a
      // blank table indistinguishable from "no matching rows".
      ctx.postMessage({
        'columns': [],
        'queryId': msg.queryId,
        'ready': false,
        'rows': [],
        'type': 'insight:result'
      } satisfies Protocol.InsightResultMsgType);
      return;
    }

    let columns: string[] = [];
    let rows: Protocol.InsightRowType[] = [];
    try {
      const runArgs: Parameters<typeof Insights.run>[0] = {
        'graphStore': services.graphStore,
        'preset': msg.preset
      };
      if (msg.params !== undefined) {
        runArgs.params = msg.params;
      }
      const result = await Insights.run(runArgs);
      columns = [...result.columns];
      rows = [...result.rows];
    } catch {
      // Error response: return empty columns/rows
    }

    ctx.postMessage({
      'columns': columns,
      'queryId': msg.queryId,
      'ready': true,
      'rows': rows,
      'type': 'insight:result'
    } satisfies Protocol.InsightResultMsgType);
  }
}

class QueryGraphQuery {
  static async handle(msg: Protocol.QueryGraphQueryMsgType, ctx: WorkerContextType): Promise<void> {
    const services = ActiveServices.get();
    if (services === null) {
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
        'graphStore': services.graphStore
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
    const services = ActiveServices.get();
    const result = await ComposeSparqlHandler.run({
      'graphStore': services?.graphStore ?? null,
      'query': msg.query
    });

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

class Clear {
  static async handle(_msg: Protocol.ClearMsgType, ctx: WorkerContextType): Promise<void> {
    logger.info(Log.entry({
      'component': 'worker',
      'message': 'clear received',
      'operation': 'clear'
    }));
    // Dispose all services and drop the container; the next upload creates fresh ones.
    if (activeContainer !== null) {
      await activeContainer.disposeAll();
      activeContainer = null;
    }
    activeMetrics = {};
    activeCampaignAcc = { 'campaignCellClicks': {}, 'campaignSpend': {} };
    activeSampleRecords = [];
    activePendingUploads.clear();
    lastTimelineQuery = null;
    lastDrilldownQuery = null;
    registry.clear();
    keywordIndex = new MiniSearch<{ 'id': string; 'text': string }>({
      'fields': ['text'],
      'idField': 'id',
      'storeFields': ['id', 'text']
    });
    ctx.postMessage({ 'type': 'cleared' } satisfies Protocol.ClearedMsgType);
    ctx.postMessage({ 'pockets': [], 'type': 'aggregate:delta' } satisfies Protocol.AggregateDeltaMsgType);
    if (persistenceStore !== null) {
      await WorkerPersistence.clear(persistenceStore);
    }
  }
}

class SetCap {
  static async handle(msg: Protocol.SetCapMsgType, ctx: WorkerContextType): Promise<void> {
    // Update the FIFO registry cap for Wave 2 graphio stage use.
    // On the load-only path the graph is not populated, so no SPARQL re-derive
    // is performed here. The sample ring is trimmed to the new cap instead.
    registry.setCap(Math.max(1, msg.cap));

    const newClamp = Math.max(1, msg.cap);
    while (activeSampleRecords.length > newClamp) {
      activeSampleRecords.shift();
    }

    const services = ActiveServices.get();
    if (services !== null) {
      await refreshKeywordIndex(services);
    }

    postAggregateDelta(ctx);
    postDataGaps(ctx, ConfigEntity.CONFIG_DEFAULTS.sourceEval.minBaselineSamples);
    postAnomalies(ctx);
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
  static fromConfig(config: ConfigEntity.Type, ctx: WorkerContextType): void {
    // Invalid threshold ordering would make EvaluateBucket throw; abort cleanly.
    if (!thresholdsValid(config.tierThresholds)) {
      return;
    }
    activeConfig = config;

    const updated: Protocol.GeoSegmentMetricsType[] = [];

    for (const [pocketId, bucket] of Object.entries(activeMetrics)) {
      // Recompute the full metric set from stored counters + series through the
      // shared BucketScore path. It reuses the bucket's persisted attributed
      // spend so a config-driven re-tune produces a score consistent with the
      // one first derived at ingest (identical ROAS / CPL / margin inputs).
      bucket.metrics = BucketScore.derive(bucket, {
        'signals': config.signals,
        'sourceEval': config.sourceEval,
        'tierThresholds': config.tierThresholds
      });

      updated.push(bucketToPocket(pocketId, bucket));
    }

    if (updated.length > 0) {
      ctx.postMessage({ 'pockets': updated, 'type': 'aggregate:delta' } satisfies Protocol.AggregateDeltaMsgType);
    }
    RepostStaleProjections.run(ctx);
    postDataGaps(ctx, config.sourceEval.minBaselineSamples);
    postAnomalies(ctx);
  }
}

/** Legacy narrow retune — delegates to the generalized Recalc. */
class Retune {
  static handle(msg: Protocol.RetuneMsgType, ctx: WorkerContextType): void {
    // Build a minimal config from the retune message, filling non-recalc
    // groups from defaults (they are not used by Recalc.fromConfig).
    const config: ConfigEntity.Type = {
      ...ConfigEntity.CONFIG_DEFAULTS,
      'signals': msg.signals,
      'tierThresholds': msg.thresholds
    };
    Recalc.fromConfig(config, ctx);
  }
}

class SetConfig {
  static handle(msg: Protocol.SetConfigMsgType, ctx: WorkerContextType): void {
    Recalc.fromConfig(msg.config, ctx);
  }
}

class SetLlmConfig {
  static handle(msg: Protocol.SetLlmConfigMsgType): void {
    activeLlmConfig = msg.config;
  }
}

class TripsQuery {
  static async handle(msg: Protocol.TripsQueryMsgType, ctx: WorkerContextType): Promise<void> {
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

    const sparql = `
SELECT ?clickId ?clickLat ?clickLng ?clickTime ?leadLat ?leadLng ?leadTime
WHERE {
  GRAPH <urn:leadography:graph:data> {
    ?click <urn:leadography:predicate:recordType> "click_fact" .
    ?click <urn:leadography:predicate:clickId> ?clickId .
    ?click <urn:leadography:predicate:latitude> ?clickLat .
    ?click <urn:leadography:predicate:longitude> ?clickLng .
    ?click <urn:leadography:predicate:occurredAt> ?clickTime .

    ?lead <urn:leadography:predicate:recordType> "lead_fact" .
    ?lead <urn:leadography:predicate:clickId> ?clickId .
    ?lead <urn:leadography:predicate:latitude> ?leadLat .
    ?lead <urn:leadography:predicate:longitude> ?leadLng .
    ?lead <urn:leadography:predicate:occurredAt> ?leadTime .
  }
}
LIMIT 500
`.trim();

    let result: Awaited<ReturnType<typeof services.graphStore.sparqlSelect>> | null = null;
    try {
      result = await services.graphStore.sparqlSelect(sparql);
    } catch { /* default null */ }

    const trips: Protocol.TripPathType[] = [];
    let degenerateCount = 0;
    const COORD_EPSILON = 0.001;

    if (result !== null && result.success && result.data !== null) {
      for (const binding of result.data) {
        const bm = binding.bindings;
        const clickLatV = bm['clickLat'];
        const clickLngV = bm['clickLng'];
        const clickTimeV = bm['clickTime'];
        const leadLatV = bm['leadLat'];
        const leadLngV = bm['leadLng'];
        const leadTimeV = bm['leadTime'];
        if (clickLatV === undefined || clickLngV === undefined || clickTimeV === undefined ||
            leadLatV === undefined || leadLngV === undefined || leadTimeV === undefined) {
          continue;
        }
        const fromLat = Number(clickLatV.value);
        const fromLng = Number(clickLngV.value);
        const toLat = Number(leadLatV.value);
        const toLng = Number(leadLngV.value);
        const startMs = new Date(clickTimeV.value).getTime();
        const endMs = new Date(leadTimeV.value).getTime();
        if (!Number.isFinite(fromLat) || !Number.isFinite(fromLng) ||
            !Number.isFinite(toLat) || !Number.isFinite(toLng) ||
            Number.isNaN(startMs) || Number.isNaN(endMs)) {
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

    ctx.postMessage({
      'degenerateCount': degenerateCount,
      'queryId': msg.queryId,
      'trips': trips,
      'type': 'trips:result'
    } satisfies Protocol.TripsResultMsgType);
  }
}

class TimelineQueryHandler {
  static async handle(msg: Protocol.TimelineQueryMsgType, ctx: WorkerContextType): Promise<void> {
    const services = ActiveServices.get();
    if (services === null) {
      ctx.postMessage({
        'buckets': [],
        'queryId': msg.queryId,
        'range': { 'maxMs': 0, 'minMs': 0 },
        'type': 'timeline:result'
      } satisfies Protocol.TimelineResultMsgType);
      return;
    }
    const result = await TimelineQuery.handle(services.graphStore, logger, msg.queryId, Query.graphRecordFilter(msg, services));
    ctx.postMessage(result satisfies Protocol.TimelineResultMsgType);
  }
}

class WindowedPocketsQueryHandler {
  static async handle(msg: Protocol.WindowedPocketsQueryMsgType, ctx: WorkerContextType): Promise<void> {
    const services = ActiveServices.get();
    if (services === null) {
      ctx.postMessage({
        'densities': [],
        'queryId': msg.queryId,
        'type': 'pockets:windowed:result'
      } satisfies Protocol.WindowedPocketsResultMsgType);
      return;
    }
    const result = await WindowedPocketsQuery.handle(services.graphStore, logger, msg.queryId, msg.start, msg.end);
    ctx.postMessage(result satisfies Protocol.WindowedPocketsResultMsgType);
  }
}

class GeohashLodQueryHandler {
  static async handle(msg: Protocol.GeohashLodQueryMsgType, ctx: WorkerContextType): Promise<void> {
    const services = ActiveServices.get();
    if (services === null) {
      ctx.postMessage({
        'cells': [],
        'queryId': msg.queryId,
        'type': 'pockets:geohash-lod:result'
      } satisfies Protocol.GeohashLodResultMsgType);
      return;
    }
    const result = await GeohashLodQuery.handle(services.graphStore, logger, msg.queryId, msg.precision, {
      'maxLat': msg.maxLat,
      'maxLng': msg.maxLng,
      'minLat': msg.minLat,
      'minLng': msg.minLng
    });
    ctx.postMessage(result satisfies Protocol.GeohashLodResultMsgType);
  }
}

/**
 * Re-runs and re-posts the timeline and drilldown projections when they have
 * previously been requested. `Recalc.fromConfig` and `SetCap.handle` already
 * push fresh `aggregate:delta`/`data-gaps`/`anomalies` on every tuning
 * change; Timeline and Drilldown are pull-based and would otherwise go stale
 * until the user manually re-requests them. Called at the end of both — a
 * no-op for whichever projection was never requested this session.
 */
class RepostStaleProjections {
  static run(ctx: WorkerContextType): void {
    if (lastTimelineQuery !== null) {
      const query = lastTimelineQuery;
      void QueryErrorGuard.run(ctx, query.queryId, 'timeline', () => {
        const result = TimelineQueryHandler.handle(query, ctx);
        return result;
      });
    }
    if (lastDrilldownQuery !== null) {
      const query = lastDrilldownQuery;
      void QueryErrorGuard.run(ctx, query.queryId, 'drilldown', () => {
        const result = Query.handle(query, ctx);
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
    let classification = MyrmSkillIndex.classifyLexical(msg.queryText, rankOptions);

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
          msg.queryText,
          queryVector,
          cachedVectors.vectors,
          rankOptions
        );
      } catch {
        classification = MyrmSkillIndex.classifyLexical(msg.queryText, rankOptions);
      }
    }

    ctx.postMessage({
      'capabilityNames': [...classification.capabilityNames],
      'hits': classification.hits.map((hit) => {
        return {
          'capabilityName': hit.capabilityName,
          'cosineScore': hit.cosineScore,
          'lexicalScore': hit.lexicalScore,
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

class ExperimentQuery {
  static handle(msg: Protocol.ExperimentQueryMsgType, ctx: WorkerContextType): void {
    const { analysis, params, queryId } = msg;
    let rows: Protocol.ExperimentRowType[] = [];

    if (analysis === 'holdout') {
      const pockets: HoldoutSuggester.PocketSummaryType[] = [];
      for (const [pocketId, bucket] of Object.entries(activeMetrics)) {
        pockets.push({
          'confidence': bucket.metrics.confidence,
          'pocketId': pocketId,
          'sampleSize': bucket.counters.totalCount,
          'tier': bucket.metrics.tier ?? null,
          'trafficQuality': bucket.metrics.trafficQuality
        });
      }
      rows = HoldoutSuggester.suggest(pockets);
    } else if (analysis === 'creative') {
      const dimField = (
        typeof params.dimensionField === 'string' && params.dimensionField.length > 0
          ? params.dimensionField
          : 'platform'
      ) as CreativeAngleCorrelator.DimensionFieldType;
      const sig = (
        typeof params.signal === 'string' && params.signal.length > 0
          ? params.signal
          : 'approvedLeadRate'
      ) as CreativeAngleCorrelator.CorrelationSignalType;
      const records: TrafficJoinRecord.Type[] = activeSampleRecords.flatMap((raw) => {
        const projected = TrafficJoinProjector.fromSampleRecord(raw);
        return projected !== null ? [projected] : [];
      });
      rows = CreativeAngleCorrelator.correlate({
        'dimensionField': dimField,
        'records': records,
        'signal': sig
      });
    } else {
      // landing — split sample records into before/after time-halves by index
      const mid = Math.floor(activeSampleRecords.length / 2);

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

      rows = LandingPageDiff.diff({
        'after': buildSnapshots(activeSampleRecords.slice(mid)),
        'before': buildSnapshots(activeSampleRecords.slice(0, mid))
      });
    }

    ctx.postMessage({
      'analysis': analysis,
      'queryId': queryId,
      'rows': rows,
      'type': 'experiment:result'
    } satisfies Protocol.ExperimentResultMsgType);
  }
}

class ExplainBadDataQueryHandler {
  static async handle(msg: Protocol.ExplainBadDataQueryMsgType, ctx: WorkerContextType): Promise<void> {
    const services = ActiveServices.get();
    if (services === null) {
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
      result = await RejectsQuery.run(services.graphStore, opts);
    } catch { /* default empty result */ }

    ctx.postMessage({
      'queryId': msg.queryId,
      'result': result,
      'type': 'explain-bad-data:result'
    } satisfies Protocol.ExplainBadDataResultMsgType);
  }
}

class LineageQueryHandler {
  static async handle(msg: Protocol.LineageQueryMsgType, ctx: WorkerContextType): Promise<void> {
    const services = ActiveServices.get();
    if (services === null) {
      ctx.postMessage({
        'entries': [],
        'queryId': msg.queryId,
        'type': 'lineage:result'
      } satisfies Protocol.LineageResultMsgType);
      return;
    }

    let entries: Protocol.LineageEntryType[] = [];
    try {
      entries = await LineageQuery.run(msg.entityIri, services.graphStore);
    } catch { /* default [] */ }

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
    const services = ActiveServices.get();
    if (services === null) {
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
    try {
      subgraph = await GraphQuery.handle(msg, services.graphStore, Query.graphRecordFilter(msg, services));
    } catch { /* default empty subgraph */ }

    ctx.postMessage({
      'queryId':  msg.queryId,
      'subgraph': subgraph,
      'type':     'graph:result'
    } satisfies Protocol.GraphResultMsgType);
  }
}

// ── Record-level LOD tier — individual records for the visible viewport ──────

class ViewportRecordsHandler {
  static async handle(msg: Protocol.ViewportRecordsQueryMsgType, ctx: WorkerContextType): Promise<void> {
    const services = ActiveServices.get();
    if (services === null) {
      ctx.postMessage({
        'points': [],
        'queryId': msg.queryId,
        'returned': 0,
        'total': 0,
        'type': 'records:viewport:result'
      } satisfies Protocol.ViewportRecordsResultMsgType);
      return;
    }

    const seenIris = new Set<string>();
    const points: Protocol.RecordPointType[] = [];
    try {
      for (const pocketId of msg.pocketIds) {
        const bucket = activeMetrics[pocketId];
        if (bucket === undefined) { continue; }
        const tier = bucket.metrics.tier ?? 'uncertain';
        const decoded = await GraphRecordFetch.forDimensionKey(bucket.dimensionKey, services);
        for (const { iri, record } of decoded) {
          if (seenIris.has(iri)) { continue; }
          const lat = typeof record['latitude'] === 'number' ? record['latitude'] : null;
          const lng = typeof record['longitude'] === 'number' ? record['longitude'] : null;
          if (lat === null || lng === null || !Number.isFinite(lat) || !Number.isFinite(lng)) { continue; }
          seenIris.add(iri);
          points.push({
            'campaign': typeof record['campaignId'] === 'string' ? record['campaignId'] : null,
            'id': iri,
            'lat': lat,
            'lng': lng,
            'occurredAtUtc': typeof record['occurredAtUtc'] === 'string' ? record['occurredAtUtc'] : null,
            'source': typeof record['platform'] === 'string' ? record['platform'] : null,
            'tier': tier
          });
        }
      }
    } catch { /* fall through with whatever points were collected before the throw */ }

    // Optional absolute-date-window filter over each record's own occurredAtUtc
    // (F-map date-range slider). null/undefined dateWindow leaves points
    // byte-for-byte unchanged from today — no filtering. A record whose
    // occurredAtUtc is null, or whose parse yields non-finite, is excluded
    // once a window is active — its date is unknown, so it can't honestly be
    // included in a date-filtered result.
    let filteredPoints = points;
    if (msg.dateWindow !== null && msg.dateWindow !== undefined) {
      const windowStart = msg.dateWindow.start ?? -Infinity;
      const windowEnd = msg.dateWindow.end ?? Infinity;
      filteredPoints = points.filter((point) => {
        if (point.occurredAtUtc === null) { return false; }
        const iso = new Date(point.occurredAtUtc).getTime();
        const tsMs = Number.isFinite(iso) ? iso : Number(point.occurredAtUtc);
        if (!Number.isFinite(tsMs)) { return false; }
        return tsMs >= windowStart && tsMs <= windowEnd;
      });
    }

    const windowed = ViewportRecordsCap.apply(filteredPoints);

    ctx.postMessage({
      'points': windowed.points,
      'queryId': msg.queryId,
      'returned': windowed.returned,
      'total': windowed.total,
      'type': 'records:viewport:result'
    } satisfies Protocol.ViewportRecordsResultMsgType);
  }
}

// ── Campaign-association arcs ────────────────────────────────────────────────

class ArcAssociationsHandler {
  /**
   * Builds pocket-pair association arcs from `activeCampaignAcc.campaignCellClicks`
   * — the cross-upload accumulator that already maps each pocket (bucket key)
   * to the click count it contributed per campaignId (F-LIVE-1). Two pockets
   * that both received clicks for the same campaign are joined by an arc
   * weighted by the shared click volume (`min` of the two pockets' click
   * counts for that campaign, summed across every shared campaign) — the
   * strongest cross-pocket join already computed by the pipeline, requiring
   * no new graph traversal.
   */
  static handle(msg: Protocol.ArcAssociationsQueryMsgType, ctx: WorkerContextType): void {
    let associations: Protocol.ArcAssociationType[] = [];
    try {
      const pocketClicksByCampaign = new Map<string, Map<string, number>>();
      for (const [pocketId, clicksByCampaign] of Object.entries(activeCampaignAcc.campaignCellClicks)) {
        for (const [campaignId, clicks] of Object.entries(clicksByCampaign)) {
          if (clicks <= 0) { continue; }
          let pocketClicks = pocketClicksByCampaign.get(campaignId);
          if (pocketClicks === undefined) {
            pocketClicks = new Map<string, number>();
            pocketClicksByCampaign.set(campaignId, pocketClicks);
          }
          pocketClicks.set(pocketId, clicks);
        }
      }

      const weightByPair = new Map<string, { 'aPocketId': string; 'bPocketId': string; 'weight': number }>();
      for (const pocketClicks of pocketClicksByCampaign.values()) {
        const entries = [...pocketClicks.entries()];
        for (let i = 0; i < entries.length; i++) {
          for (let j = i + 1; j < entries.length; j++) {
            const a = entries[i];
            const b = entries[j];
            if (a === undefined || b === undefined) { continue; }
            const [aPocketId, aClicks] = a;
            const [bPocketId, bClicks] = b;
            const pairKey = aPocketId < bPocketId ? `${aPocketId} ${bPocketId}` : `${bPocketId} ${aPocketId}`;
            const orderedA = aPocketId < bPocketId ? aPocketId : bPocketId;
            const orderedB = aPocketId < bPocketId ? bPocketId : aPocketId;
            const addedWeight = Math.min(aClicks, bClicks);
            const existing = weightByPair.get(pairKey);
            if (existing === undefined) {
              weightByPair.set(pairKey, { 'aPocketId': orderedA, 'bPocketId': orderedB, 'weight': addedWeight });
            } else {
              existing.weight += addedWeight;
            }
          }
        }
      }

      associations = [...weightByPair.values()];
    } catch { /* default [] */ }

    ctx.postMessage({
      'associations': associations,
      'queryId': msg.queryId,
      'type': 'arcs:associations:result'
    } satisfies Protocol.ArcAssociationsResultMsgType);
  }
}

// ── Boot hydration ────────────────────────────────────────────────────────────

class Hydrate {
  static async boot(ctx: typeof workerContext): Promise<void> {
    persistenceStore = await PersistenceStoreBoot.open();
    const result = await WorkerPersistence.hydrate(persistenceStore);
    if (result === null) {
      return;
    }
    logger.info(Log.entry({
      'component': 'worker',
      'message': 'hydrating persisted state',
      'operation': 'hydrate'
    }));
    // Restore fold accumulator.
    activeMetrics = result.metrics;
    // Restore graph + vec when there is content in the snapshot. Wrapped in
    // try/catch: a failure here (e.g. the embedder's WASM load) used to abort
    // Hydrate.boot before it ever reached postAggregateDelta below, leaving a
    // returning user's map/graph/pockets silently empty with no error and no
    // fold-derived data even restored — the one durable signal (activeMetrics,
    // set above) is preserved and posted regardless of what happens here.
    if (result.graphNQuads.length > 0) {
      try {
        activeContainer ??= new ServiceContainer({ 'forBrowser': IS_BROWSER, 'logger': logger });
        await activeContainer.prepareLoad();
        await activeContainer.prepareReify();
        // Load N-Quads into graph store.
        const graphStore = activeContainer.graphStoreInstance();
        if (graphStore !== null) {
          await graphStore.loadNQuads(result.graphNQuads);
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
        }
        // The UI's `stage.phase` only ever reaches 'ready' via an `embed:complete`
        // message (see EMBED_COMPLETE in AppMachine.ts) — a message a fresh
        // upload posts at the end of its pipeline, but hydration-only boot
        // (a returning user with no new upload this session) never did. Without
        // this, `stage.phase` stayed 'idle' forever for such a session: the
        // GraphExplorer full-fidelity load (gated on phase === 'ready') never
        // fired, and the "Index ready — ask and insights enabled" status never
        // appeared, even though the graph and vector stores were genuinely
        // queryable right now.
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
        keywordIndex = MiniSearch.loadJSON<{ 'id': string; 'text': string }>(result.keywordJson, {
          'fields': ['text'],
          'idField': 'id',
          'storeFields': ['id', 'text']
        });
      } catch { /* ignore corrupt index — start fresh */ }
    }
    // Re-post the aggregate so the UI reflects persisted state immediately.
    postAggregateDelta(ctx);
    postDataGaps(ctx, ConfigEntity.CONFIG_DEFAULTS.sourceEval.minBaselineSamples);
    postAnomalies(ctx);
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
