/**
 * Protocol — typed worker↔UI message protocol (RT-3).
 *
 * Worker → UI: progress | aggregate:delta | reject:row | query:result |
 *              semantic:result | insight:result | insight:catalog | cleared |
 *              reify:progress | reify:complete | embed:progress | pipeline:ready | embed:complete
 * UI → Worker: upload | remap | query | retune | semantic:query |
 *              insight:query | insight:list | clear | set-cap
 *
 * Protocol.GeoSegmentMetricsType is the pocket/cell shape shared between the
 * W3-5 segment-fold node and the aggregateStore / map layers (GRAPH-STORE §1).
 *
 * Wave 2 additions:
 *   - DrilldownGroupNodeType: serialisable GroupNode tree for the drilldown panel.
 *   - DrilldownPayloadType.groupRoot: the DrillDown tree for the active scope.
 *   - DrilldownQueryMsgType.drilldownConfig: the complete DrillDown config that drives a drilldown.
 *   - InsightQueryMsgType / InsightResultMsgType: run a named SPARQL preset.
 *   - InsightListMsgType / InsightCatalogMsgType: fetch the preset catalog.
 *   - ClearMsgType / ClearedMsgType: wipe graph + fold + vectors.
 *   - SetCapMsgType: change the FIFO eviction cap at runtime.
 *
 * Wave 3 additions:
 *   - ReifyProgressMsgType / ReifyCompleteMsgType: reify stage progress + completion.
   *   - EmbedProgressMsgType / EmbedCompleteMsgType: embed stage progress + completion.
   *   - PipelineReadyMsgType: graph/vector query surfaces are usable even if
   *     deferred cross-upload reattribution is still posting trailing deltas.
 *
 * Wave 4 additions:
 *   - PreparePhaseMsgType: per-phase DI construction start/done events.
 *     Emitted by the worker before each phase's prepare step so the FE can
 *     render a loader per prepare stage.
 *
 * Wave 5 additions (FE-5a):
 *   - SourceDetectedMsgType: sample-detect result before full ingest.
 *   - ConfirmSourceMsgType: UI→Worker confirmation/override for paused uploads.
 *
 * Myrm session graph additions:
 *   - MyrmSaveTurnMsgType: save a single turn to the named myrm session graph.
 *   - MyrmLoadContextMsgType / MyrmContextMsgType: load all stored turns.
 *   - MyrmClearContextMsgType: wipe the myrm session graph.
 *
 * Record-level LOD + campaign-association arc additions:
 *   - ViewportRecordsQueryMsgType / ViewportRecordsResultMsgType: individual
 *     record points for the pockets currently visible at high zoom, windowed
 *     and cap-honest.
 *   - ArcAssociationsQueryMsgType / ArcAssociationsResultMsgType: pocket-pair
 *     campaign-association weights driving the map's arc layer.
 *
 * @module
 */

import type { Anomaly } from '../../alerts/Anomaly.js';
import type { GeoSegmentMetrics } from '../../dags/state/GeoSegmentMetrics.js';
import type { DrillDownConfig } from '../../drilldown/schema/DrillDownConfig.js';
import type { GroupNodeValueType, PropertyInfoType } from '../../drilldown/types/index.js';
import type { LlmWorkerConfigType } from '../../llm/providers/ProviderId.js';
import type { MyrmTurnType } from '../../myrm/MyrmTurn.js';
import type { DataGap } from '../../schemas/analysis/DataGap.js';
import type { ConfigEntity } from '../../schemas/config/ConfigEntity.js';
import { MapRenderContext } from '../../interfaces/MapRenderContext.js';
import { MapViewportGeometry } from '../../interfaces/MapViewportGeometry.js';

export namespace Protocol {

  export type MapRenderContextType = ReturnType<typeof MapRenderContext.create>;
  export type MapQueryContextType = ReturnType<typeof MapRenderContext.queryContextOf>;
  export type MapViewportGeometryType = ReturnType<typeof MapViewportGeometry.fromViewState>;

  /** The four Leadography scoring tiers. Matches scoreBandTier output. */
  export type LeadTierType = 'poison' | 'scale' | 'uncertain' | 'watchlist';

  /** How a geo coordinate was produced. 'none' means no geo is resolvable. */
  export type GeoType = 'derived' | 'inferred' | 'none' | 'provided';

  /** Operator action class derived from pocket-level money and quality signals. */
  export type ProfitActionKindType = 'cut' | 'investigate' | 'negotiate' | 'scale' | 'test';

  /** Dollar-impact interpretation for a profit action. */
  export type ProfitImpactKindType = 'gain' | 'recover' | 'resolve' | 'save';

  /** Risk band for acting on a profit recommendation. */
  export type ProfitRiskType = 'high' | 'low' | 'medium';

  /** Compact money metrics projected with each pocket for action ranking and export. */
  export type ProfitMetricsType = {
    'approvedLeadRate': number | null;
    'complaintRate': number;
    'confidence': number;
    'cpl': number | null;
    'duplicateRate': number;
    'margin': number | null;
    'payout': number;
    'rejectionRate': number;
    'revenue': number;
    'revenuePerLead': number | null;
    'spend': number;
    'suppressionRate': number;
    'truthGapRate': number;
  };

  /** Profit action derived from the existing scoring, counters, and graph fold. */
  export type ProfitActionType = {
    'action': ProfitActionKindType;
    'confidence': number;
    'expectedImpact': number;
    'impactKind': ProfitImpactKindType;
    'reason': string;
    'risk': ProfitRiskType;
  };

  /** Related pocket produced by graph-adjacent or vector-similar profit discovery. */
  export type ProfitDiscoveryPeerType = {
    'action': ProfitActionKindType;
    'expectedImpact': number;
    'graphPath': string;
    'pocketId': string;
    'reason': string;
    'score': number;
    'sharedDimensions': string[];
  };

  /** Additive graph/vector discovery summary attached to a pocket recommendation. */
  export type ProfitDiscoveryType = {
    'contaminationRadius': ProfitDiscoveryPeerType[];
    'poisonLookalikes': ProfitDiscoveryPeerType[];
    'scaleLookalikes': ProfitDiscoveryPeerType[];
  };

  /** Source row locator attached to a bounded pocket sample for operational evidence packets. */
  export type SourceRowEvidenceType = {
    'sourceFileId': string;
    'sourceRowNumber': number;
  };

