/// <reference lib="dom" />
/**
 * AppState — the single immutable state shape for the Leadography FSM.
 *
 * @module
 */

import type { ColumnFiltersState, PaginationState, RowSelectionState, SortingState } from '@tanstack/react-table';

import type { Anomaly } from '../../alerts/Anomaly.js';
import type { FileFormat } from '../../generators/types/FileFormat.js';
import type { PlatformId } from '../../generators/types/PlatformId.js';
import type { MyrmTurnType } from '../../myrm/MyrmTurn.js';
import type { DataGap } from '../../schemas/analysis/DataGap.js';
import type { ConfigEntity } from '../../schemas/config/ConfigEntity.js';
import type { PaletteArtifact } from '../theme/paletteTypes.js';
import type { Protocol } from '../worker/protocol.js';

/** The three playback states for the timeline cursor. */
export const PlayState = Object.freeze({
  'idle': 'idle',
  'paused': 'paused',
  'playing': 'playing'
} as const);
export type PlayStateType = typeof PlayState[keyof typeof PlayState];

type EvidenceLoadStateType =
  | { 'status': 'idle' }
  | { 'queryId': string; 'status': 'loading'; }
  | { 'evidence': Protocol.EvidencePayloadType; 'status': 'loaded'; }
  | { 'message': string; 'status': 'error'; };

type InsightResultType = {
  'columns': string[];
  'preset': string;
  'rows': Protocol.InsightRowType[];
};

type ExperimentResultType = {
  'analysis': Protocol.ExperimentAnalysisType;
  'rows': Protocol.ExperimentRowType[];
};

type GenSelectionType = {
  'format': FileFormat.Type;
  'platform': PlatformId.Type;
  'weightPct': number;
};

export type SchemaMappingProposalType = {
  'columns': Protocol.SchemaMappingColumnType[];
  'fileName': string;
  'fingerprintGuess': string | null;
  'inducedSchemaId': string;
  'uploadId': string;
};

export type SourceDetectionType = {
  'autoProceeded': boolean;
  'confidence': number;
  'detectedModel': string;
  'fileName': string;
  'recordType': string;
  'uploadId': string;
};

export type StageProgressType = { 'processed': number; 'total': number | undefined } | null;

export type StageContextType = {
  'embedProgress': StageProgressType;
  'loadProgress': StageProgressType;
  'phase': StagePhaseType;
  'reifyProgress': StageProgressType;
};

export type TableViewStateType = {
  'columnFilters': ColumnFiltersState;
  'pagination': PaginationState;
  'rowSelection': RowSelectionState;
  'sorting': SortingState;
};

/** A transient in-app notification rendered as a toast popup. */
export type ToastType = {
  'id': number;
  'message': string;
  'severity': 'critical' | 'high' | 'info';
};

// ── Machine enum consts ──────────────────────────────────────────────────────

export const AppVariant = Object.freeze({
  'empty': 'empty',
  'ingesting': 'ingesting',
  'ready': 'ready'
} as const);
export type AppVariantType = typeof AppVariant[keyof typeof AppVariant];

export const BottomTab = Object.freeze({
  'anomalies': 'anomalies',
  'data-gaps': 'data-gaps',
  'drilldown': 'drilldown',
  'experiments': 'experiments',
  'insights': 'insights',
  'pockets': 'pockets',
  'rejects': 'rejects'
} as const);
export type BottomTabType = typeof BottomTab[keyof typeof BottomTab];

export const MapMode = Object.freeze({
  '2d': '2d',
  '3d': '3d'
} as const);
export type MapModeType = typeof MapMode[keyof typeof MapMode];

export const StagePhase = Object.freeze({
  'embedding': 'embedding',
  'idle': 'idle',
  'loading': 'loading',
  'ready': 'ready',
  'reifying': 'reifying'
} as const);
export type StagePhaseType = typeof StagePhase[keyof typeof StagePhase];

