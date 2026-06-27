/**
 * Protocol — typed worker↔UI message protocol (RT-3).
 *
 * Worker → UI: progress | aggregate:delta | reject:row | query:result |
 *              semantic:result | insight:result | insight:catalog | cleared |
 *              reify:progress | reify:complete | embed:progress | embed:complete
 * UI → Worker: upload | remap | query | retune | semantic:query |
 *              insight:query | insight:list | clear | set-cap
 *
 * Protocol.GeoSegmentMetricsType is the pocket/cell shape shared between the
 * W3-5 segment-fold node and the aggregateStore / map layers (GRAPH-STORE §1).
 *
 * Wave 2 additions:
 *   - DrilldownGroupNodeType: serialisable GroupNode tree for the drilldown panel.
 *   - DrilldownPayloadType.groupRoot: the HierarchicalGrouper tree for the pocket.
 *   - QueryMsgType.groupBy: runtime property-priority override for drilldown.
 *   - InsightQueryMsgType / InsightResultMsgType: run a named SPARQL preset.
 *   - InsightListMsgType / InsightCatalogMsgType: fetch the preset catalog.
 *   - ClearMsgType / ClearedMsgType: wipe graph + fold + vectors.
 *   - SetCapMsgType: change the FIFO eviction cap at runtime.
 *
 * Wave 3 additions:
 *   - ReifyProgressMsgType / ReifyCompleteMsgType: reify stage progress + completion.
 *   - EmbedProgressMsgType / EmbedCompleteMsgType: embed stage progress + completion.
 *
 * Wave 4 additions:
 *   - PreparePhaseMsgType: per-phase DI construction start/done events.
 *     Emitted by the worker before each phase's prepare step so the FE can
 *     render a loader per prepare stage.
 *
 * @module
 */

export namespace Protocol {

  /** The four Leadography scoring tiers. Matches scoreBandTier output. */
  export type LeadTierType = 'poison' | 'scale' | 'uncertain' | 'watchlist';

  /** How a geo coordinate was produced. */
  export type GeoKindType = 'derived' | 'inferred' | 'provided';

  /**
   * GeoSegmentMetrics — the O(1) fold accumulator for a geo × daypart ×
   * source × device × page × offer pocket. Drives map layers and counters.
   * Carries back-reference IRIs for on-demand evidence queries (GRAPH-STORE §1).
   */
  export type GeoSegmentMetricsType = {
    'count': number;
    'daypart': null | string;
    'device': null | string;
    'geoKind': GeoKindType;
    'h3Cell': string;
    'lat': number;
    'lng': number;
    'offer': null | string;
    'page': null | string;
    'pocketId': string;
    'sampleIris': string[];
    'score': number;
    'source': null | string;
    'tier': LeadTierType;
  };

  /** Tier threshold floors — operator-tunable via the tuning store. */
  export type TierThresholdsType = {
    'poisonFloor': number;
    'scaleFloor': number;
    'watchFloor': number;
  };

  /** Per-dimension scoring weights — operator-tunable. */
  export type DimensionWeightsType = {
    'device': number;
    'geo': number;
    'offer': number;
    'page': number;
    'source': number;
    'time': number;
  };

  /** Per-upload ingest progress snapshot emitted by the worker. */
  export type IngestProgressType = {
    'acceptedCount': number;
    'rejectCount': number;
    'rowsProcessed': number;
    'throughputRps': number;
    'uploadId': string;
  };

  /** A captured bad row with its rejection reason. */
  export type RejectedRowType = {
    'raw': Record<string, unknown>;
    'reason': string;
    'rowIndex': number;
    'uploadId': string;
  };

  /** Evidence block for a selected pocket (cold-path query result). */
  export type EvidencePayloadType = {
    'confidence': number;
    'inputs': Record<string, unknown>;
    'lat': number;
    'lng': number;
    'pocketId': string;
    'sampleSize': number;
    'thresholdCrossed': string;
    'tier': LeadTierType;
  };

  /**
   * Serialisable node in the HierarchicalGrouper tree returned for a drilldown
   * query. `value` is always a plain string (ranges are JSON.stringify'd).
   * `recordCount` is the total leaf records under this node's subtree.
   */
  export type DrilldownGroupNodeType = {
    'grouped': DrilldownGroupNodeType[] | null;
    'property': null | string;
    'recordCount': number;
    'value': null | string;
  };

