/**
 * AppEvent — the full discriminated union of FSM inputs.
 *
 * Fields that are optionally provided use `T | undefined` (not `?:`) to
 * satisfy exactOptionalPropertyTypes without conflating absence and undefined.
 *
 * @module
 */

import type { Anomaly } from '../../alerts/Anomaly.js';
import type { DrillDownConfig } from '../../drilldown/schema/DrillDownConfig.js';
import type { MyrmTurnType } from '../../myrm/MyrmTurn.js';
import type { DataGap } from '../../schemas/analysis/DataGap.js';
import type { ConfigEntity } from '../../schemas/config/ConfigEntity.js';
import type { GenConfigEntity } from '../../schemas/config/GenConfigEntity.js';
import type { BudgetActivationManifest } from '../../schemas/ops/BudgetActivationManifest.js';
import type { PaletteArtifactType } from '../theme/paletteTypes.js';
import type { Protocol } from '../worker/protocol.js';
import type { ProfitActionWorkflowStatusType } from './AppStateType.js';
import type { GeohashLodLevelType } from './GeohashLodVisibilityType.js';
import type { MapEncodingLayerType } from './MapLayerVisibilityType.js';
import type { ProjectionKeyType } from './ProjectionKeyType.js';
import type { TableViewStateType } from './TableViewStateType.js';

/**
 * Deep-partial patch for ConfigEntity.Type.
 * Each group is optional; when present, only the supplied fields override the
 * current state — the rest remain unchanged via the deep-merge in SET_CONFIG.
 */
type ConfigPatchType = {
  'identity'?: Partial<ConfigEntity.Type['identity']>;
  'llm'?: Partial<ConfigEntity.Type['llm']>;
  'performance'?: Partial<ConfigEntity.Type['performance']>;
  'signals'?: ConfigEntity.Type['signals'];
  'sourceEval'?: Partial<ConfigEntity.Type['sourceEval']>;
  'tierThresholds'?: Partial<ConfigEntity.Type['tierThresholds']>;
  'vectorCollection'?: string;
};

/** The discrete camera-control actions the stage D-pad and Myrm can request. */
export type CameraControlActionType = 'fit' | 'pan-down' | 'pan-left' | 'pan-right' | 'pan-up' | 'zoom-in' | 'zoom-out';

