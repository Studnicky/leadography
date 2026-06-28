/**
 * AppState — the single immutable state shape for the Leadography FSM.
 *
 * @module
 */

import type { FileFormat } from '../../generators/types/FileFormat.js';
import type { PlatformId } from '../../generators/types/PlatformId.js';
import type { ConfigEntity } from '../../schemas/config/ConfigEntity.js';
import type { Protocol } from '../worker/protocol.js';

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

type GenSelectionType = {
  'format': FileFormat.Type;
  'platform': PlatformId.Type;
  'weightPct': number;
};

export type StageProgressType = { 'processed': number; 'total': number | undefined } | null;

export type StageContextType = {
  'embedProgress': StageProgressType;
  'loadProgress': StageProgressType;
  'phase': 'embedding' | 'idle' | 'loading' | 'ready' | 'reifying';
  'reifyProgress': StageProgressType;
};

export type AppStateType = {
  // Semantic ask
  'askHits': Protocol.SemanticHitType[];

  // Camera navigation
  'cameraTarget': { 'lat': number; 'lng': number; 'zoom': number } | null;

  'cap': number;

  /** Full pipeline config. `thresholds` and `weights` are convenience sub-views kept in sync. */
  'config': ConfigEntity.Type;

  'count': number;
  'drilldownPocketId': string | null;
  // Drilldown
  'drilldownTree': Protocol.DrilldownGroupNodeType | null;

  // Evidence (cold path)
  'evidence': EvidenceLoadStateType;

  'groupBy': string[];
  'gzip': boolean;
  // Ingest progress: keyed by uploadId
  'ingestProgress': Map<string, Protocol.IngestProgressType>;

  // Insights
  'insightCatalog': Protocol.PresetSummaryType[];
  'insightPendingPreset': string | null;
  'insightResult': InsightResultType | null;

  // Map mode
  'mapMode': '2d' | '3d';
  // True once the basemap style has loaded (style.load → MAP_READY); gates
  // projection/camera changes so they never run before the style is ready.
  'mapReady': boolean;

  // Aggregate data
  'pockets': Map<string, Protocol.GeoSegmentMetricsType>;

  'recordCount': number;

  // Rejects
  'rejects': Protocol.RejectedRowType[];

  'selectedPocketId': string | null;
  // Generator config (DemoDataPanel state)
  'selections': GenSelectionType[];

  'stage': StageContextType;

  // Operator tuning
  'thresholds': Protocol.TierThresholdsType;

  'variant': 'empty' | 'ingesting' | 'ready';
};