  /**
   * GeoSegmentMetrics — the O(1) fold accumulator for a geo × daypart ×
   * source × device × page × offer pocket. Drives map layers and counters.
   * Carries back-reference IRIs for on-demand evidence queries (GRAPH-STORE §1).
   */
  export type GeoSegmentMetricsType = {
    /** Bounded campaign IDs associated with the pocket through the campaign association graph. */
    'campaignIds': string[];
    'count': number;
    /** ISO 3166-1 alpha-2 country code from geo enrichment; 'ZZ' when unresolved. */
    'country': string;
    'daypart': null | string;
    'device': null | string;
    'geoType': GeoType;
    'geohashCell': string;
    'lat': number;
    'lng': number;
    'offer': null | string;
    'page': null | string;
    'pocketId': string;
    /** Derived money-action recommendation. Consumers derive a fallback when partial projections omit it. */
    'profitAction'?: ProfitActionType;
    /** Graph/vector profit discovery over peer pockets. */
    'profitDiscovery'?: ProfitDiscoveryType;
    /** Derived money metrics used by the profit action and exported evidence rows. */
    'profitMetrics'?: ProfitMetricsType;
    'sampleIris': string[];
    'score': number;
    'source': null | string;
    /** Bounded source row locators backing `sampleIris` and packet exports. */
    'sourceRows': SourceRowEvidenceType[];
    'tier': LeadTierType;
  };

  /** Tier threshold floors — operator-tunable via the tuning store. */
  export type TierThresholdsType = {
    'poisonFloor': number;
    'scaleFloor': number;
    'watchFloor': number;
  };

