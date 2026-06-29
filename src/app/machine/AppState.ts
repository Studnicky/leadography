/**
 * AppState — the single immutable state shape for the Leadography FSM.
 *
 * @module
 */

import type { ColumnFiltersState, PaginationState, RowSelectionState, SortingState } from '@tanstack/react-table';

import type { Anomaly } from '../../alerts/Anomaly.js';
import type { FileFormat } from '../../generators/types/FileFormat.js';
import type { PlatformId } from '../../generators/types/PlatformId.js';
import type { DataGap } from '../../schemas/analysis/DataGap.js';
import type { ConfigEntity } from '../../schemas/config/ConfigEntity.js';
import type { Protocol } from '../worker/protocol.js';
import type { PaletteArtifact } from '../theme/paletteTypes.js';

/** The three playback states for the timeline cursor. */
export type PlayStateType = 'idle' | 'paused' | 'playing';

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
  'phase': 'embedding' | 'idle' | 'loading' | 'ready' | 'reifying';
  'reifyProgress': StageProgressType;
};

export type TableViewState = {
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

  // Ingest progress: keyed by uploadId
  'ingestProgress': Map<string, Protocol.IngestProgressType>;

  // Insights
  'insightCatalog': Protocol.PresetSummaryType[];
  'insightPendingPreset': string | null;
  'insightResult': InsightResultType | null;

  /** PocketIds whose totalCount is below the minimum confidence sample. */
  'lowSamplePocketIds': Set<string>;
  // Map mode
  'mapMode': '2d' | '3d';
  // True once the basemap style has loaded (style.load → MAP_READY); gates
  // projection/camera changes so they never run before the style is ready.
  'mapReady': boolean;

  // Narrative composed from evidence (null until evidence loads, cleared on selection change)
  'narrative': string | null;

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

  'targetCountry': string | null;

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

  'variant': 'empty' | 'ingesting' | 'ready';

  // Theme + derived palette
  'theme': { 'mode': 'dark' | 'light'; 'schema': string; 'seed': string };
  'palette': PaletteArtifact | null;

  'tableViews': Record<string, TableViewState>;
  'ui': {
    'bottomTab': 'anomalies' | 'data-gaps' | 'drilldown' | 'experiments' | 'rejects';
    'commandOpen': boolean;
    'sidebarOpen': boolean;
  };
};
