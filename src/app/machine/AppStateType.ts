/**
 * AppStateType — the single immutable state shape for the Leadography FSM.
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
import type { CameraControlActionType } from './AppEvent.js';
import type { AppVariantType } from './AppVariantType.js';
import type { BottomTabType } from './BottomTabType.js';
import type { GeohashLodVisibilityType } from './GeohashLodVisibilityType.js';
import type { MapLayerVisibilityType } from './MapLayerVisibilityType.js';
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

/**
 * Shared query-lifecycle status for an async data projection (F-U-8) —
 * drilldown, insight, ask (semantic search), timeline, and experiment each
 * carry one of these. `loading`'s `queryId` is the staleness-guard token: a
 * result/error event whose `queryId` doesn't match the status currently
 * `loading` is a stale, out-of-order worker response and is dropped rather
 * than clobbering a newer query's state — the same pattern `evidence` and
 * `drilldownPendingQueryId` already established. `evidence` keeps its own
 * richer `EvidenceLoadStateType` (data embedded in the `loaded` variant)
 * rather than this generic shape, since its "ready" state carries the
 * evidence payload itself.
 *
 * The full contract, end to end: a `RUN_*`/`REQUEST_*`/`ASK_SEMANTIC`/
 * `SELECT_POCKET` event sets the matching status to `loading` with the
 * dispatched `queryId`; the worker's `QueryErrorGuard` (in `worker.ts`)
 * catches a thrown query handler and posts a `query:error` message, mapped
 * to the `QUERY_ERROR` event, which flips the matching status to `error` —
 * the same staleness guard applies, so an error for an already-superseded
 * query is dropped, not applied. A genuine `*_RESULT` event flips the status
 * to `ready`. Every panel that owns one of these projections renders the
 * shared `Spinner` primitive (`src/app/ui/Spinner.tsx`) while its status is
 * `loading` and a short error line while it is `error`.
 * `ProjectionNarration` (`src/app/myrm/ProjectionNarration.ts`) is the one
 * shared builder Myrm's chat narration uses to react to every projection's
 * started/ready/error transitions through a single dispatch path, rather
 * than a hand-written effect per panel.
 */
export type ProjectionStatusType =
  | { 'status': 'idle' }
  | { 'queryId': string; 'status': 'loading'; }
  | { 'status': 'ready' }
  | { 'message': string; 'status': 'error'; };

type InsightResultType = {
  'columns': string[];
  'preset': string;
  /** False when the graph index wasn't built yet at query time — see Protocol.InsightResultMsgType. */
  'ready': boolean;
  'rows': Protocol.InsightRowType[];
};

export type InsightHistoryEntryType = {
  'columns': string[];
  'id': string;
  'preset': string;
  'ranAt': number;
  'ready': boolean;
  'rows': Protocol.InsightRowType[];
};

type ExperimentResultType = {
  'analysis': Protocol.ExperimentAnalysisType;
  'rows': Protocol.ExperimentRowType[];
};

export type UiStateOwnershipKindType =
  | 'assistant-memory'
  | 'dismissible-result'
  | 'ephemeral-disclosure'
  | 'fsm-navigation'
  | 'reload-stable-preference'
  | 'remount-stable-view-cache'
  | 'transient-local-input';

export type AppUiStateType = {
  /**
   * FSM navigation: this is the rendered bottom drawer route. Sidebar, command
   * palette, hover, form draft, and legend-open presentation state remain local
   * until the shell renders a reducer-backed control for them.
   */
  'bottomTab': BottomTabType;
  /** Sticky session evidence that the operator used the drilldown controls. */
  'drilldownInteracted': boolean;
  /** Current left-rail drilldown focus target, driven by the FSM controller. */
  'leftRailFocus': 'filters' | null;
  /** Sticky session evidence that a bottom drawer tab has been opened. */
  'visitedBottomTabs': Partial<Record<BottomTabType, true>>;
};

export type ProfitActionWorkflowStatusType = 'approved' | 'done' | 'queued' | 'rejected';

export type ProfitActionWorkflowEntryType = {
  'note': string | null;
  'owner': string | null;
  'pocketId': string;
  'status': ProfitActionWorkflowStatusType;
  'updatedAt': number;
};

export type ProfitActionWorkflowAuditEntryType = ProfitActionWorkflowEntryType & {
  'previousStatus': ProfitActionWorkflowStatusType | null;
};

