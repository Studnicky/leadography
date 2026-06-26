/**
 * Protocol — typed worker↔UI message protocol (RT-3).
 *
 * Worker → UI: progress | aggregate:delta | reject:row | query:result
 * UI → Worker: upload | remap | query | retune
 *
 * Protocol.GeoSegmentMetricsType is the pocket/cell shape shared between the
 * W3-5 segment-fold node and the aggregateStore / map layers (GRAPH-STORE §1).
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
    'pocketId': string;
    'sampleSize': number;
    'thresholdCrossed': string;
    'tier': LeadTierType;
  };

  // ── Worker → UI messages ──────────────────────────────────────────────────

  export type IngestProgressMsgType = {
    'kind': 'ingest:progress';
    'progress': IngestProgressType;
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
    'payload': EvidencePayloadType | null;
    'queryId': string;
  };

  export type WorkerToUiMsgType =
    | AggregateDeltaMsgType
    | IngestProgressMsgType
    | QueryResultMsgType
    | RejectRowMsgType;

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

  export type QueryMsgType = {
    'kind': 'query';
    'pocketId': string;
    'queryId': string;
    'type': 'drilldown' | 'evidence' | 'provenance';
  };

  export type RetuneMsgType = {
    'kind': 'retune';
    'thresholds': TierThresholdsType;
    'weights': DimensionWeightsType;
  };

  export type UiToWorkerMsgType = QueryMsgType | RemapMsgType | RetuneMsgType | UploadMsgType;

}