export type AppEventType =
  // ── UI events ───────────────────────────────────────────────────────────
  | { 'genConfig': Partial<GenConfigEntity.Type>; 'type': 'GEN_CONFIG_CHANGE'; }
  | { 'type': 'GENERATE_DOWNLOAD' }
  | { 'type': 'GENERATE_INGEST' }
  | { 'file': File; 'type': 'UPLOAD_FILES'; 'uploadId': string }
  | { 'enabled': boolean; 'intervalMs': number | undefined; 'type': 'SET_CONNECTOR_REFRESH'; }
  | { 'type': 'RUN_CONNECTOR_REFRESH'; }
  | { 'pocketId': string; 'queryId': string; 'type': 'SELECT_POCKET'; }
  | { 'note'?: string | null; 'owner'?: string | null; 'pocketId': string; 'status': ProfitActionWorkflowStatusType; 'type': 'SET_PROFIT_ACTION_WORKFLOW'; 'updatedAt'?: number; }
  | { 'request': BudgetActivationManifest.Type; 'type': 'QUEUE_BUDGET_ACTIVATION'; }
  | { 'type': 'RUN_BUDGET_ACTIVATIONS'; }
  | { 'groupBy': string[]; 'queryId': string; 'type': 'SET_GROUP_BY'; }
  | { 'drilldownConfig': DrillDownConfig.Type; 'force'?: boolean; 'queryId': string; 'scope': Protocol.DrilldownScopeType; 'type': 'RUN_DRILLDOWN'; }
  | { 'queryId': string; 'queryText': string; 'topK': number | undefined; 'type': 'ASK_SEMANTIC'; }
  | { 'params': Record<string, number | string> | undefined; 'preset': string; 'queryId': string; 'type': 'RUN_INSIGHT'; }
  | { 'mode': '2d' | '3d' | 'graph'; 'type': 'SET_MAP_MODE'; }
  /** Applies an absolute date/time filter through the active drilldown config. Both null clears drilldown date filters. */
  | { 'end': number | null; 'property': string | null; 'queryId': string; 'start': number | null; 'type': 'SET_DRILLDOWN_DATE_RANGE'; }
  /** Legend/sidebar tier control (F-M-2) — sets one tier in the drilldown scope explicitly. */
  | { 'enabled': boolean; 'queryId': string; 'tier': Protocol.LeadTierType; 'type': 'SET_TIER_FILTER'; }
  /** Legend Encodings row switch (F-M-legend-2) — sets one map overlay layer's visibility explicitly. */
  | { 'layer': MapEncodingLayerType; 'type': 'SET_LAYER_VISIBILITY'; 'visible': boolean; }
  /** Legend Encodings row switch — sets one geohash-LOD resolution tier's map eligibility explicitly (F-map-geohash-lod). */
  | { 'level': GeohashLodLevelType; 'type': 'SET_GEOHASH_LOD'; 'visible': boolean; }
  /** Sets one cross-panel filter dimension's allow-list explicitly (`values: null` clears it — shows everything for that dimension). */
  | { 'dimension': 'country' | 'device' | 'geo' | 'source'; 'queryId': string; 'type': 'SET_SHARED_FILTER'; 'values': ReadonlySet<string> | null; }
  | { 'type': 'MAP_READY' }
  | { 'lat': number; 'lng': number; 'transitionDurationMs'?: number; 'type': 'FLY_TO'; 'zoom': number; }
  // ── Camera control ──────────────────────────────────────────────────────
  | { 'action': CameraControlActionType; 'type': 'CAMERA_CONTROL'; }
  // ── Graph focus ─────────────────────────────────────────────────────────
  | { 'pocketId': string; 'type': 'FOCUS_POCKET'; }
  | { 'type': 'CLEAR' }
  | { 'cap': number; 'type': 'SET_CAP'; }
  | { 'config': ConfigPatchType; 'type': 'SET_CONFIG'; }
  | { 'thresholds': Protocol.TierThresholdsType; 'type': 'SET_THRESHOLDS'; }
  | { 'type': 'RETUNE'; }
  // ── Worker reply events ─────────────────────────────────────────────────
  | { 'progress': Protocol.IngestProgressType; 'type': 'INGEST_PROGRESS'; }
  | { 'pockets': Protocol.GeoSegmentMetricsType[]; 'type': 'AGGREGATE_DELTA'; }
  | { 'rows': Protocol.RejectedRowType[]; 'type': 'REJECT_ROW'; }
  | { 'payload': Protocol.EvidencePayloadType | null; 'queryId': string; 'type': 'EVIDENCE_RESULT'; }
  | { 'payload': Protocol.DrilldownPayloadType | null; 'queryId': string; 'type': 'DRILLDOWN_RESULT'; }
  /** A projection's query failed in the worker (F-U-8) — see `ProjectionStatusType`. */
  | { 'message': string; 'projection': ProjectionKeyType; 'queryId': string; 'type': 'QUERY_ERROR'; }
  | { 'hits': Protocol.SemanticHitType[]; 'queryId': string; 'type': 'SEMANTIC_RESULT'; }
  | { 'auto'?: boolean; 'columns': string[]; 'preset': string; 'queryId': string; 'ready': boolean; 'rows': Protocol.InsightRowType[]; 'type': 'INSIGHT_RESULT'; }
  | { 'presets': Protocol.PresetSummaryType[]; 'queryId': string; 'type': 'INSIGHT_CATALOG'; }
  | { 'type': 'CLEARED' }
  | { 'gaps': DataGap.Type[]; 'globalWarnings': string[]; 'lowSamplePocketIds': string[]; 'type': 'DATA_GAPS'; }
  // ── Stage events ────────────────────────────────────────────────────────────
  | { 'processed': number; 'total': number | undefined; 'type': 'LOAD_PROGRESS'; }
  | { 'dateWindow': { 'end': number | null; 'start': number | null } | null; 'recordCount': number; 'sampleCount': number; 'type': 'LOAD_COMPLETE'; }
  | { 'processed': number; 'total': number; 'type': 'REIFY_PROGRESS'; }
  | { 'entityCount': number; 'quadCount': number; 'type': 'REIFY_COMPLETE'; }
  | { 'processed': number; 'total': number; 'type': 'EMBED_PROGRESS'; }
  | { 'type': 'EMBED_COMPLETE'; 'vectorCount': number; }
  | { 'message': string; 'stage': 'coref' | 'embed' | 'load' | 'persist' | 'reify'; 'type': 'INGEST_ERROR'; 'uploadId': string; }
  // ── Trips events ─────────────────────────────────────────────────────────
  | { 'queryId': string; 'type': 'REQUEST_TRIPS'; }
  | { 'degenerateCount': number; 'queryId': string; 'trips': Protocol.TripPathType[]; 'type': 'TRIPS_RESULT'; }
  | { 'type': 'SET_TRIPS_VISIBLE'; 'visible': boolean; }
  // ── Source-type confirm events (FE-5a) ───────────────────────────────────────
  | { 'autoProceeded': boolean; 'confidence': number; 'detectedModel': string; 'fileName': string; 'recordType': string; 'type': 'SOURCE_DETECTED'; 'uploadId': string; }
  | { 'model': string; 'type': 'CONFIRM_SOURCE'; 'uploadId': string; }
  | { 'columns': Protocol.SchemaMappingColumnType[]; 'fileName': string; 'fingerprintGuess': string | null; 'inducedSchemaId': string; 'type': 'SCHEMA_PROPOSED'; 'uploadId': string; }
  | { 'mapping': Record<string, string>; 'type': 'CONFIRM_MAPPING'; 'uploadId': string; }
  | { 'fileName': string; 'type': 'REJECT_MAPPING'; 'uploadId': string; }
  // ── Timeline playback events ───────────────────────────────────────────────
  | { 'queryId': string; 'type': 'REQUEST_TIMELINE'; }
  | { 'buckets': Protocol.TimelineBucketType[]; 'queryId': string; 'range': { 'maxMs': number; 'minMs': number }; 'type': 'TIMELINE_RESULT'; }
  | { 'type': 'PLAY'; }
  | { 'type': 'PAUSE'; }
  | { 'cursorMs': number; 'type': 'SEEK'; }
  | { 'type': 'STOP_PLAYBACK'; }
  // ── Drilldown map events ───────────────────────────────────────────────────
  | { 'points': Protocol.MapPointType[]; 'queryId': string; 'type': 'DRILLDOWN_MAP_RESULT'; }
  | { 'queryId': string; 'type': 'RESET_DRILLDOWN'; }
  // ── Anomaly events ─────────────────────────────────────────────────────────
  | { 'anomalies': Anomaly.Type[]; 'type': 'ANOMALIES_DETECTED'; }
  // ── Toast events ───────────────────────────────────────────────────────────
  | { 'id': number; 'type': 'DISMISS_TOAST'; }
  // ── Experiment events ──────────────────────────────────────────────────────
  | { 'analysis': Protocol.ExperimentAnalysisType; 'params': Protocol.ExperimentQueryParamsType; 'queryId': string; 'type': 'RUN_EXPERIMENT'; }
  | { 'analysis': Protocol.ExperimentAnalysisType; 'auto'?: boolean; 'queryId': string; 'rows': Protocol.ExperimentRowType[]; 'type': 'EXPERIMENT_RESULT'; }
  // ── Durable worker snapshot events ─────────────────────────────────────────
  | { 'expiresAt': number | null; 'message': string | null; 'savedAt': number | null; 'stateVersion': number | null; 'status': Protocol.PersistenceStatusValueType; 'type': 'PERSISTENCE_STATUS'; }
  // ── Narrative events ───────────────────────────────────────────────────────
  | { 'narrative': string | null; 'type': 'NARRATIVE_RESULT'; }
  // ── Theme events ───────────────────────────────────────────────────────────
  | { 'mode': 'dark' | 'light'; 'schema': string | undefined; 'seeds': string[]; 'type': 'SET_THEME'; }
  | { 'palette': PaletteArtifactType; 'type': 'PALETTE_DERIVED'; }
  // ── LLM backend events ──────────────────────────────────────────────────────
  | { 'backend': string; 'type': 'SET_LLM_BACKEND'; }
  | { 'type': 'RECHECK_LLM_BACKENDS'; }
  // ── UI events ──────────────────────────────────────────────────────────────
  | { 'type': 'CLEAR_EXPERIMENT_PRESELECT'; }
  | { 'section': 'filters'; 'type': 'FOCUS_LEFT_RAIL'; }
  | {
    'preselectPocketId'?: string;
    'tab': 'anomalies' | 'data-gaps' | 'drilldown' | 'enrichments' | 'pockets' | 'rejects' | 'tuning';
    'type': 'SET_BOTTOM_TAB';
  }
  | { 'id': string; 'patch': Partial<TableViewStateType>; 'type': 'TABLE_VIEW_CHANGED'; }
  // ── Myrm session graph events ──────────────────────────────────────────────
  | { 'turns': MyrmTurnType[]; 'type': 'MYRM_CONTEXT'; }
  | { 'type': 'MYRM_LOAD_CONTEXT'; }
  | { 'turn': MyrmTurnType; 'type': 'MYRM_SAVE_TURN'; }
  | { 'type': 'MYRM_CLEAR_CONTEXT'; }
  | { 'context': string; 'type': 'MYRM_EXPLAIN'; }
  | { 'type': 'CLEAR_MYRM_EXPLAIN'; };