  /** Per-upload ingest progress snapshot emitted by the worker. */
  export type IngestProgressType = {
    'acceptedCount': number;
    /** Retry/degrade telemetry for the ingest pipeline's LLM fallback path. */
    'llm'?: {
      'degradedCount': number;
      'retryCount': number;
    };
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
  export type EvidenceTruthDeltaType = {
    'approvedPostbacks': number;
    'clicks': number;
    'complaints': number;
    'crmDuplicates': number;
    'crmValidContacts': number;
    'leads': number;
    'margin': number | null;
    'netRevenue': number;
    'payout': number;
    'platformReportedConversions': number;
    'postbacks': number;
    'rejectedPostbacks': number;
    'spend': number;
    'truthGap': number;
    'truthGapRate': number;
    'unsubscribes': number;
  };

  export type EvidencePayloadType = {
    /** Bounded campaign IDs associated with this evidence pocket. */
    'campaignIds': string[];
    'confidence': number;
    /** Count of owl:sameAs co-references found for the pocket's representative record. */
    'duplicateCount': number;
    'inputs': Record<string, unknown>;
    'lat': number;
    'lng': number;
    'pocketId': string;
    /** Derived profit action attached to the pocket projection when available. */
    'profitAction': ProfitActionType | null;
    /** Graph/vector discovery attached to the pocket projection when available. */
    'profitDiscovery': ProfitDiscoveryType | null;
    /** Derived pocket money metrics attached to the pocket projection when available. */
    'profitMetrics': ProfitMetricsType | null;
    'sampleIris': string[];
    'sampleSize': number;
    'sourceRows': SourceRowEvidenceType[];
    'thresholdCrossed': string;
    'tier': LeadTierType;
    'truthDelta': EvidenceTruthDeltaType;
  };

  /**
   * Additive counter set shared by the pocket-level drilldown payload and
   * every node in the drilldown tree — click/lead/postback/approve/reject/
   * spend/revenue totals for the records under that scope.
   */
  export type DrilldownCountersType = {
    'approvedCount': number;
    'clickCount': number;
    'leadCount': number;
    'postbackCount': number;
    'rejectedCount': number;
    'revenue': number;
    'spend': number;
    'totalCount': number;
  };

  /**
   * Serialisable node in the DrillDown tree returned for a drilldown query.
   * `value` is a human-readable string label. `richValue` carries the structured
   * group value for type-aware panel rendering (date range, CIDR, numeric range,
   * semver, sequential, or alphabetic). `recordCount` is the total leaf records
   * under this node's subtree. `counters` is the same subtree's records
   * classified and summed bottom-up, so CPL/spend/approved-rate/margin are
   * computable at every level of the tree, not just the pocket-level aggregate.
   */
  export type DrilldownGroupNodeType = {
    'counters': DrilldownCountersType;
    'grouped': DrilldownGroupNodeType[] | null;
    'property': null | string;
    'recordCount': number;
    /** Type-aware group value; use drilldown typeguards to narrow and format. */
    'richValue'?: GroupNodeValueType | null;
    'signals'?: DrilldownSignalMetricsType | null;
    'value': null | string;
  };

  export type DrilldownSignalMetricsType = {
    'confidence': number | null;
    'sampleSize': number;
    'signals': GeoSegmentMetrics.SignalsBreakdownType | null;
    'tier': LeadTierType | null;
    'trafficQuality': number | null;
  };

  export type DrilldownProjectionScopeType = {
    'field': string;
    'panel': 'anomalies' | 'data-gaps' | 'experiments' | 'insights' | 'pockets' | 'rejects';
    'values': string[];
  };

  export type DrilldownFilterScopeType = {
    'country': string[] | null;
    'device': string[] | null;
    'geo': string[] | null;
    'kind': 'filters';
    'projection': DrilldownProjectionScopeType | null;
    'source': string[] | null;
    'tier': LeadTierType[] | null;
  };

  export type DrilldownPocketSetScopeType = {
    'country': string[] | null;
    'device': string[] | null;
    'geo': string[] | null;
    'kind': 'pockets';
    'pocketIds': string[];
    'projection': DrilldownProjectionScopeType | null;
    'source': string[] | null;
    'tier': LeadTierType[] | null;
  };

  export type DrilldownPocketScopeType = {
    'kind': 'pocket';
    'pocketId': string;
    'projection'?: DrilldownProjectionScopeType | null;
  };

  export type DrilldownScopeType =
    | DrilldownFilterScopeType
    | DrilldownPocketSetScopeType
    | DrilldownPocketScopeType;

  export type DrilldownPropertyValueOptionType = {
    'count': number;
    'value': string;
  };

  export type DrilldownPropertyType = Pick<PropertyInfoType, 'bounds' | 'cardinality' | 'coverage' | 'name' | 'nullCount' | 'type'> & {
    'valueOptions'?: DrilldownPropertyValueOptionType[];
  };

  export type DrilldownDiscoveryType = {
    'availableProperties': DrilldownPropertyType[];
    'recommendedGrouping': string[];
    'selectedGrouping': string[];
    'totalRecords': number;
  };

  /** Drilldown payload: scope, discovered fields, sample IRIs, counters, and hierarchical group tree. */
  export type DrilldownPayloadType = {
    'counters': DrilldownCountersType;
    'discovery': DrilldownDiscoveryType;
    /** Root of the DrillDown tree; null when no records are available. */
    'groupRoot': DrilldownGroupNodeType | null;
    /**
     * Number of this scope's records actually found in the graph and fed
     * into `groupRoot` — distinct from `counters.totalCount` (the scope's
     * full, uncapped record count from the fold accumulator). The two only
     * diverge when the session's retention cap evicted some of this scope's
     * records before they were ever reified (F-U-11) — the panel uses this
     * to render an honest "Showing N of M records" state instead of a false
     * "No records in this scope" claim.
     */
    'retainedCount': number;
    'sampleIris': string[];
    'scope': DrilldownScopeType;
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
    /** Resolved coordinate of the pocket this hit's record belongs to; undefined when unresolvable. */
    'lat': number | undefined;
    'lng': number | undefined;
    /** Pocket the hit's record IRI was sampled into, when resolvable; undefined otherwise. */
    'pocketId': string | undefined;
    /** Fused RRF score from the dense + keyword arms. */
    'score': number;
  };

  /** A map point projected from a drilldown or timeline record. */
  export type MapPointType = {
    'lat': number;
    'lng': number;
    'magnitude': number | undefined;
    'tier': LeadTierType | undefined;
  };

  /** A centroid within a timeline time bucket. */
  export type TimelineCentroidType = {
    'lat': number;
    'lng': number;
    'magnitude': number;
    'pocketId': string;
    'tier': LeadTierType;
  };

  /** A single time bucket in a timeline result. */
  export type TimelineBucketType = {
    'centroids': TimelineCentroidType[];
    'tMs': number;
  };

  /**
   * A single geohash-3 density cell within a `pockets:windowed` result.
   * Count-only — no tier, no revenue. Reconstructing a scored pocket for an
   * arbitrary absolute-date sub-window would require re-running the whole
   * per-record scoring pipeline, which is out of scope for this query.
   */
  export type WindowedPocketDensityType = {
    'cellId': string;
    'count': number;
    'lat': number;
    'lng': number;
  };

  /**
   * A single geohash cell within a `pockets:geohash-lod` result — count +
   * centroid, aggregated at a caller-specified geohash precision, filtered to
   * cells whose centroid falls within the requesting viewport's bounding box.
   */
  export type GeohashLodCellType = {
    'cellId': string;
    'count': number;
    'lat': number;
    'lng': number;
  };

  /** Per-column schema mapping proposal item. */
  export type SchemaMappingColumnType = {
    'column': string;
    'confidence': number | null;
    'predicateIRI': string | null;
  };

  /**
   * A single individual ingested record, projected for the record-level LOD
   * tier (rendered once the map zooms past `RECORD_LOD_ZOOM_THRESHOLD` in
   * LeadoMap.tsx). `tier` is the owning pocket's banded tier — a record has
   * no tier of its own, only the fold bucket it belongs to does. `campaign`
   * and `source` are the record's own `campaignId`/`platform` fields, decoded
   * straight from the graph; either may be null when the source row never
   * carried that value.
   */
  export type RecordPointType = {
    'campaign': string | null;
    'id': string;
    'lat': number;
    'lng': number;
    'occurredAtUtc': string | null;
    'source': string | null;
    'tier': LeadTierType;
  };

  /**
   * One pocket-pair campaign-association arc — two pockets that received
   * click traffic from at least one shared `campaignId`, weighted by the
   * shared click volume (`min` of each pocket's click count for that
   * campaign, summed across every shared campaign). Drives the map's arc
   * layer (F-map-lod-2) in place of the prior pure spatial-proximity arcs.
   */
  export type ArcAssociationType = {
    'aPocketId': string;
    'bPocketId': string;
    'weight': number;
  };

  /** Bounded arc-query disclosure for rendered, omitted, and capped association candidates. */
  export type ArcAssociationSummaryType = {
    'candidateCount': number;
    'maxAssociations': number;
    'maxPairsPerCampaign': number;
    'maxPocketsPerCampaign': number;
    'omittedCandidateCount': number;
    'returned': number;
    'truncatedCampaignCount': number;
  };

  // ── Worker → UI messages ──────────────────────────────────────────────────

  export type IngestProgressMsgType = {
    'progress': IngestProgressType;
    'type': 'ingest:progress';
  };

  /**
   * Emitted by the worker during the load stage to report processed row count.
   * Posted once when the `runIngest` call returns (single snapshot for Wave 1;
   * Wave 3 may upgrade to streaming tick).
   */
  export type LoadProgressMsgType = {
    /** Number of rows processed (accepted + rejected) in this upload. */
    'processed': number;
    /** Total rows in the source file, when known; absent when unavailable. */
    'total'?: number;
    'type': 'load:progress';
  };

  /**
   * Emitted by the worker when the load stage completes for an upload.
   * Signals the UI that the fold accumulator and sample ring are stable and
   * the deferred reify/embed stage may begin (Wave 2).
   */
  export type LoadCompleteMsgType = {
    /** Absolute occurredAt window discovered while loading this upload. */
    'dateWindow': { 'end': number | null; 'start': number | null } | null;
    /** Total records accepted into the fold accumulator. */
    'recordCount': number;
    /** Number of entries in the capped sample ring after this upload. */
    'sampleCount': number;
    'type': 'load:complete';
  };

  export type EmbedCompleteMsgType = {
    'type': 'embed:complete';
    'vectorCount': number;
  };

  /**
   * Emitted once reify/embed/coref have committed their shared graph/vector
   * state and query surfaces are ready for use. Deferred pocket
   * reattribution may still post later `aggregate:delta` / `data:gap` /
   * `anomalies:detected` updates before or after `embed:complete`.
   */
  export type PipelineReadyMsgType = {
    'type': 'pipeline:ready';
    'vectorCount': number;
  };

  export type EmbedProgressMsgType = {
    'processed': number;
    'total': number;
    'type': 'embed:progress';
  };

  export type ReifyCompleteMsgType = {
    'entityCount': number;
    'quadCount': number;
    'type': 'reify:complete';
  };

  export type ReifyProgressMsgType = {
    'processed': number;
    'total': number;
    'type': 'reify:progress';
  };

  /** Batched pocket deltas — ~10–20 Hz; store patches in-place. */
  export type AggregateDeltaMsgType = {
    'pockets': GeoSegmentMetricsType[];
    'type': 'aggregate:delta';
  };

  /** Batched reject rows — accumulated worker-side and flushed as one message. */
  export type RejectRowMsgType = {
    'rows': RejectedRowType[];
    'type': 'reject:row';
  };

  /**
   * Emitted when an ingest pipeline stage (load/reify/embed/coref/persist)
   * throws. The UI surfaces this visibly instead of hanging on a stalled
   * progress indicator with no explanation.
   */
  export type IngestErrorMsgType = {
    'message': string;
    'stage': 'coref' | 'embed' | 'load' | 'persist' | 'reify';
    'type': 'ingest:error';
    'uploadId': string;
  };

  export type QueryResultMsgType = {
    'payload': DrilldownPayloadType | EvidencePayloadType | null;
    'queryId': string;
    'type': 'query:result';
  };

  /**
   * Emitted when a projection query (drilldown, evidence, insight, semantic
   * search, timeline, or experiment) throws in the worker (F-U-8). The UI
   * flips that projection's `ProjectionStatusType` to `error` instead of
   * leaving its loading state stuck with no explanation.
   */
  export type QueryErrorMsgType = {
    'message': string;
    'projection': 'ask' | 'drilldown' | 'evidence' | 'experiment' | 'insight' | 'timeline';
    'queryId': string;
    'type': 'query:error';
  };

  /** Ranked semantic-search results returned for an `ask` query. */
  export type SemanticResultMsgType = {
    'hits': SemanticHitType[];
    'queryId': string;
    'type': 'semantic:result';
  };

  export type MyrmIntentHitType = {
    'capabilityName': string;
    'cosineScore': number;
    'score': number;
  };

  /** Ranked MYRM capability shortlist returned by the registry-derived skill classifier. */
  export type MyrmIntentResultMsgType = {
    'capabilityNames': string[];
    'hits': MyrmIntentHitType[];
    'indexHash': string;
    'method': 'vector';
    'queryId': string;
    'type': 'myrm:intent:result';
  };

  /**
   * Result of a named insight preset query (preset + columns + typed rows).
   *
   * `ready` distinguishes "the graph index isn't built yet" (false — reify/embed
   * haven't completed since the pipeline naturally makes pockets/map available
   * long before the index that Insights queries) from "the query genuinely
   * matched zero rows" (true, empty `rows`).
   *
   * `auto` marks a pipeline-emitted refresh instead of a user-triggered query.
   */
  export type InsightResultMsgType = {
    'columns': string[];
    'preset': string;
    'queryId': string;
    'ready': boolean;
    'rows': InsightRowType[];
    'auto'?: boolean;
    'type': 'insight:result';
  };

  /** Preset catalog — summary metadata for all built-in insight presets. */
  export type InsightCatalogMsgType = {
    'presets': PresetSummaryType[];
    'queryId': string;
    'type': 'insight:catalog';
  };

  /**
   * Emitted after a `clear` message completes. The UI should reset all
   * pocket/fold state when it receives this.
   */
  export type ClearedMsgType = {
    'type': 'cleared';
  };

  /**
   * Emitted by the worker before each phase's DI construction step so the
   * FE can render a loader per prepare stage. The `status: 'start'` event
   * fires just before construction begins; `status: 'done'` fires when the
   * phase is ready and execution continues into the work step.
   */
  export type PreparePhaseMsgType = {
    'phase': 'embed' | 'load' | 'reify';
    'status': 'done' | 'start';
    'type': 'prepare:phase';
  };

  /**
   * Emitted alongside `aggregate:delta` whenever the fold is re-derived.
   * Carries per-pocket DataGap records (one per missing signal per pocket)
   * and global surface warnings when entire data surfaces are absent.
   */
  export type DataGapsMsgType = {
    'gaps': DataGap.Type[];
    'globalWarnings': string[];
    'lowSamplePocketIds': string[];
    'type': 'data:gap';
  };

  /** Worker log record forwarded to the main thread for unified observability. */
  export type WorkerLogMsgType = {
    'level': string;
    'line': string;
    'type': 'log';
  };

  /** A single click→lead trip path. startMs/endMs are epoch ms. */
  export type TripPathType = {
    'endMs': number;
    'fromLat': number;
    'fromLng': number;
    'startMs': number;
    'toLat': number;
    'toLng': number;
  };

  /** UI→Worker: request click→lead trip paths scoped to the active drilldown. */
  export type TripsQueryMsgType = {
    'drilldownConfig': DrillDownConfig.Type;
    'queryId': string;
    'scope': DrilldownScopeType;
    'type': 'trips:query';
  };

  /** Worker→UI: resolved click→lead trip paths + degenerate count. */
  export type TripsResultMsgType = {
    'degenerateCount': number;
    'queryId': string;
    'trips': TripPathType[];
    'type': 'trips:result';
  };

  /**
   * Emitted by the worker after a cheap sample-detect pass on the uploaded file,
   * before (or instead of) running full ingest. Carries the detected vendor model,
   * record type, and confidence so the UI can confirm or override before ingesting.
   *
   * `autoProceeded: true` — confidence was at or above the threshold; full ingest
   * began immediately. The event is still emitted for visibility.
   * `autoProceeded: false` — upload is paused; the worker is waiting for a
   * `confirm-source` message before proceeding.
   */
  export type SourceDetectedMsgType = {
    'autoProceeded': boolean;
    'confidence': number;
    'detectedModel': string;
    'fileName': string;
    'recordType': string;
    'type': 'source:detected';
    'uploadId': string;
  };

  /** Worker→UI: resolved timeline buckets with centroids. */
  export type TimelineResultMsgType = {
    'buckets': TimelineBucketType[];
    'queryId': string;
    'range': { 'maxMs': number; 'minMs': number };
    'type': 'timeline:result';
  };

  /**
   * Worker→UI: geohash-3 density cells for an arbitrary absolute [start,end]
   * time window, from a `pockets:windowed` request. One flat pass, no
   * bucketing over time — count + centroid per non-empty cell only.
   */
  export type WindowedPocketsResultMsgType = {
    'densities': WindowedPocketDensityType[];
    'context': MapQueryContextType;
    'queryId': string;
    'type': 'pockets:windowed:result';
  };

  /** Worker→UI: geohash cells for a `pockets:geohash-lod` request. */
  export type GeohashLodResultMsgType = {
    'cells': GeohashLodCellType[];
    'context': MapQueryContextType;
    'queryId': string;
    'type': 'pockets:geohash-lod:result';
  };

  /**
   * Worker→UI: map points for the most recent drilldown. Emitted in parallel
   * with query:result when queryVariant === 'drilldown'. Cleared when the
   * worker receives a clear message.
   */
  export type DrilldownMapResultMsgType = {
    'points': MapPointType[];
    'queryId': string;
    'type': 'drilldown:map';
  };

  /**
   * Emitted by the worker after a schema induction pass on an unknown-vendor
   * upload. Carries the induced schema ID, fingerprint guess, and per-column
   * predicate proposals so the UI can display a mapping-confirmation panel.
   *
   * The upload remains paused until the UI sends a `confirm-mapping` message.
   */
  export type SchemaProposedMsgType = {
    'columns': SchemaMappingColumnType[];
    'fileName': string;
    'fingerprintGuess': string | null;
    'inducedSchemaId': string;
    'type': 'schema:proposed';
    'uploadId': string;
  };

  /**
   * A single entry in a lineage result — one related entity with its relation
   * type discriminator. Relation 'identity' means the IRI participates in the
   * same owl:sameAs transitive cluster as the queried entity. Relation
   * 'provenance' means it is an ancestor in the prov:wasDerivedFrom chain.
   */
  export type LineageEntryType = {
    'iri': string;
    'relation': 'identity' | 'provenance';
  };

  /** Which experiment analyzer to run. */
  export type ExperimentAnalysisType = 'creative' | 'holdout' | 'landing';

  /** Optional params forwarded with an experiment:query request. */
  export type ExperimentQueryParamsType = {
    /** Dimension field for creative-angle correlation (default: 'platform'). */
    'dimensionField'?: string;
    /** Performance signal for creative-angle correlation (default: 'approvedLeadRate'). */
    'signal'?: string;
  };

  /** A single row in an experiment result — keys are column names, values are primitives. */
  export type ExperimentRowType = Record<string, null | number | string>;

  /**
   * Emitted alongside `aggregate:delta` whenever the fold is re-derived.
   * Carries the full list of z-score anomalies detected across the pocket
   * population. Empty array when the population is too small or no outliers exist.
   */
  export type AnomalyDetectedMsgType = {
    'anomalies': Anomaly.Type[];
    'type': 'anomaly:detected';
  };

  /** Worker→UI: experiment analysis result returned for an experiment:query. */
  export type ExperimentResultMsgType = {
    'analysis': ExperimentAnalysisType;
    'auto'?: boolean;
    'queryId': string;
    'rows': ExperimentRowType[];
    'type': 'experiment:result';
  };

  /**
   * Worker→UI: lineage query result carrying identity-cluster and
   * provenance-chain entries for the queried entity IRI.
   */
  export type LineageResultMsgType = {
    'entries': LineageEntryType[];
    'queryId': string;
    'type': 'lineage:result';
  };

  /**
   * A typed node in a graph subgraph — ontology class, human label, optional
   * decoded recordType discriminator, and a property bag for inspector rendering.
   */
  export type GraphNodeType = {
    /** Ontology entity class IRI (e.g. `urn:leadography:entity:click`). */
    'class': string;
    /** Subject IRI. */
    'iri': string;
    /** Human-readable label built from the entity's key field. */
    'label': string;
    /** Decoded property bag; present when the entity decoded cleanly. */
    'properties'?: Record<string, null | number | string>;
    /** Fast recordType discriminator (e.g. `click_fact`); absent for unknown nodes. */
    'recordType'?: string;
  };

  /** A typed edge in a graph subgraph — source, destination, predicate, and human label. */
  export type GraphEdgeType = {
    /** Destination subject IRI. */
    'dst': string;
    /** Predicate IRI. */
    'predicate': string;
    /** Short human relation label (e.g. `"identity"`, `"click"`, `"campaign"`). */
    'predicateLabel': string;
    /** Source subject IRI. */
    'src': string;
  };

  /**
   * A typed subgraph around a root entity — nodes with ontology class and human
   * label, edges with predicate IRI and human relation label.
   */
  export type GraphSubgraphType = {
    /** BFS depth actually traversed (≤ the requested depth). */
    'depth': number;
    /** Typed, labeled edges discovered during BFS. */
    'edges': GraphEdgeType[];
    /** Typed, labeled nodes (deduplicated by IRI). */
    'nodes': GraphNodeType[];
    /** Total IRIs visited during BFS (may exceed `nodes.length` when limit applies). */
    'nodesExplored': number;
  };

  /** Streaming graph payload emitted while a `graph:query` is still loading. */
  export type GraphProgressMsgType = {
    'queryId': string;
    'subgraph': GraphSubgraphType;
    'type': 'graph:progress';
  };

  /**
   * UI→Worker: retrieve a typed subgraph around a root entity IRI via BFS over
   * identity, provenance, and join-key edges. The worker responds with a
   * `graph:result` message.
   */
  export type GraphQueryMsgType = {
    /** BFS depth cap: 0 = root only, max 3. */
    'depth': number;
    /** Active drilldown configuration; graph queries render the same filtered row set drilldown derives. */
    'drilldownConfig': DrillDownConfig.Type;
    /**
     * Optional predicate include/exclude lists. When `predicates` is set, only
     * those predicates are followed. When `excludePredicates` is set, those
     * predicates are skipped. Both may be set simultaneously.
     */
    'edgeFilter'?: {
      'excludePredicates'?: string[];
      'predicates'?: string[];
    };
    /** Root entity or record IRI to expand. */
    'entityIri': string;
    /** Max returned nodes (default 500). BFS stops adding when limit is reached. */
    'limit'?: number;
    /**
     * Restrict returned nodes to these entity class IRIs.
     * Edges still traverse through filtered-out nodes; only the node
     * representation is suppressed.
     */
    'nodeTypeFilter'?: string[];
    'queryId': string;
    /** Active drilldown scope; graph query records are restricted through the same FSM scope. */
    'scope': DrilldownScopeType;
    'type': 'graph:query';
  };

  /** Worker→UI: typed subgraph result for a `graph:query` request. */
  export type GraphResultMsgType = {
    'queryId': string;
    'subgraph': GraphSubgraphType;
    'type': 'graph:result';
  };

  /**
   * A single rejected-row entry from the dead-letter graph.
   * Populated by `RejectsGraph.write` during the load and reify stages.
   */
  export type RejectEntryType = {
    /** Adapter model detected at the time of rejection. */
    'detectedModel': string;
    /** Upload file identifier (uploadId) of the source file. */
    'fileId': string;
    /** Human-readable reject reason string. */
    'reason': string;
    /** Zero-based row index within the source file; -1 when unknown. */
    'rowIndex': number;
    /** Pipeline stage where the rejection occurred ('load' or 'reify'). */
    'stage': string;
  };

  /** Aggregated reject counts for the explain-bad-data result. */
  export type RejectAggregationType = {
    /** Reject count keyed by reason string. */
    'byReason': Record<string, number>;
    /** Reject count keyed by stage name. */
    'byStage': Record<string, number>;
  };

  /** Structured result returned by the explain-bad-data query handler. */
  export type ExplainBadDataResultType = {
    'aggregation': RejectAggregationType;
    'entries': RejectEntryType[];
    'total': number;
  };

  /**
   * Worker→UI: explain-bad-data query result carrying reject entries and
   * reason/stage aggregation counts from the dead-letter named graph.
   */
  export type ExplainBadDataResultMsgType = {
    'queryId': string;
    'result': ExplainBadDataResultType;
    'type': 'explain-bad-data:result';
  };

  /**
   * Worker→UI: all stored Myrm conversation turns from the session graph.
   * Emitted in response to a myrm:load-context message.
   */
  export type MyrmContextMsgType = {
    'turns': MyrmTurnType[];
    'type': 'myrm:context';
  };

  /**
   * Worker→UI: individual record points for a `records:viewport` request.
   * `returned` is `points.length`; `total` is the full uncapped match count
   * across every requested pocket. `returned < total` means the response was
   * windowed — the UI must show an honest "showing N of M" state, never a
   * silent truncation.
   */
  export type ViewportRecordsResultMsgType = {
    'context': MapQueryContextType;
    'points': RecordPointType[];
    'queryId': string;
    'returned': number;
    'total': number;
    'type': 'records:viewport:result';
  };

  /** Worker→UI: pocket-pair campaign-association arcs for the whole session's data. */
  export type ArcAssociationsResultMsgType = {
    'associations': ArcAssociationType[];
    'context': MapQueryContextType;
    'queryId': string;
    'summary': ArcAssociationSummaryType;
    'type': 'arcs:associations:result';
  };

  export type PersistenceStatusValueType = 'cleared' | 'error' | 'persisted' | 'ready' | 'restored';

  /** Worker→UI: durable worker snapshot lifecycle state for restore/export handoffs. */
  export type PersistenceStatusMsgType = {
    'expiresAt': number | null;
    'message': string | null;
    'savedAt': number | null;
    'stateVersion': number | null;
    'status': PersistenceStatusValueType;
    'type': 'persistence:status';
  };

  export type WorkerToUiMsgType =
    | AggregateDeltaMsgType
    | AnomalyDetectedMsgType
    | ArcAssociationsResultMsgType
    | ClearedMsgType
    | ComposeSparqlResultMsgType
    | GraphProgressMsgType
    | GraphResultMsgType
    | DataGapsMsgType
    | DrilldownMapResultMsgType
    | EmbedCompleteMsgType
    | EmbedProgressMsgType
    | ExperimentResultMsgType
    | ExplainBadDataResultMsgType
    | GeohashLodResultMsgType
    | IngestErrorMsgType
    | IngestProgressMsgType
    | LineageResultMsgType
    | InsightCatalogMsgType
    | InsightResultMsgType
    | LoadCompleteMsgType
    | LoadProgressMsgType
    | MyrmContextMsgType
    | MyrmIntentResultMsgType
    | PersistenceStatusMsgType
    | PipelineReadyMsgType
    | PreparePhaseMsgType
    | QueryErrorMsgType
    | QueryGraphResultMsgType
    | QueryResultMsgType
    | ReifyCompleteMsgType
    | ReifyProgressMsgType
    | RejectRowMsgType
    | SchemaProposedMsgType
    | SemanticResultMsgType
    | SourceDetectedMsgType
    | TimelineResultMsgType
    | TripsResultMsgType
    | ViewportRecordsResultMsgType
    | WindowedPocketsResultMsgType
    | WorkerLogMsgType;

  // ── UI → Worker messages ────────────────────────────────────────────────

  export type UploadMsgType = {
    'file': File;
    'type': 'upload';
    'uploadId': string;
  };

  export type RemapMsgType = {
    'mapping': Record<string, string>;
    'type': 'remap';
    'uploadId': string;
  };

  /**
   * Evidence or provenance query for a pocket. Carries no drilldown config —
   * these variants read scored evidence / provenance metadata only.
   */
  export type EvidenceQueryMsgType = {
    'pocketId': string;
    'queryId': string;
    'queryVariant': 'evidence' | 'provenance';
    'type': 'query';
  };

  /**
   * Drilldown query for a scope. A drilldown is driven by a complete
   * `DrillDownConfig`; when propertyPriority is omitted the worker runs the
   * engine's automatic field discovery against the decoded records in scope.
   */
  export type DrilldownQueryMsgType = {
    'drilldownConfig': DrillDownConfig.Type;
    'queryId': string;
    'queryVariant': 'drilldown';
    'scope': DrilldownScopeType;
    'type': 'query';
  };

  /** Pocket-specific evidence/provenance query or scope-specific drilldown query. */
  export type QueryMsgType = DrilldownQueryMsgType | EvidenceQueryMsgType;

  /**
   * Semantic (ask-your-data) query — runs dense + keyword hybrid search
   * over the populated vector index and returns ranked record IRIs.
   */
  export type SemanticQueryMsgType = {
    'queryId': string;
    /** Natural-language question text. */
    'queryText': string;
    /** Number of results to return. Defaults to 10 when absent. */
    'topK'?: number;
    'type': 'semantic:query';
  };

  export type MyrmIntentQueryMsgType = {
    'pendingSchemaMapping'?: boolean;
    'pendingSourceConfirm'?: boolean;
    'queryId': string;
    'queryText': string;
    'topK'?: number;
    'type': 'myrm:intent:query';
  };

  export type RetuneMsgType = {
    'signals': ConfigEntity.Type['signals'];
    'thresholds': TierThresholdsType;
    'type': 'retune';
  };

  /**
   * Apply a full config update and re-derive outputs from stored fold data —
   * no re-ingest. The worker recomputes every stored bucket's metrics from its
   * retained `counters`, `clickSeries`, and `cplSeries` and posts a refreshed
   * `aggregate:delta`.
   *
   * Applied immediately from stored data: `scoringWeights` (composite score),
   * `tierThresholds` (tier banding), and `sourceEval.driftSigma` (spike gate).
   *
   * Ingest-only (take effect on the next upload, not this recalc): the
   * `performance` group (batch/concurrency/recordClamp), `identity` / `llm`
   * (decode-time co-reference and LLM gate), and the remaining `sourceEval`
   * source-cadence windows.
   */
  export type SetConfigMsgType = {
    'config': ConfigEntity.Type;
    'type': 'set-config';
  };

  /** Run a named insight preset against the data graph and return rows. */
  export type InsightQueryMsgType = {
    /** Optional param overrides merged with preset defaults. */
    'params'?: Record<string, number | string>;
    /** Preset `id` from the catalog (e.g. `'rotten-publishers'`). */
    'preset': string;
    'queryId': string;
    'type': 'insight:query';
  };

  /**
   * Request the full preset catalog so the UI can populate an insight picker.
   * The worker responds with an `insight:catalog` message.
   */
  export type InsightListMsgType = {
    'queryId': string;
    'type': 'insight:list';
  };

  /** One equality/substring filter over a resolved predicate IRI. */
  export type QueryGraphFilterType = {
    'operator': 'eq' | 'includes';
    'predicate': string;
    'value': string;
  };

  /**
   * Ad hoc graph query over one entity type (F-Y-13a): filters by predicate
   * value, with an optional single-property group-by aggregated worker-side
   * (SparqlBuilder has no GROUP BY support). Mirrors `insight:query`'s
   * request/response shape.
   */
  export type QueryGraphQueryMsgType = {
    'entityType': string;
    'filters': QueryGraphFilterType[];
    'groupBy'?: string;
    'limit'?: number;
    'queryId': string;
    'type': 'query-graph:query';
  };

  /** Result of a `query-graph:query` — columns + typed rows, same shape as insight results. */
  export type QueryGraphResultMsgType = {
    'columns': string[];
    'queryId': string;
    'rows': InsightRowType[];
    'type': 'query-graph:result';
  };

  /**
   * UI→Worker: execute a Myrm-authored SPARQL 1.1 SELECT query against the
   * data graph (F-Y-13). `query` is guarded worker-side by `SparqlGuard`
   * (`ComposeSparqlHandler.ts`) before execution — SELECT-only, no
   * UPDATE/DELETE/INSERT/DROP/SERVICE, a query-length cap, and a LIMIT
   * ceiling. Use `query-graph:query` instead for a single filtered/grouped
   * entity type; this message is for aggregations, multi-hop joins, and
   * predicate combinations that shape cannot express.
   */
  export type ComposeSparqlQueryMsgType = {
    'query': string;
    'queryId': string;
    'type': 'compose-sparql:query';
  };

  /**
   * Result of a `compose-sparql:query`. `columns` is the ordered, deduplicated
   * union of every SPARQL variable bound across the returned rows — the
   * variable list is not known ahead of time since the query is authored
   * freely. `error` is non-null when the query was rejected by the guard or
   * failed to execute; `columns`/`rows` are empty in that case.
   */
  export type ComposeSparqlResultMsgType = {
    'columns': string[];
    'error': string | null;
    'queryId': string;
    'rows': InsightRowType[];
    'type': 'compose-sparql:result';
  };

  /**
   * Wipe the graph, vector store, keyword index, fold accumulator, and record
   * registry. The worker responds with a `cleared` message followed by an
   * empty `aggregate:delta`.
   */
  export type ClearMsgType = {
    'type': 'clear';
  };

  /**
   * Pass a serialisable LLM backend config from the main thread to the worker
   * so the ingest pipeline can use a real adapter for model-detection /
   * column-mapping. The worker stores the latest config and applies it on the
   * next upload.
   *
   * Sent by the main thread before each `upload` message and once on startup
   * so the worker always has a fresh config. When no backend is runnable the
   * message is omitted and the worker falls back to `NoopLlmClient`.
   */
  export type SetLlmConfigMsgType = {
    'config': LlmWorkerConfigType;
    'type': 'set-llm-config';
  };

  /**
   * Update the FIFO eviction cap at runtime. If the current record count
   * exceeds the new cap, the worker immediately evicts the oldest records
   * and re-derives the fold, then posts an updated `aggregate:delta`.
   */
  export type SetCapMsgType = {
    /** New eviction cap (minimum 1). */
    'cap': number;
    'type': 'set-cap';
  };

  /**
   * Sent by the UI to confirm (or override) the detected source model for a
   * previously paused upload. The worker looks up the retained Blob by `uploadId`
   * and runs full ingest with the supplied `model` as the forced model.
   */
  export type ConfirmSourceMsgType = {
    /** The adapter id to force (e.g. 'meta', 'everflow'). */
    'model': string;
    'type': 'confirm-source';
    'uploadId': string;
  };

  /**
   * Sent by the UI after the operator reviews and optionally edits the
   * per-column predicate proposals. The worker ingests the retained Blob
   * using the confirmed mapping.
   */
  export type ConfirmMappingMsgType = {
    /** Column-to-predicateIRI mapping confirmed/edited by the operator. */
    'mapping': Record<string, string>;
    'type': 'confirm-mapping';
    'uploadId': string;
  };

  /**
   * Sent by the UI when the operator declines a schema-mapping proposal
   * outright (every column left at "— skip —") and chooses "Remove file"
   * instead of mapping at least one column. The worker never ingests the
   * retained Blob for this upload — it routes the file through the same
   * dead-letter mechanism every other pipeline-stage reject uses (F-S-13),
   * so declining a mapping is visible in the Rejects tab instead of the file
   * silently vanishing.
   */
  export type RejectMappingMsgType = {
    'fileName': string;
    'reason': string;
    'type': 'reject-mapping';
    'uploadId': string;
  };

  /** UI→Worker: request timeline buckets from the data graph. */
  export type TimelineQueryMsgType = {
    /** Active drilldown configuration; timeline buckets render the same filtered row set drilldown derives. */
    'drilldownConfig': DrillDownConfig.Type;
    'queryId': string;
    /** Active drilldown scope; timeline buckets are restricted through the same FSM scope. */
    'scope': DrilldownScopeType;
    'type': 'timeline:query';
  };

  /**
   * UI→Worker: request geohash-3 density cells for an arbitrary absolute
   * [start,end] epoch-ms time window (F-map date-range slider). Unlike
   * `timeline:query`, this is a single flat pass with no bucketing — count +
   * centroid per non-empty cell, no tier, no revenue.
   */
  export type WindowedPocketsQueryMsgType = {
    'end': number;
    'context': MapQueryContextType;
    'pocketIds': readonly string[];
    'property': string;
    'queryId': string;
    'start': number;
    'type': 'pockets:windowed';
  };

  /**
   * UI→Worker: request geohash cells at `precision` within viewport geometry
   * (F-map-geohash-lod). Unlike `pockets:windowed`, this has no time dimension.
   * The worker answers from the generation-keyed map query index and returns
   * only cells whose centroid falls inside the provided viewport geometry.
   */
  export type GeohashLodQueryMsgType = {
    'context': MapQueryContextType;
    'pocketIds': readonly string[];
    'precision': number;
    'viewport': MapViewportGeometryType;
    'queryId': string;
    'type': 'pockets:geohash-lod';
  };

  /**
   * UI→Worker: retrieve the identity cluster and provenance lineage for a
   * given entity or record IRI. The worker responds with a `lineage:result`
   * message carrying the merged entries from both graphs.
   */
  export type LineageQueryMsgType = {
    /** Absolute IRI of the entity or record to trace. */
    'entityIri': string;
    'queryId': string;
    'type': 'lineage:query';
  };

  /**
   * UI→Worker: query the dead-letter graph for rejected rows.
   *
   * The worker responds with an `explain-bad-data:result` message carrying
   * the structured reject entries and reason/stage aggregation counts.
   *
   * Optional filters:
   *   `limit`  — cap on returned entries (defaults to 200 inside the worker).
   *   `stage`  — exact stage name to filter on ('load' or 'reify').
   */
  export type ExplainBadDataQueryMsgType = {
    /** Cap on the number of reject entries returned. */
    'limit'?: number;
    'queryId': string;
    /** Exact stage name to filter on, e.g. 'load' or 'reify'. */
    'stage'?: string;
    'type': 'explain-bad-data:query';
  };

  /** UI→Worker: run an experiment analyzer over the current fold/records. */
  export type ExperimentQueryMsgType = {
    'analysis': ExperimentAnalysisType;
    'params': ExperimentQueryParamsType;
    'queryId': string;
    'type': 'experiment:query';
  };

  /** UI→Worker: persist a single Myrm conversation turn to the session graph. */
  export type MyrmSaveTurnMsgType = {
    'turn': MyrmTurnType;
    'type': 'myrm:save-turn';
  };

  /** UI→Worker: request all stored Myrm session turns from the named graph. */
  export type MyrmLoadContextMsgType = {
    'type': 'myrm:load-context';
  };

  /** UI→Worker: wipe the Myrm session named graph entirely. */
  export type MyrmClearContextMsgType = {
    'type': 'myrm:clear-context';
  };

  /**
   * UI→Worker: fetch individual records for the active drilldown scope inside
   * the current viewport at the record-level LOD zoom (F-map-lod-1).
   */
  export type ViewportRecordsQueryMsgType = {
    /**
     * Absolute epoch-ms [start,end] filter over the selected canonical epoch-ms
     * date property. Absent or `null` means unfiltered.
     */
    'context': MapQueryContextType;
    'dateWindow': { 'end': number | null; 'property': string | null; 'start': number | null; } | null;
    'scope': DrilldownScopeType;
    'viewport': MapViewportGeometryType;
    'queryId': string;
    'type': 'records:viewport';
  };

  /** UI→Worker: fetch the current session's pocket-pair campaign-association arcs. */
  export type ArcAssociationsQueryMsgType = {
    'context': MapQueryContextType;
    'queryId': string;
    'type': 'arcs:associations';
  };

  export type UiToWorkerMsgType =
    | ArcAssociationsQueryMsgType
    | ComposeSparqlQueryMsgType
    | ConfirmMappingMsgType
    | ConfirmSourceMsgType
    | ClearMsgType
    | ExperimentQueryMsgType
    | GraphQueryMsgType
    | ExplainBadDataQueryMsgType
    | GeohashLodQueryMsgType
    | InsightListMsgType
    | InsightQueryMsgType
    | LineageQueryMsgType
    | MyrmClearContextMsgType
    | MyrmIntentQueryMsgType
    | MyrmLoadContextMsgType
    | MyrmSaveTurnMsgType
    | QueryGraphQueryMsgType
    | QueryMsgType
    | RejectMappingMsgType
    | RemapMsgType
    | RetuneMsgType
    | SemanticQueryMsgType
    | SetCapMsgType
    | SetConfigMsgType
    | SetLlmConfigMsgType
    | TimelineQueryMsgType
    | TripsQueryMsgType
    | UploadMsgType
    | ViewportRecordsQueryMsgType
    | WindowedPocketsQueryMsgType;

}