export type AppStateType = {
  // Anomaly detection
  'anomalies': Anomaly.Type[];

  // Semantic ask
  'askHits': Protocol.SemanticHitType[];
  'blankFillRate': number | null;
  // Camera navigation
  'cameraTarget': { 'lat': number; 'lng': number; 'zoom': number } | null;

  'cap': number;

  /** Full pipeline config. `thresholds` and `weights` are convenience sub-views kept in sync. */
  'config': ConfigEntity.Type;
  'count': number;
  // Data gaps
  /** Per-pocket DataGap records, keyed by pocketId. */
  'dataGaps': Map<string, DataGap.Type[]>;

  /** Global surface warnings when entire data surfaces are absent. */
  'dataGlobalWarnings': string[];

  // Drilldown geo scope (from drilldown:map worker message)
  'drilldownMapScope': { 'points': Protocol.MapPointType[] } | null;

  'drilldownPocketId': string | null;

  // Drilldown
  'drilldownTree': Protocol.DrilldownGroupNodeType | null;

  // Evidence (cold path)
  'evidence': EvidenceLoadStateType;
  // Experiment analysis
  'experimentPending': Protocol.ExperimentAnalysisType | null;
  'experimentResult': ExperimentResultType | null;

  'groupBy': string[];
  'gzip': boolean;
  'heatmapTextures': { 'poison': ImageBitmap; 'scale': ImageBitmap } | null;

  // Ingest progress: keyed by uploadId
  'ingestProgress': Map<string, Protocol.IngestProgressType>;

  // Insights
  'insightCatalog': Protocol.PresetSummaryType[];
  'insightPendingPreset': string | null;
  'insightResult': InsightResultType | null;

  /** PocketIds whose totalCount is below the minimum confidence sample. */
  'lowSamplePocketIds': Set<string>;
  // Map mode
  'mapMode': MapModeType;
  // True once the basemap style has loaded (style.load → MAP_READY); gates
  // projection/camera changes so they never run before the style is ready.
  'mapReady': boolean;

  /** Myrm conversation turns loaded from the worker session graph. null = not yet loaded. */
  'myrmContextTurns': MyrmTurnType[] | null;

  /** Pending explain-request context string for Myrm. null = no pending request. */
  'myrmExplainRequest': string | null;

  // Narrative composed from evidence (null until evidence loads, cleared on selection change)
  'narrative': string | null;
  'palette': PaletteArtifact | null;

  /** Pending schema mapping proposals keyed by uploadId. */
  'pendingSchemaMapping': Map<string, SchemaMappingProposalType>;

  /** Detected source info keyed by uploadId. Includes both auto-proceeded and paused uploads. */
  'pendingSourceConfirm': Map<string, SourceDetectionType>;

  // Timeline playback
  'playCursorMs': number;

  'playState': PlayStateType;

  // Aggregate data
  'pockets': Map<string, Protocol.GeoSegmentMetricsType>;

  'recordCount': number;
  // Rejects
  'rejects': Protocol.RejectedRowType[];
  // Local-time scrubber: null = all hours, 0–23 = filter to that daypart
  'selectedDaypart': number | null;

  'selectedPocketId': string | null;

  // Generator config (DemoDataPanel state)
  'selections': GenSelectionType[];

  'stage': StageContextType;

  'tableViews': Record<string, TableViewStateType>;
  'targetCountries': string[];
  // Theme + derived palette
  'theme': { 'mode': 'dark' | 'light'; 'schema': string; 'seed': string };

  // Operator tuning
  'thresholds': Protocol.TierThresholdsType;
  'timeline': { 'buckets': Protocol.TimelineBucketType[]; 'range': { 'maxMs': number; 'minMs': number } } | null;
  // Transient toast notifications (e.g. anomaly alerts) + a monotonic id source
  'toasts': ToastType[];

  'toastSeq': number;

  // Trips animation
  'trips': Protocol.TripPathType[];
  'tripsPending': boolean;

  'tripsVisible': boolean;
  'ui': {
    'bottomTab': BottomTabType;
    'commandOpen': boolean;
    'sidebarOpen': boolean;
  };

  'variant': AppVariantType;
};