  /** Drilldown payload: sample IRIs, counters, and hierarchical group tree. */
  export type DrilldownPayloadType = {
    'counters': {
      'approvedCount': number;
      'clickCount': number;
      'leadCount': number;
      'postbackCount': number;
      'rejectedCount': number;
      'spend': number;
      'totalCount': number;
    };
    /** Root of the HierarchicalGrouper tree; null when no records are available. */
    'groupRoot': DrilldownGroupNodeType | null;
    'pocketId': string;
    'sampleIris': string[];
  };

  /**
   * Summary of a named insight preset — id, label, description, and
   * configurable params. Returned in the `insight:catalog` message.
   */
  export type PresetSummaryType = {
    'description': string;
    'id': string;
    'label': string;
    'params': {
      'default'?: number | string;
      'label': string;
      'name': string;
    }[];
  };

  /** Typed row from an insight preset query (numeric for XSD numerics, string otherwise). */
  export type InsightRowType = Record<string, null | number | string>;

  /** A single hit from a semantic (dense + keyword) search. */
  export type SemanticHitType = {
    /** Embedding text stored with the vector item; absent when not stored. */
    'embeddingText': string | undefined;
    /** Vector store item id (record IRI). */
    'id': string;
    /** Fused RRF score from the dense + keyword arms. */
    'score': number;
  };

  // ── Worker → UI messages ──────────────────────────────────────────────────

  export type IngestProgressMsgType = {
    'kind': 'ingest:progress';
    'progress': IngestProgressType;
  };

  /**
   * Emitted by the worker during the load stage to report processed row count.
   * Posted once when the `runIngest` call returns (single snapshot for Wave 1;
   * Wave 3 may upgrade to streaming tick).
   */
  export type LoadProgressMsgType = {
    'kind': 'load:progress';
    /** Number of rows processed (accepted + rejected) in this upload. */
    'processed': number;
    /** Total rows in the source file, when known; absent when unavailable. */
    'total'?: number;
  };

  /**
   * Emitted by the worker when the load stage completes for an upload.
   * Signals the UI that the fold accumulator and sample ring are stable and
   * the deferred reify/embed stage may begin (Wave 2).
   */
  export type LoadCompleteMsgType = {
    'kind': 'load:complete';
    /** Total records accepted into the fold accumulator. */
    'recordCount': number;
    /** Number of entries in the capped sample ring after this upload. */
    'sampleCount': number;
  };

  export type EmbedCompleteMsgType = {
    'kind': 'embed:complete';
    'vectorCount': number;
  };

  export type EmbedProgressMsgType = {
    'kind': 'embed:progress';
    'processed': number;
    'total': number;
  };

  export type ReifyCompleteMsgType = {
    'entityCount': number;
    'kind': 'reify:complete';
    'quadCount': number;
  };

  export type ReifyProgressMsgType = {
    'kind': 'reify:progress';
    'processed': number;
    'total': number;
  };

  /** Batched pocket deltas — ~10–20 Hz; store patches in-place. */
  export type AggregateDeltaMsgType = {
    'kind': 'aggregate:delta';
    'pockets': GeoSegmentMetricsType[];
  };

  export type RejectRowMsgType = {
    'kind': 'reject:row';
    'row': RejectedRowType;
  };

  export type QueryResultMsgType = {
    'kind': 'query:result';
    'payload': DrilldownPayloadType | EvidencePayloadType | null;
    'queryId': string;
  };

  /** Ranked semantic-search results returned for an `ask` query. */
  export type SemanticResultMsgType = {
    'hits': SemanticHitType[];
    'kind': 'semantic:result';
    'queryId': string;
  };

  /** Result of a named insight preset query (columns + typed rows). */
  export type InsightResultMsgType = {
    'columns': string[];
    'kind': 'insight:result';
    'queryId': string;
    'rows': InsightRowType[];
  };

  /** Preset catalog — summary metadata for all built-in insight presets. */
  export type InsightCatalogMsgType = {
    'kind': 'insight:catalog';
    'presets': PresetSummaryType[];
    'queryId': string;
  };