export type ConnectorRefreshStatusType = 'error' | 'idle' | 'paused' | 'running' | 'scheduled';

export type ConnectorRefreshJobType = {
  'enabled': boolean;
  'intervalMs': number;
  'lastMessage': string | null;
  'lastRunAt': number | null;
  'nextRunAt': number | null;
  'runCount': number;
  'source': 'sample-generator';
  'status': ConnectorRefreshStatusType;
};

export type BudgetActivationQueueEntryType = {
  'queuedAt': number;
  'request': BudgetActivationManifest.Type;
};

export type BudgetActivationRunEntryStatusType = 'executed' | 'failed' | 'skipped';

export type BudgetActivationRunEntryType = {
  'action': BudgetActivationManifest.Type['action'];
  'expectedImpact': number;
  'idempotencyKey': string;
  'message': string;
  'pocketId': string;
  'recommendedBudgetDelta': number;
  'source': string | null;
  'status': BudgetActivationRunEntryStatusType;
};

export type BudgetActivationRunType = {
  'entries': readonly BudgetActivationRunEntryType[];
  'executedAt': number;
  'expectedImpact': number;
  'failed': number;
  'id': string;
  'skipped': number;
  'succeeded': number;
  'total': number;
};

export type WorkerPersistenceStatusType = {
  'expiresAt': number | null;
  'message': string | null;
  'savedAt': number | null;
  'stateVersion': number | null;
  'status': Protocol.PersistenceStatusValueType;
};

/** One retained experiment run (F-PERF-11) — newest-first in AppStateType.experimentHistory, capped at EXPERIMENT_HISTORY_CAP. */
export type ExperimentHistoryEntryType = {
  'analysis': Protocol.ExperimentAnalysisType;
  'id': string;
  'ranAt': number;
  'rows': Protocol.ExperimentRowType[];
};

