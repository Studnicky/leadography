/**
 * AppStateType — the single immutable state shape for the Leadography FSM.
 *
 * @module
 */

import type { Anomaly } from '../../alerts/Anomaly.js';
import type { MyrmTurnType } from '../../myrm/MyrmTurn.js';
import type { DataGap } from '../../schemas/analysis/DataGap.js';
import type { ConfigEntity } from '../../schemas/config/ConfigEntity.js';
import type { GenConfigEntity } from '../../schemas/config/GenConfigEntity.js';
import type { PaletteArtifactType } from '../theme/paletteTypes.js';
import type { Protocol } from '../worker/protocol.js';
import type { CameraControlActionType } from './AppEvent.js';
import type { AppVariantType } from './AppVariantType.js';
import type { BottomTabType } from './BottomTabType.js';
import type { MapModeType } from './MapModeType.js';
import type { PlayStateType } from './PlayStateType.js';
import type { SchemaMappingProposalType } from './SchemaMappingProposalType.js';
import type { SourceDetectionType } from './SourceDetectionType.js';
import type { StageContextType } from './StageContextType.js';
import type { TableViewStateType } from './TableViewStateType.js';
import type { ToastType } from './ToastType.js';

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

export type AppStateType = {
  'anomalies': Anomaly.Type[];

  'askHits': Protocol.SemanticHitType[];

  'cameraCommand': { 'action': CameraControlActionType; 'nonce': number } | null;

  'cameraTarget': { 'lat': number; 'lng': number; 'zoom': number } | null;

  'cap': number;

  /** Full pipeline config. `thresholds` and `weights` are convenience sub-views kept in sync. */
  'config': ConfigEntity.Type;

  /** Per-pocket DataGap records, keyed by pocketId. */
  'dataGaps': Map<string, DataGap.Type[]>;
  /** Global surface warnings when entire data surfaces are absent. */
  'dataGlobalWarnings': string[];

  'drilldownCounters': Protocol.DrilldownPayloadType['counters'] | null;

  'drilldownMapScope': { 'points': Protocol.MapPointType[] } | null;

  'drilldownPocketId': string | null;

  'drilldownTree': Protocol.DrilldownGroupNodeType | null;

  'evidence': EvidenceLoadStateType;

  'experimentPending': Protocol.ExperimentAnalysisType | null;
  'experimentResult': ExperimentResultType | null;
  /** Demo-data generation config. All generation knobs in one place. */
  'genConfig': GenConfigEntity.Type;

  'graphFocusRequest': { 'nonce': number; 'pocketId': string } | null;

  'groupBy': string[];

  'ingestProgress': Map<string, Protocol.IngestProgressType>;

  'insightCatalog': Protocol.PresetSummaryType[];
  'insightPendingPreset': string | null;
  'insightResult': InsightResultType | null;

  'llmBackendCommand': { 'backend': string; 'kind': 'set'; 'nonce': number } | { 'kind': 'recheck'; 'nonce': number } | null;

  /** PocketIds whose totalCount is below the minimum confidence sample. */
  'lowSamplePocketIds': Set<string>;
  'mapMode': MapModeType;
  'mapReady': boolean;

  /** Myrm conversation turns loaded from the worker session graph. null = not yet loaded. */
  'myrmContextTurns': MyrmTurnType[] | null;

  /** Pending explain-request context string for Myrm. null = no pending request. */
  'myrmExplainRequest': string | null;

  'narrative': string | null;
  'palette': PaletteArtifactType | null;

  /** Pending schema mapping proposals keyed by uploadId. */
  'pendingSchemaMapping': Map<string, SchemaMappingProposalType>;

  /** Detected source info keyed by uploadId. Includes both auto-proceeded and paused uploads. */
  'pendingSourceConfirm': Map<string, SourceDetectionType>;

  'playCursorMs': number;

  'playState': PlayStateType;

  'pockets': Map<string, Protocol.GeoSegmentMetricsType>;

  'recordCount': number;
  'rejects': Protocol.RejectedRowType[];
  'selectedDaypart': number | null;

  'selectedPocketId': string | null;

  'stage': StageContextType;

  'tableViews': Record<string, TableViewStateType>;
  'theme': { 'mode': 'dark' | 'light'; 'schema': string; 'seed': string };

  'thresholds': Protocol.TierThresholdsType;
  'timeline': { 'buckets': Protocol.TimelineBucketType[]; 'range': { 'maxMs': number; 'minMs': number } } | null;
  'toasts': ToastType[];

  'toastSeq': number;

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