  /**
   * Emitted after a `clear` message completes. The UI should reset all
   * pocket/fold state when it receives this.
   */
  export type ClearedMsgType = {
    'kind': 'cleared';
  };

  /**
   * Emitted by the worker before each phase's DI construction step so the
   * FE can render a loader per prepare stage. The `status: 'start'` event
   * fires just before construction begins; `status: 'done'` fires when the
   * phase is ready and execution continues into the work step.
   */
  export type PreparePhaseMsgType = {
    'kind': 'prepare:phase';
    'phase': 'embed' | 'load' | 'reify';
    'status': 'done' | 'start';
  };

  export type WorkerToUiMsgType =
    | AggregateDeltaMsgType
    | ClearedMsgType
    | EmbedCompleteMsgType
    | EmbedProgressMsgType
    | IngestProgressMsgType
    | InsightCatalogMsgType
    | InsightResultMsgType
    | LoadCompleteMsgType
    | LoadProgressMsgType
    | PreparePhaseMsgType
    | QueryResultMsgType
    | ReifyCompleteMsgType
    | ReifyProgressMsgType
    | RejectRowMsgType
    | SemanticResultMsgType;

  // ── UI → Worker messages ────────────────────────────────────────────────

  export type UploadMsgType = {
    'file': File;
    'kind': 'upload';
    'uploadId': string;
  };

  export type RemapMsgType = {
    'kind': 'remap';
    'mapping': Record<string, string>;
    'uploadId': string;
  };

  /**
   * Pocket-specific evidence or drilldown query.
   *
   * When `type === 'drilldown'`, the optional `groupBy` array overrides the
   * default property-priority order used by `HierarchicalGrouper`. If absent,
   * the worker uses `['platform', 'campaignId', 'offerId', 'device']`.
   */
  export type QueryMsgType = {
    /**
     * Property-priority order for the HierarchicalGrouper when type is
     * 'drilldown'. Absent → default order.
     */
    'groupBy'?: string[];
    'kind': 'query';
    'pocketId': string;
    'queryId': string;
    'type': 'drilldown' | 'evidence' | 'provenance';
  };

  /**
   * Semantic (ask-your-data) query — runs dense + keyword hybrid search
   * over the populated vector index and returns ranked record IRIs.
   */
  export type SemanticQueryMsgType = {
    'kind': 'semantic:query';
    'queryId': string;
    /** Natural-language question text. */
    'queryText': string;
    /** Number of results to return. Defaults to 10 when absent. */
    'topK'?: number;
  };

  export type RetuneMsgType = {
    'kind': 'retune';
    'thresholds': TierThresholdsType;
    'weights': DimensionWeightsType;
  };

  /** Run a named insight preset against the data graph and return rows. */
  export type InsightQueryMsgType = {
    'kind': 'insight:query';
    /** Optional param overrides merged with preset defaults. */
    'params'?: Record<string, number | string>;
    /** Preset `id` from the catalog (e.g. `'rotten-publishers'`). */
    'preset': string;
    'queryId': string;
  };

  /**
   * Request the full preset catalog so the UI can populate an insight picker.
   * The worker responds with an `insight:catalog` message.
   */
  export type InsightListMsgType = {
    'kind': 'insight:list';
    'queryId': string;
  };

  /**
   * Wipe the graph, vector store, keyword index, fold accumulator, and record
   * registry. The worker responds with a `cleared` message followed by an
   * empty `aggregate:delta`.
   */
  export type ClearMsgType = {
    'kind': 'clear';
  };

  /**
   * Update the FIFO eviction cap at runtime. If the current record count
   * exceeds the new cap, the worker immediately evicts the oldest records
   * and re-derives the fold, then posts an updated `aggregate:delta`.
   */
  export type SetCapMsgType = {
    /** New eviction cap (minimum 1). */
    'cap': number;
    'kind': 'set-cap';
  };

  export type UiToWorkerMsgType =
    | ClearMsgType
    | InsightListMsgType
    | InsightQueryMsgType
    | QueryMsgType
    | RemapMsgType
    | RetuneMsgType
    | SemanticQueryMsgType
    | SetCapMsgType
    | UploadMsgType;

}