export type AppStateType = {
  'anomalies': Anomaly.Type[];

  'askHits': Protocol.SemanticHitType[];
  /** Query lifecycle for `askHits` (F-U-8) — see `ProjectionStatusType`. */
  'askStatus': ProjectionStatusType;

  'cameraCommand': { 'action': CameraControlActionType; 'nonce': number } | null;

  'cameraTarget': { 'lat': number; 'lng': number; 'transitionDurationMs'?: number; 'zoom': number } | null;

  'cap': number;

  /** Full pipeline config. `thresholds` is a convenience sub-view kept in sync. */
  'config': ConfigEntity.Type;

  /** Browser-side connector refresh job that reuses the normal ingest pipeline. */
  'connectorRefresh': ConnectorRefreshJobType;

  /** Per-pocket DataGap records, keyed by pocketId. */
  'dataGaps': Map<string, DataGap.Type[]>;
  /** Global surface warnings when entire data surfaces are absent. */
  'dataGlobalWarnings': string[];

  /** Absolute occurredAt window discovered from loaded ingest data. */
  'loadedDateWindow': { 'end': number | null; 'start': number | null } | null;

  /** Monotonic token for the loaded dataset and derived worker indexes. */
  'datasetGeneration': number;

  /** Latest drilldown config the app used for the active scope. */
  'drilldownConfig': DrillDownConfig.Type;

  'drilldownCounters': Protocol.DrilldownPayloadType['counters'] | null;

  'drilldownDiscovery': Protocol.DrilldownDiscoveryType | null;

  'drilldownMapScope': { 'points': Protocol.MapPointType[] } | null;

  /**
   * queryId of the most recently issued RUN_DRILLDOWN — a DRILLDOWN_RESULT
   * whose queryId doesn't match this is a stale, out-of-order worker
   * response and is dropped rather than clobbering newer state (F-S-10).
   */
  'drilldownPendingQueryId': string | null;

  /**
   * `payload.retainedCount` from the most recent DRILLDOWN_RESULT — how many
   * of the scope's records were actually found in the graph, vs.
   * `drilldownCounters.totalCount` (the scope's full, uncapped count). The
   * two only diverge when the session's retention cap evicted records before
   * they were reified (F-U-11); null before any result has landed.
   */
  'drilldownRetainedCount': number | null;

  /** Scope for the active drilldown result/request. */
  'drilldownScope': Protocol.DrilldownScopeType | null;

  /** Query lifecycle for drilldown (F-U-8) — see `ProjectionStatusType`. */
  'drilldownStatus': ProjectionStatusType;

  'drilldownTree': Protocol.DrilldownGroupNodeType | null;

  'evidence': EvidenceLoadStateType;

  'experimentHistory': ExperimentHistoryEntryType[];
  'experimentPending': Protocol.ExperimentAnalysisType | null;
  /**
   * Pocket a deep-link CTA asked experiment enrichments to highlight once
   * results arrive.
   */
  'experimentPreselectPocketId': string | null;
  'experimentResult': ExperimentResultType | null;
  /** Query lifecycle for experiment enrichment refreshes (F-U-8) — see `ProjectionStatusType`. */
  'experimentStatus': ProjectionStatusType;
  /** Demo-data generation config. All generation knobs in one place. */
  'genConfig': GenConfigEntity.Type;

  /**
   * Geohash-precision LOD aggregation overlay toggle state (F-map-geohash-lod)
   * — which of the two independent resolution tiers ('coarse'/'fine') are
   * eligible to render on the map. All-false is the default/quiet state (opt-in
   * overlay, unlike the tier-selection overlay which defaults all-true).
   * Reset
   * to all-false on `CLEARED`, preserved across `RETUNE`, same reset mechanics
   * as `layerVisibility`.
   */
  'geohashLod': GeohashLodVisibilityType;

  'graphFocusRequest': { 'nonce': number; 'pocketId': string } | null;

  'groupBy': string[];

  'ingestProgress': Map<string, Protocol.IngestProgressType>;

  'insightHistory': InsightHistoryEntryType[];
  'insightCatalog': Protocol.PresetSummaryType[];
  'insightPendingPreset': string | null;
  'insightResult': InsightResultType | null;
  /** Query lifecycle for insight preset runs (F-U-8) — see `ProjectionStatusType`. */
  'insightStatus': ProjectionStatusType;

  /**
   * Map legend "Encodings" tab toggle state (F-M-legend-2) — which optional
   * overlay layers (campaign-association arcs, tier heatmap, drilldown-scope
   * overlay) are shown on the map. All-true is the default/quiet state. Reset
   * to all-true on `CLEARED`, preserved across `RETUNE`, same semantics as
   * the tier-selection overlay. See `MapLayerVisibilityType`'s doc for why trips visibility
   * is tracked separately (`tripsVisible`) rather than folded in here.
   */
  'layerVisibility': MapLayerVisibilityType;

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

  /** Durable worker snapshot lifecycle reported by the worker persistence layer. */
  'persistenceStatus': WorkerPersistenceStatusType;

  /** Alert keys already surfaced for high-impact profit actions in this loaded dataset. */
  'profitAlertedActionKeys': Set<string>;
  /** Local dry-run activation handoffs queued for connector/server execution. */
  'budgetActivationQueue': BudgetActivationQueueEntryType[];
  /** Newest-first execution history for local dry-run activation batches. */
  'budgetActivationRuns': BudgetActivationRunType[];
  /** Operator approval/assignment state for profit-action recommendations. */
  'profitActionWorkflow': Map<string, ProfitActionWorkflowEntryType>;
  /** Newest-first audit trail of local workflow decisions. */
  'profitActionWorkflowAudit': ProfitActionWorkflowAuditEntryType[];

  'recordCount': number;
  'rejects': Protocol.RejectedRowType[];

  'selectedPocketId': string | null;

  'stage': StageContextType;

  /**
   * Remount-stable analytical view cache keyed by panel/table id. Sorting,
   * pagination, filters, and row selection survive panel remounts during the
   * current app state and reset on `CLEARED` with the rest of loaded data.
   */
  'tableViews': Record<string, TableViewStateType>;
  'theme': { 'mode': 'dark' | 'light'; 'schema': string; 'seeds': string[] };

  'thresholds': Protocol.TierThresholdsType;
  'timeline': { 'buckets': Protocol.TimelineBucketType[]; 'range': { 'maxMs': number; 'minMs': number } } | null;
  /** Query lifecycle for the timeline load (F-U-8) — see `ProjectionStatusType`. */
  'timelineStatus': ProjectionStatusType;
  'toasts': ToastType[];

  'toastSeq': number;

  'trips': Protocol.TripPathType[];
  'tripsPendingQueryId': string | null;
  'tripsPending': boolean;

  'tripsVisible': boolean;
  'ui': AppUiStateType;

  'variant': AppVariantType;
};
