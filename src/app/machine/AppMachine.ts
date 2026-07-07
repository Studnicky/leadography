/**
 * AppMachine — FSM for the Leadography app.
 *
 * Uses a dispatch map (not switch) for all event reducers. Reducers are pure
 * functions; side effects are emitted as AppEffectType descriptors for the
 * runtime effect handler to interpret.
 *
 * @module
 */

import type { FsmStepType } from '@studnicky/fsm';

import { StateMachine } from '@studnicky/fsm';

import type { DataGap } from '../../schemas/analysis/DataGap.js';
import type { SharedDataFilterCombinedType } from '../lib/SharedDataFilterCombinedType.js';
import type { Protocol } from '../worker/protocol.js';
import type { AppEffectType } from './AppEffect.js';
import type { AppEventType } from './AppEvent.js';
import type {
  AppStateType,
  BudgetActivationRunEntryType,
  BudgetActivationRunType,
  ExperimentHistoryEntryType,
  InsightHistoryEntryType,
  ProfitActionWorkflowAuditEntryType,
  ProfitActionWorkflowEntryType
} from './AppStateType.js';
import type { SchemaMappingProposalType } from './SchemaMappingProposalType.js';
import type { SourceDetectionType } from './SourceDetectionType.js';
import type { TableViewStateType } from './TableViewStateType.js';
import type { ToastType } from './ToastType.js';

import { DrillDownConfig } from '../../drilldown/schema/DrillDownConfig.js';
import { ConfigEntity } from '../../schemas/config/ConfigEntity.js';
import { GenConfigEntity } from '../../schemas/config/GenConfigEntity.js';
import { BudgetActivationManifest } from '../../schemas/ops/BudgetActivationManifest.js';
import { DrilldownScope } from '../drilldown/DrilldownScope.js';
import { ProfitActions } from '../ops/ProfitActions.js';
import { ColorSeed } from '../theme/ColorSeed.js';
import { StagePhaseGate } from './StagePhaseGate.js';

// ── Constants ─────────────────────────────────────────────────────────────

const DEFAULT_TABLE_VIEW: TableViewStateType = {
  'columnFilters': [],
  'pagination': { 'pageIndex': 0, 'pageSize': 25 },
  'rowSelection': {},
  'sorting': []
};

// `RejectPanel` only ever renders the most recent 50 rejects — retaining far
// more than that in state buys nothing and lets `rejects` grow unbounded
// across a long, high-reject-rate ingest.
const REJECTS_CAP = 1000;

// Experiment history (F-PERF-11) — newest-first, retains the most recent
// this-many runs across all analysis types combined.
const EXPERIMENT_HISTORY_CAP = 40;
const INSIGHT_HISTORY_CAP = 64;
const PROFIT_ACTION_WORKFLOW_AUDIT_CAP = 500;
const BUDGET_ACTIVATION_RUN_HISTORY_CAP = 40;
const DEFAULT_CONNECTOR_REFRESH_INTERVAL_MS = 15 * 60 * 1000;
const PROFIT_ALERT_BATCH_LIMIT = 3;
const TOAST_ACTIVE_CAP = 5;
const PROFIT_ALERT_MIN_EXPECTED_IMPACT = 1000;
const PROFIT_ALERT_CRITICAL_EXPECTED_IMPACT = 10000;

type DrilldownFilterRuleType = NonNullable<DrillDownConfig.Type['filter']>[number];
type DrilldownDateFilterRuleType = Extract<DrilldownFilterRuleType, { 'type': 'date' }>;

function isDateFilterRule(rule: DrilldownFilterRuleType): rule is DrilldownDateFilterRuleType {
  return rule.type === 'date';
}

function msOfIso(value: string | undefined): number | null {
  if (value === undefined) { return null; }
  const ms = new Date(value).getTime();
  return Number.isFinite(ms) ? ms : null;
}

function mergeDateWindow(
  current: { 'end': number | null; 'start': number | null } | null,
  next: { 'end': number | null; 'start': number | null } | null
): { 'end': number | null; 'start': number | null } | null {
  if (next === null) {
    return current;
  }
  if (current === null) {
    return { ...next };
  }
  return {
    'end': current.end === null ? next.end : next.end === null ? current.end : Math.max(current.end, next.end),
    'start': current.start === null ? next.start : next.start === null ? current.start : Math.min(current.start, next.start)
  };
}

function drilldownFilterState(scope: Protocol.DrilldownScopeType | null): SharedDataFilterCombinedType {
  const result = DrilldownScope.filterState(scope);
  return result;
}

function markDrilldownInteracted(state: AppStateType): AppStateType['ui'] {
  return state.ui.drilldownInteracted
    ? state.ui
    : { ...state.ui, 'drilldownInteracted': true };
}

function enqueueToast(toasts: readonly ToastType[], toast: ToastType): ToastType[] {
  return [...toasts, toast].slice(-TOAST_ACTIVE_CAP);
}

function visitBottomTab(state: AppStateType, tab: AppStateType['ui']['bottomTab']): AppStateType['ui'] {
  if (state.ui.bottomTab === tab && state.ui.visitedBottomTabs[tab] === true) {
    return state.ui;
  }
  return {
    ...state.ui,
    'bottomTab': tab,
    'visitedBottomTabs': { ...state.ui.visitedBottomTabs, [tab]: true }
  };
}

function focusLeftRail(state: AppStateType, section: AppStateType['ui']['leftRailFocus']): AppStateType['ui'] {
  if (state.ui.leftRailFocus === section) {
    return state.ui;
  }
  return { ...state.ui, 'leftRailFocus': section };
}

function budgetActivationRunMessage(run: BudgetActivationRunType): string {
  const parts = [`Processed ${run.succeeded.toLocaleString()} activation${run.succeeded === 1 ? '' : 's'}`];
  if (run.expectedImpact > 0) {
    parts.push(`covering ${run.expectedImpact.toLocaleString('en-US', { 'currency': 'USD', 'maximumFractionDigits': Math.abs(run.expectedImpact) >= 100 ? 0 : 2, 'style': 'currency' })} expected impact`);
  }
  if (run.failed > 0) {
    parts.push(`${run.failed.toLocaleString()} failed`);
  }
  if (run.skipped > 0) {
    parts.push(`${run.skipped.toLocaleString()} skipped`);
  }
  return `${parts.join('; ')}.`;
}

function firstDiscoveredDateProperty(state: AppStateType): string | null {
  const property = state.drilldownDiscovery?.availableProperties.find((candidate) => {
    return candidate.type === 'date' && candidate.bounds?.type === 'date';
  });
  return property?.name === 'occurredAt' ? 'occurredAtUtc' : property?.name ?? null;
}

function dateFilterProperty(state: AppStateType, requested: string | null): string | null {
  if (requested !== null) {
    return requested === 'occurredAt' ? 'occurredAtUtc' : requested;
  }
  const existing = state.drilldownConfig.filter?.find(isDateFilterRule);
  const existingProperty = existing?.property === 'occurredAt' ? 'occurredAtUtc' : existing?.property ?? null;
  return existingProperty ?? firstDiscoveredDateProperty(state) ?? (state.loadedDateWindow === null ? null : 'occurredAtUtc');
}

function insightLabelFor(state: AppStateType, preset: string): string {
  return state.insightCatalog.find((entry) => { return entry.id === preset; })?.label ?? preset;
}

function connectorRefreshNextRun(intervalMs: number, now: number = Date.now()): number {
  return now + Math.max(60_000, intervalMs);
}

function profitAlertKey(pocket: Protocol.GeoSegmentMetricsType): string | null {
  const action = ProfitActions.of(pocket);
  return `${pocket.pocketId}:${action.action}`;
}

function isProfitAlertCandidate(pocket: Protocol.GeoSegmentMetricsType): boolean {
  const action = ProfitActions.of(pocket);
  if (action.expectedImpact < PROFIT_ALERT_MIN_EXPECTED_IMPACT) { return false; }
  if (action.confidence < 0.5) { return false; }
  return action.action === 'cut' || action.action === 'negotiate' || action.action === 'scale';
}

function profitAlertSeverity(pocket: Protocol.GeoSegmentMetricsType): ToastType['severity'] {
  const action = ProfitActions.of(pocket);
  if (action.expectedImpact >= PROFIT_ALERT_CRITICAL_EXPECTED_IMPACT || action.risk === 'high') { return 'critical'; }
  return 'high';
}

function profitAlertMessage(pocket: Protocol.GeoSegmentMetricsType): string {
  const action = ProfitActions.of(pocket);
  const amount = action.expectedImpact.toLocaleString('en-US', {
    'currency': 'USD',
    'maximumFractionDigits': Math.abs(action.expectedImpact) >= 100 ? 0 : 2,
    'style': 'currency'
  });
  return `Profit action alert: ${action.action} ${pocket.source ?? 'unknown source'} / ${pocket.country} — ${amount} expected impact`;
}

function withoutDateFilters(config: DrillDownConfig.Type, property: string | null): DrillDownConfig.Type {
  const retained = (config.filter ?? []).filter((filter) => {
    return filter.type !== 'date' || (property !== null && filter.property !== property);
  });
  if (retained.length === 0) {
    const { 'filter': _ignored, ...rest } = config;
    return rest;
  }
  return { ...config, 'filter': retained };
}

function withDateRange(config: DrillDownConfig.Type, property: string, start: number | null, end: number | null): DrillDownConfig.Type {
  const base = withoutDateFilters(config, property);
  if (start === null && end === null) {
    return base;
  }
  const rule: DrilldownDateFilterRuleType = {
    'property': property,
    'type': 'date'
  };
  if (start !== null) {
    rule.min = new Date(start).toISOString();
  }
  if (end !== null) {
    rule.max = new Date(end).toISOString();
  }
  return {
    ...base,
    'filter': [...(base.filter ?? []), rule]
  };
}

function drilldownQueryStep(
  state: AppStateType,
  queryId: string,
  scope: Protocol.DrilldownScopeType,
  config: DrillDownConfig.Type,
  force: boolean = false
): FsmStepType<AppStateType, AppEffectType> {
  const shouldSkipDuplicate =
    !force &&
    state.drilldownScope !== null
    && DrilldownScope.signature(state.drilldownScope) === DrilldownScope.signature(scope)
    && JSON.stringify(state.drilldownConfig) === JSON.stringify(config)
    && (state.drilldownStatus.status === 'loading' || state.drilldownStatus.status === 'ready');
  if (shouldSkipDuplicate) {
    return { 'effects': [], 'state': state };
  }

  const message: Protocol.QueryMsgType = {
    'drilldownConfig': config,
    'queryId': queryId,
    'queryVariant': 'drilldown',
    'scope': scope,
    'type': 'query'
  };
  return {
    'effects': [{ 'message': message, 'variant': 'sendWorker' }],
    'state': {
      ...state,
      'drilldownConfig': config,
      'drilldownDiscovery': null,
      'drilldownPendingQueryId': queryId,
      'drilldownScope': scope,
      'drilldownStatus': { 'queryId': queryId, 'status': 'loading' }
    }
  };
}

// ── Initial state factory ──────────────────────────────────────────────────

class InitialState {
  static make(): AppStateType {
    return {
      'anomalies': [],
      'askHits': [],
      'askStatus': { 'status': 'idle' },
      'cameraCommand': null,
      'cameraTarget': null,
      'cap': 10_000,
      'config': ConfigEntity.CONFIG_DEFAULTS,
      'connectorRefresh': {
        'enabled': false,
        'intervalMs': DEFAULT_CONNECTOR_REFRESH_INTERVAL_MS,
        'lastMessage': null,
        'lastRunAt': null,
        'nextRunAt': null,
        'runCount': 0,
        'source': 'sample-generator',
        'status': 'idle'
      },
      'dataGaps': new Map<string, DataGap.Type[]>(),
      'dataGlobalWarnings': [],
      'loadedDateWindow': null,
      'datasetGeneration': 0,
      'drilldownConfig': DrillDownConfig.DEFAULT,
      'drilldownCounters': null,
      'drilldownDiscovery': null,
      'drilldownMapScope': null,
      'drilldownPendingQueryId': null,
      'drilldownRetainedCount': null,
      'drilldownScope': DrilldownScope.all(),
      'drilldownStatus': { 'status': 'idle' },
      'drilldownTree': null,
      'evidence': { 'status': 'idle' },
      'experimentHistory': [],
      'experimentPending': null,
      'experimentPreselectPocketId': null,
      'experimentResult': null,
      'experimentStatus': { 'status': 'idle' },
      'genConfig': GenConfigEntity.DEFAULTS,
      'geohashLod': { 'coarse': false, 'fine': false },
      'graphFocusRequest': null,
      'groupBy': [],
      'ingestProgress': new Map(),
      'insightHistory': [],
      'insightCatalog': [],
      'insightPendingPreset': null,
      'insightResult': null,
      'insightStatus': { 'status': 'idle' },
      'layerVisibility': { 'arcs': true, 'drilldownScope': true, 'heatmap': true },
      'llmBackendCommand': null,
      'lowSamplePocketIds': new Set<string>(),
      'mapMode': '2d',
      'mapReady': false,
      'myrmContextTurns': null,
      'myrmExplainRequest': null,
      'narrative': null,
      'palette': null,
      'pendingSchemaMapping': new Map<string, SchemaMappingProposalType>(),
      'pendingSourceConfirm': new Map<string, SourceDetectionType>(),
      'persistenceStatus': {
        'expiresAt': null,
        'message': 'No durable worker snapshot found.',
        'savedAt': null,
        'stateVersion': null,
        'status': 'ready'
      },
      'playCursorMs': 0,
      'playState': 'idle',
      'pockets': new Map(),
      'profitAlertedActionKeys': new Set<string>(),
      'budgetActivationQueue': [],
      'budgetActivationRuns': [],
      'profitActionWorkflow': new Map<string, ProfitActionWorkflowEntryType>(),
      'profitActionWorkflowAudit': [],
      'recordCount': 0,
      'rejects': [],
      'selectedPocketId': null,
      'stage': { 'embedProgress': null, 'loadProgress': null, 'phase': 'idle', 'reifyProgress': null },
      'tableViews': {},
      'theme': { 'mode': 'dark', 'schema': 'leadography', 'seeds': [...ColorSeed.DEFAULT_SEEDS] },
      'thresholds': ConfigEntity.CONFIG_DEFAULTS.tierThresholds,
      'timeline': null,
      'timelineStatus': { 'status': 'idle' },
      'toasts': [],
      'toastSeq': 0,
      'trips': [],
      'tripsPendingQueryId': null,
      'tripsPending': false,
      'tripsVisible': false,
      'ui': { 'bottomTab': 'pockets', 'drilldownInteracted': false, 'leftRailFocus': null, 'visitedBottomTabs': { 'pockets': true } },
      'variant': 'empty'
    };
  }
}

// ── QUERY_ERROR dispatch (F-U-8) ─────────────────────────────────────────────

type QueryErrorEventType = Extract<AppEventType, { 'type': 'QUERY_ERROR' }>;
type QueryErrorStepType = FsmStepType<AppStateType, AppEffectType>;

/**
 * One handler per projection, dispatched by `event.projection` (a Record
 * lookup, not a switch, per this file's own dispatch-map convention) — each
 * applies the same staleness guard every `*_RESULT` reducer already uses
 * before flipping that projection's status to `error`.
 */
class QueryErrorReducer {
  static ask(state: AppStateType, event: QueryErrorEventType): QueryErrorStepType {
    if (state.askStatus.status !== 'loading' || state.askStatus.queryId !== event.queryId) { return { 'effects': [], 'state': state }; }
    return { 'effects': [], 'state': { ...state, 'askStatus': { 'message': event.message, 'status': 'error' } } };
  }

  static drilldown(state: AppStateType, event: QueryErrorEventType): QueryErrorStepType {
    if (state.drilldownStatus.status !== 'loading' || state.drilldownStatus.queryId !== event.queryId) { return { 'effects': [], 'state': state }; }
    return { 'effects': [], 'state': { ...state, 'drilldownStatus': { 'message': event.message, 'status': 'error' } } };
  }

  static evidence(state: AppStateType, event: QueryErrorEventType): QueryErrorStepType {
    if (state.evidence.status !== 'loading' || state.evidence.queryId !== event.queryId) { return { 'effects': [], 'state': state }; }
    return { 'effects': [], 'state': { ...state, 'evidence': { 'message': event.message, 'status': 'error' } } };
  }

  static experiment(state: AppStateType, event: QueryErrorEventType): QueryErrorStepType {
    if (state.experimentStatus.status !== 'loading' || state.experimentStatus.queryId !== event.queryId) { return { 'effects': [], 'state': state }; }
    return { 'effects': [], 'state': { ...state, 'experimentPending': null, 'experimentStatus': { 'message': event.message, 'status': 'error' } } };
  }

  static insight(state: AppStateType, event: QueryErrorEventType): QueryErrorStepType {
    if (state.insightStatus.status !== 'loading' || state.insightStatus.queryId !== event.queryId) { return { 'effects': [], 'state': state }; }
    return { 'effects': [], 'state': { ...state, 'insightPendingPreset': null, 'insightStatus': { 'message': event.message, 'status': 'error' } } };
  }

  static timeline(state: AppStateType, event: QueryErrorEventType): QueryErrorStepType {
    if (state.timelineStatus.status !== 'loading' || state.timelineStatus.queryId !== event.queryId) { return { 'effects': [], 'state': state }; }
    return { 'effects': [], 'state': { ...state, 'timelineStatus': { 'message': event.message, 'status': 'error' } } };
  }
}

const QUERY_ERROR_HANDLERS: Record<
  QueryErrorEventType['projection'],
  (state: AppStateType, event: QueryErrorEventType) => QueryErrorStepType
> = {
  'ask': QueryErrorReducer.ask,
  'drilldown': QueryErrorReducer.drilldown,
  'evidence': QueryErrorReducer.evidence,
  'experiment': QueryErrorReducer.experiment,
  'insight': QueryErrorReducer.insight,
  'timeline': QueryErrorReducer.timeline
};

// ── Reducer dispatch map ───────────────────────────────────────────────────

type ReducerMapType = {
  [K in AppEventType['type']]: (
    state: AppStateType,
    event: Extract<AppEventType, { 'type': K }>
  ) => FsmStepType<AppStateType, AppEffectType>
};

const REDUCERS: ReducerMapType = {

  'AGGREGATE_DELTA': (state, event) => {
    const nextPockets = new Map(state.pockets);
    for (const p of event.pockets) {
      nextPockets.set(p.pocketId, p);
    }
    let recordCount = 0;
    for (const p of nextPockets.values()) {
      recordCount += p.count;
    }
    const nextAlertKeys = new Set(state.profitAlertedActionKeys);
    const alertPockets = event.pockets
      .filter((pocket) => {
        const key = profitAlertKey(pocket);
        return key !== null && !nextAlertKeys.has(key) && isProfitAlertCandidate(pocket);
      })
      .sort(ProfitActions.compareExpectedImpactDesc)
      .slice(0, PROFIT_ALERT_BATCH_LIMIT);
    let toastSeq = state.toastSeq;
    let toasts = state.toasts;
    for (const alertPocket of alertPockets) {
      const key = profitAlertKey(alertPocket);
      if (key !== null) { nextAlertKeys.add(key); }
      toasts = enqueueToast(toasts, {
        'id': toastSeq,
        'message': profitAlertMessage(alertPocket),
        'severity': profitAlertSeverity(alertPocket),
        'target': { 'pocketId': alertPocket.pocketId, 'tab': 'pockets' }
      });
      toastSeq += 1;
    }
    return {
      'effects': [],
      'state': {
        ...state,
        'datasetGeneration': state.datasetGeneration + 1,
        'pockets': nextPockets,
        'profitAlertedActionKeys': nextAlertKeys,
        'recordCount': recordCount,
        'toasts': toasts,
        'toastSeq': toastSeq
      }
    };
  },

  'ANOMALIES_DETECTED': (state, event) => {
    const severe = event.anomalies.filter((a) => {return a.severity === 'critical' || a.severity === 'high';});
    if (severe.length === 0) {
      return { 'effects': [], 'state': { ...state, 'anomalies': event.anomalies } };
    }
    const criticalCount = severe.filter((a) => {return a.severity === 'critical';}).length;
    const noun = severe.length === 1 ? 'anomaly' : 'anomalies';
    const suffix = criticalCount > 0 ? ` (${criticalCount} critical)` : '';
    const toast: ToastType = {
      'id': state.toastSeq,
      'message': `${severe.length} traffic ${noun} detected${suffix}`,
      'severity': criticalCount > 0 ? 'critical' : 'high'
    };
    return {
      'effects': [],
      'state': { ...state, 'anomalies': event.anomalies, 'toasts': enqueueToast(state.toasts, toast), 'toastSeq': state.toastSeq + 1 }
    };
  },

  'ASK_SEMANTIC': (state, event) => {
    const topK = event.topK;
    const message: Protocol.SemanticQueryMsgType = topK !== undefined
      ? { 'queryId': event.queryId, 'queryText': event.queryText, 'topK': topK, 'type': 'semantic:query' }
      : { 'queryId': event.queryId, 'queryText': event.queryText, 'type': 'semantic:query' };
    return {
      'effects': [{ 'message': message, 'variant': 'sendWorker' }],
      'state': { ...state, 'askStatus': { 'queryId': event.queryId, 'status': 'loading' } }
    };
  },

  'CAMERA_CONTROL': (state, event) => {return {
    'effects': [],
    'state': {
      ...state,
      'cameraCommand': { 'action': event.action, 'nonce': state.cameraCommand === null ? 1 : state.cameraCommand.nonce + 1 }
    }
  };},

  'CLEAR': (state) => {return {
    'effects': [
      { 'message': { 'type': 'clear' }, 'variant': 'sendWorker' },
      { 'variant': 'myrmClearContext' }
    ],
    'state': { ...state, 'cameraTarget': null }
  };},

  'CLEAR_MYRM_EXPLAIN': (state) => {return {
    'effects': [],
    'state': { ...state, 'myrmExplainRequest': null }
  };},

  'CLEARED': (state) => {return {
    'effects': [],
    'state': {
      ...InitialState.make(),
      'cap': state.cap,
      'config': state.config,
      'connectorRefresh': state.connectorRefresh,
      'genConfig': state.genConfig,
      'insightCatalog': state.insightCatalog,
      'mapMode': state.mapMode,
      'mapReady': state.mapReady,
      'palette': state.palette,
      'pendingSchemaMapping': new Map<string, SchemaMappingProposalType>(),
      'pendingSourceConfirm': new Map<string, SourceDetectionType>(),
      'datasetGeneration': state.datasetGeneration + 1,
      'stage': { 'embedProgress': null, 'loadProgress': null, 'phase': 'idle', 'reifyProgress': null },
      'theme': state.theme,
      'thresholds': state.thresholds
      // drilldownMapScope, timeline, playState, playCursorMs all reset by InitialState.make()
    }
  };},

  'CONFIRM_MAPPING': (state, event) => {
    const nextPending = new Map(state.pendingSchemaMapping);
    nextPending.delete(event.uploadId);
    const msg: Protocol.ConfirmMappingMsgType = {
      'mapping': event.mapping,
      'type': 'confirm-mapping',
      'uploadId': event.uploadId
    };
    return {
      'effects': [{ 'message': msg, 'variant': 'sendWorker' }],
      'state': { ...state, 'pendingSchemaMapping': nextPending }
    };
  },

  'CONFIRM_SOURCE': (state, event) => {
    const nextPending = new Map(state.pendingSourceConfirm);
    nextPending.delete(event.uploadId);
    const msg: Protocol.ConfirmSourceMsgType = {
      'model': event.model,
      'type': 'confirm-source',
      'uploadId': event.uploadId
    };
    return {
      'effects': [{ 'message': msg, 'variant': 'sendWorker' }],
      'state': { ...state, 'pendingSourceConfirm': nextPending }
    };
  },

  'DATA_GAPS': (state, event) => {
    const nextDataGaps = new Map<string, DataGap.Type[]>();
    for (const gap of event.gaps) {
      const existing = nextDataGaps.get(gap.pocketId) ?? [];
      existing.push(gap);
      nextDataGaps.set(gap.pocketId, existing);
    }
    return {
      'effects': [],
      'state': {
        ...state,
        'dataGaps': nextDataGaps,
        'dataGlobalWarnings': event.globalWarnings,
        'lowSamplePocketIds': new Set(event.lowSamplePocketIds)
      }
    };
  },

  'DISMISS_TOAST': (state, event) => {return {
    'effects': [],
    'state': { ...state, 'toasts': state.toasts.filter((t) => {return t.id !== event.id;}) }
  };},

  'DRILLDOWN_MAP_RESULT': (state, event) => {return {
    'effects': [],
    'state': { ...state, 'drilldownMapScope': { 'points': event.points } }
  };},

  'DRILLDOWN_RESULT': (state, event) => {
    // F-S-10: RUN_DRILLDOWN can be dispatched again (a new pocket, a re-group)
    // before an earlier query's worker response arrives. Drop any response
    // whose queryId doesn't match the most recently issued one instead of
    // letting an out-of-order stale result clobber newer drilldown state.
    if (event.queryId !== state.drilldownPendingQueryId) {
      return { 'effects': [], 'state': state };
    }
    const payload = event.payload;
    if (payload === null) {
      // F-U-8: a real (non-stale) result with no data still resolves the
      // query — drilldownStatus must leave 'loading' so a spinner doesn't
      // spin forever over a pocket that genuinely has no records.
      return { 'effects': [], 'state': { ...state, 'drilldownStatus': { 'status': 'ready' } } };
    }
    return {
      'effects': [],
      'state': {
        ...state,
        'drilldownConfig': payload.discovery.selectedGrouping.length > 0
          ? DrilldownScope.configForGrouping(payload.discovery.selectedGrouping, state.drilldownConfig)
          : state.drilldownConfig,
        'drilldownCounters': payload.counters,
        'drilldownDiscovery': payload.discovery,
        'drilldownMapScope': null,
        'drilldownRetainedCount': payload.retainedCount,
        'drilldownScope': payload.scope,
        'drilldownStatus': { 'status': 'ready' },
        'drilldownTree': payload.groupRoot,
        'groupBy': payload.discovery.selectedGrouping
      }
    };
  },

  'EMBED_COMPLETE': (state) => {
    const connectorRefresh = state.connectorRefresh.status === 'running'
      ? {
        ...state.connectorRefresh,
        'lastMessage': 'Connector refresh completed through the ingest pipeline.',
        'nextRunAt': state.connectorRefresh.enabled ? connectorRefreshNextRun(state.connectorRefresh.intervalMs) : null,
        'status': state.connectorRefresh.enabled ? 'scheduled' as const : 'idle' as const
      }
      : state.connectorRefresh;
    return {
      'effects': [],
      'state': { ...state, 'connectorRefresh': connectorRefresh, 'stage': { ...state.stage, 'embedProgress': null, 'phase': 'ready' } }
    };
  },

  'EMBED_PROGRESS': (state, event) => {return {
    'effects': [],
    'state': { ...state, 'stage': { ...state.stage, 'embedProgress': { 'processed': event.processed, 'total': event.total } } }
  };},

  'EVIDENCE_RESULT': (state, event) => {
    // F-S-10: same staleness guard as DRILLDOWN_RESULT — SELECT_POCKET can be
    // dispatched again before an earlier query's worker response arrives, so
    // a response that doesn't match the currently-loading queryId is dropped
    // rather than clobbering newer evidence state.
    const pendingQueryId = state.evidence.status === 'loading' ? state.evidence.queryId : null;
    if (event.queryId !== pendingQueryId) {
      return { 'effects': [], 'state': state };
    }
    const payload = event.payload;
    if (payload === null) {
      return {
        'effects': [],
        'state': { ...state, 'evidence': { 'status': 'idle' as const }, 'narrative': null }
      };
    }
    return {
      'effects': [{ 'evidence': payload, 'variant': 'composeNarrative' as const }],
      'state': { ...state, 'evidence': { 'evidence': payload, 'status': 'loaded' as const } }
    };
  },

  'EXPERIMENT_RESULT': (state, event) => {
    // F-U-8: same staleness guard as the other projections.
    const isAuto = event.auto === true;
    if (!isAuto && (state.experimentStatus.status !== 'loading' || event.queryId !== state.experimentStatus.queryId)) {
      return { 'effects': [], 'state': state };
    }
    const entry: ExperimentHistoryEntryType = {
      'analysis': event.analysis,
      'id': crypto.randomUUID(),
      'ranAt': Date.now(),
      'rows': event.rows
    };
    const nextStatus = isAuto && state.experimentStatus.status === 'loading'
      ? state.experimentStatus
      : { 'status': 'ready' as const };
    return {
      'effects': [],
      'state': {
        ...state,
        'experimentHistory': [entry, ...state.experimentHistory].slice(0, EXPERIMENT_HISTORY_CAP),
        'experimentPending': isAuto ? state.experimentPending : null,
        'experimentResult': { 'analysis': event.analysis, 'rows': event.rows },
        'experimentStatus': nextStatus
      }
    };
  },

  'FLY_TO': (state, event) => {return {
    'effects': [],
    'state': { ...state, 'cameraTarget': { 'lat': event.lat, 'lng': event.lng, 'zoom': event.zoom } }
  };},

  'FOCUS_POCKET': (state, event) => {return {
    'effects': [],
    'state': {
      ...state,
      'graphFocusRequest': { 'nonce': (state.graphFocusRequest?.nonce ?? 0) + 1, 'pocketId': event.pocketId }
    }
  };},

  'GEN_CONFIG_CHANGE': (state, event) => {
    const patch = event.genConfig;
    // blankFillRate is the only nullable field — `in` check distinguishes null (clear
    // override) from undefined (not in patch). All other fields use `??` safely.
    const merged: GenConfigEntity.Type = {
      'anchorJitterDeg': patch.anchorJitterDeg ?? state.genConfig.anchorJitterDeg,
      'approvalRateTierA': patch.approvalRateTierA ?? state.genConfig.approvalRateTierA,
      'approvalRateTierB': patch.approvalRateTierB ?? state.genConfig.approvalRateTierB,
      'blankFillRate': 'blankFillRate' in patch ? patch.blankFillRate ?? null : state.genConfig.blankFillRate,
      'count': patch.count ?? state.genConfig.count,
      'emptyRateMax': patch.emptyRateMax ?? state.genConfig.emptyRateMax,
      'emptyRateMin': patch.emptyRateMin ?? state.genConfig.emptyRateMin,
      'geoClusterProb': patch.geoClusterProb ?? state.genConfig.geoClusterProb,
      'geoTierBias': patch.geoTierBias ?? state.genConfig.geoTierBias,
      'gzip': patch.gzip ?? state.genConfig.gzip,
      'payoutMax': patch.payoutMax ?? state.genConfig.payoutMax,
      'payoutMin': patch.payoutMin ?? state.genConfig.payoutMin,
      'revenueMax': patch.revenueMax ?? state.genConfig.revenueMax,
      'revenueMin': patch.revenueMin ?? state.genConfig.revenueMin,
      'seed': patch.seed ?? state.genConfig.seed,
      'selections': patch.selections ?? state.genConfig.selections,
      'targetCountries': patch.targetCountries ?? state.genConfig.targetCountries
    };
    return {
      'effects': [],
      'state': { ...state, 'genConfig': merged }
    };
  },

  'GENERATE_DOWNLOAD': (state) => {return {
    'effects': [{ 'genConfig': state.genConfig, 'variant': 'streamDownload' }],
    'state': state
  };},

  'GENERATE_INGEST': (state) => {return {
    'effects': [{ 'genConfig': state.genConfig, 'variant': 'generateAndIngest' }],
    'state': { ...state, 'stage': { ...state.stage, 'phase': 'loading' } }
  };},

  'INGEST_ERROR': (state, event) => {
    const toast: ToastType = {
      'id': state.toastSeq,
      'message': `Ingest failed at ${event.stage} stage — ${event.message}`,
      'severity': 'critical'
    };
    const connectorRefresh = state.connectorRefresh.status === 'running'
      ? {
        ...state.connectorRefresh,
        'lastMessage': `Connector refresh failed at ${event.stage}: ${event.message}`,
        'nextRunAt': state.connectorRefresh.enabled ? connectorRefreshNextRun(state.connectorRefresh.intervalMs) : null,
        'status': 'error' as const
      }
      : state.connectorRefresh;
    return {
      'effects': [],
      'state': {
        ...state,
        'connectorRefresh': connectorRefresh,
        'stage': { 'embedProgress': null, 'loadProgress': null, 'phase': 'error', 'reifyProgress': null },
        'toasts': enqueueToast(state.toasts, toast),
        'toastSeq': state.toastSeq + 1
      }
    };
  },

  'INGEST_PROGRESS': (state, event) => {
    const nextProgress = new Map(state.ingestProgress);
    nextProgress.set(event.progress.uploadId, event.progress);
    return { 'effects': [], 'state': { ...state, 'ingestProgress': nextProgress } };
  },

  'INSIGHT_CATALOG': (state, event) => {return {
    'effects': [],
    'state': { ...state, 'insightCatalog': event.presets }
  };},

  'INSIGHT_RESULT': (state, event) => {
    // F-U-8: same staleness guard as the other projections.
    const isAuto = event.auto === true;
    if (!isAuto && (state.insightStatus.status !== 'loading' || event.queryId !== state.insightStatus.queryId)) {
      return { 'effects': [], 'state': state };
    }
    const presetLabel = insightLabelFor(state, event.preset);
    const entry: InsightHistoryEntryType = {
      'columns': event.columns,
      'id': crypto.randomUUID(),
      'preset': presetLabel,
      'ranAt': Date.now(),
      'ready': event.ready,
      'rows': event.rows
    };
    return {
      'effects': [],
      'state': {
        ...state,
        'insightHistory': [entry, ...state.insightHistory].slice(0, INSIGHT_HISTORY_CAP),
        'insightPendingPreset': isAuto ? state.insightPendingPreset : null,
        'insightResult': {
          'columns': event.columns,
          'preset': presetLabel,
          'ready': event.ready,
          'rows': event.rows
        },
        'insightStatus': { 'status': 'ready' }
      }
    };
  },

  'LOAD_COMPLETE': (state, event) => {return {
    'effects': [],
    'state': {
      ...state,
      'loadedDateWindow': mergeDateWindow(state.loadedDateWindow, event.dateWindow),
      'datasetGeneration': state.datasetGeneration + 1,
      'stage': { ...state.stage, 'loadProgress': null, 'phase': 'reifying' }
    }
  };},

  'LOAD_PROGRESS': (state, event) => {return {
    'effects': [],
    'state': { ...state, 'stage': { ...state.stage, 'loadProgress': { 'processed': event.processed, 'total': event.total } } }
  };},

  'MAP_READY': (state) => {return {
    'effects': [],
    'state': { ...state, 'mapReady': true }
  };},

  'MYRM_CLEAR_CONTEXT': (state) => {return {
    'effects': [{ 'variant': 'myrmClearContext' }],
    'state': { ...state, 'myrmContextTurns': [] }
  };},

  'MYRM_CONTEXT': (state, event) => {return {
    'effects': [],
    'state': { ...state, 'myrmContextTurns': event.turns }
  };},

  'MYRM_EXPLAIN': (state, event) => {return {
    'effects': [],
    'state': { ...state, 'myrmExplainRequest': event.context }
  };},

  'MYRM_LOAD_CONTEXT': (state) => {return {
    'effects': [{ 'variant': 'myrmLoadContext' }],
    'state': state
  };},

  'MYRM_SAVE_TURN': (state, event) => {return {
    'effects': [{ 'turn': event.turn, 'variant': 'myrmSaveTurn' }],
    'state': state
  };},

  'NARRATIVE_RESULT': (state, event) => {return {
    'effects': [],
    'state': { ...state, 'narrative': event.narrative }
  };},

  'PALETTE_DERIVED': (state, event) => {
    return {
      'effects': [{ 'css': event.palette.cssVars, 'variant': 'applyCssVars' as const }],
      'state': { ...state, 'palette': event.palette }
    };
  },

  'PAUSE': (state) => {return {
    'effects': [],
    'state': { ...state, 'playState': 'paused' }
  };},

  'PLAY': (state) => {return {
    'effects': [],
    'state': { ...state, 'playState': 'playing' }
  };},

  'PERSISTENCE_STATUS': (state, event) => {return {
    'effects': [],
    'state': {
      ...state,
      'persistenceStatus': {
        'expiresAt': event.expiresAt,
        'message': event.message,
        'savedAt': event.savedAt,
        'stateVersion': event.stateVersion,
        'status': event.status
      }
    }
  };},

  // F-U-8: a projection's worker-side query threw. Dispatched by projection
  // (QUERY_ERROR_HANDLERS, defined above) — each handler applies the same
  // staleness guard every *_RESULT reducer already uses before flipping that
  // projection's status to `error`, so an error from an already-superseded
  // query can't clobber a newer one's state.
  'QUERY_ERROR': (state, event) => { const result = QUERY_ERROR_HANDLERS[event.projection](state, event);
    return result; },

  'QUEUE_BUDGET_ACTIVATION': (state, event) => {
    const request = event.request;
    const existing = state.budgetActivationQueue.find((entry) => {
      return entry.request.idempotencyKey === request.idempotencyKey;
    });
    if (existing !== undefined) {
      const toast: ToastType = {
        'id': state.toastSeq,
        'message': `Budget activation already queued for ${request.target.pocketId}.`,
        'severity': 'info'
      };
      return {
        'effects': [],
        'state': { ...state, 'toasts': enqueueToast(state.toasts, toast), 'toastSeq': state.toastSeq + 1 }
      };
    }
    if (!BudgetActivationManifest.validate(request)) {
      const toast: ToastType = {
        'id': state.toastSeq,
        'message': `Budget activation manifest is invalid for ${request.target.pocketId}.`,
        'severity': 'critical'
      };
      return {
        'effects': [],
        'state': { ...state, 'toasts': enqueueToast(state.toasts, toast), 'toastSeq': state.toastSeq + 1 }
      };
    }
    const toast: ToastType = {
      'id': state.toastSeq,
      'message': `Budget activation queued for ${request.target.pocketId}.`,
      'severity': 'info'
    };
    return {
      'effects': [],
      'state': {
        ...state,
        'budgetActivationQueue': [{ 'queuedAt': Date.now(), 'request': request }, ...state.budgetActivationQueue].slice(0, 100),
        'toasts': enqueueToast(state.toasts, toast),
        'toastSeq': state.toastSeq + 1
      }
    };
  },

  'RUN_BUDGET_ACTIVATIONS': (state) => {
    if (state.budgetActivationQueue.length === 0) {
      const toast: ToastType = {
        'id': state.toastSeq,
        'message': 'No queued budget activations are ready to run.',
        'severity': 'info'
      };
      return {
        'effects': [],
        'state': { ...state, 'toasts': enqueueToast(state.toasts, toast), 'toastSeq': state.toastSeq + 1 }
      };
    }
    const executedAt = Date.now();
    const remainingQueue: AppStateType['budgetActivationQueue'] = [];
    const runEntries: BudgetActivationRunEntryType[] = [];
    const workflowAuditEntries: ProfitActionWorkflowAuditEntryType[] = [];
    const nextWorkflow = new Map(state.profitActionWorkflow);
    let expectedImpact = 0;
    let failed = 0;
    let skipped = 0;
    let succeeded = 0;
    for (const queued of state.budgetActivationQueue) {
      const request = queued.request;
      const currentWorkflow = nextWorkflow.get(request.target.pocketId) ?? request.workflow;
      if (!BudgetActivationManifest.validate(request)) {
        failed += 1;
        remainingQueue.push(queued);
        runEntries.push({
          'action': request.action,
          'expectedImpact': request.expectedImpact,
          'idempotencyKey': request.idempotencyKey,
          'message': 'Manifest failed schema validation and stayed queued.',
          'pocketId': request.target.pocketId,
          'recommendedBudgetDelta': request.recommendedBudgetDelta,
          'source': request.target.source,
          'status': 'failed'
        });
        continue;
      }
      if (request.readiness !== 'ready') {
        failed += 1;
        remainingQueue.push(queued);
        runEntries.push({
          'action': request.action,
          'expectedImpact': request.expectedImpact,
          'idempotencyKey': request.idempotencyKey,
          'message': 'Manifest is blocked and stayed queued.',
          'pocketId': request.target.pocketId,
          'recommendedBudgetDelta': request.recommendedBudgetDelta,
          'source': request.target.source,
          'status': 'failed'
        });
        continue;
      }
      if (currentWorkflow.status === 'rejected' || currentWorkflow.status === 'queued') {
        failed += 1;
        remainingQueue.push(queued);
        runEntries.push({
          'action': request.action,
          'expectedImpact': request.expectedImpact,
          'idempotencyKey': request.idempotencyKey,
          'message': `Workflow is ${currentWorkflow.status}; approve it again before execution.`,
          'pocketId': request.target.pocketId,
          'recommendedBudgetDelta': request.recommendedBudgetDelta,
          'source': request.target.source,
          'status': 'failed'
        });
        continue;
      }
      if (currentWorkflow.status === 'done') {
        skipped += 1;
        runEntries.push({
          'action': request.action,
          'expectedImpact': request.expectedImpact,
          'idempotencyKey': request.idempotencyKey,
          'message': 'Workflow was already marked done.',
          'pocketId': request.target.pocketId,
          'recommendedBudgetDelta': request.recommendedBudgetDelta,
          'source': request.target.source,
          'status': 'skipped'
        });
        continue;
      }
      const updatedWorkflow: ProfitActionWorkflowEntryType = {
        'note': currentWorkflow.note,
        'owner': currentWorkflow.owner,
        'pocketId': currentWorkflow.pocketId,
        'status': 'done',
        'updatedAt': executedAt
      };
      nextWorkflow.set(updatedWorkflow.pocketId, updatedWorkflow);
      workflowAuditEntries.push({
        ...updatedWorkflow,
        'previousStatus': currentWorkflow.status
      });
      expectedImpact += request.expectedImpact;
      succeeded += 1;
      runEntries.push({
        'action': request.action,
        'expectedImpact': request.expectedImpact,
        'idempotencyKey': request.idempotencyKey,
        'message': 'Dry-run activation processed locally and workflow advanced to done.',
        'pocketId': request.target.pocketId,
        'recommendedBudgetDelta': request.recommendedBudgetDelta,
        'source': request.target.source,
        'status': 'executed'
      });
    }
    const run: BudgetActivationRunType = {
      'entries': runEntries,
      'executedAt': executedAt,
      'expectedImpact': expectedImpact,
      'failed': failed,
      'id': `budget-activation-run-${executedAt.toString()}`,
      'skipped': skipped,
      'succeeded': succeeded,
      'total': runEntries.length
    };
    const toast: ToastType = {
      'id': state.toastSeq,
      'message': budgetActivationRunMessage(run),
      'severity': failed > 0 ? 'high' : 'info'
    };
    return {
      'effects': [],
      'state': {
        ...state,
        'budgetActivationQueue': remainingQueue,
        'budgetActivationRuns': [run, ...state.budgetActivationRuns].slice(0, BUDGET_ACTIVATION_RUN_HISTORY_CAP),
        'profitActionWorkflow': nextWorkflow,
        'profitActionWorkflowAudit': [...workflowAuditEntries, ...state.profitActionWorkflowAudit].slice(0, PROFIT_ACTION_WORKFLOW_AUDIT_CAP),
        'toasts': enqueueToast(state.toasts, toast),
        'toastSeq': state.toastSeq + 1
      }
    };
  },

  'RECHECK_LLM_BACKENDS': (state) => {return {
    'effects': [],
    'state': {
      ...state,
      'llmBackendCommand': { 'kind': 'recheck', 'nonce': (state.llmBackendCommand?.nonce ?? 0) + 1 }
    }
  };},

  'REIFY_COMPLETE': (state) => {return {
    'effects': [],
    'state': { ...state, 'stage': { ...state.stage, 'phase': 'embedding', 'reifyProgress': null } }
  };},

  'REIFY_PROGRESS': (state, event) => {return {
    'effects': [],
    'state': { ...state, 'stage': { ...state.stage, 'reifyProgress': { 'processed': event.processed, 'total': event.total } } }
  };},

  // F-S-13: the operator declined every column mapping and chose "Remove
  // file" instead — routes the upload through the dead-letter mechanism
  // (worker's `reject-mapping` handler) rather than confirming an empty map.
  'REJECT_MAPPING': (state, event) => {
    const nextPending = new Map(state.pendingSchemaMapping);
    nextPending.delete(event.uploadId);
    const msg: Protocol.RejectMappingMsgType = {
      'fileName': event.fileName,
      'reason': 'all-columns-skipped',
      'type': 'reject-mapping',
      'uploadId': event.uploadId
    };
    return {
      'effects': [{ 'message': msg, 'variant': 'sendWorker' }],
      'state': { ...state, 'pendingSchemaMapping': nextPending }
    };
  },

  'REJECT_ROW': (state, event) => {return {
    'effects': [],
    'state': { ...state, 'rejects': [...state.rejects, ...event.rows].slice(-REJECTS_CAP) }
  };},

  'REQUEST_TIMELINE': (state, event) => {
    const message: Protocol.TimelineQueryMsgType = {
      'drilldownConfig': state.drilldownConfig,
      'queryId': event.queryId,
      'scope': state.drilldownScope ?? DrilldownScope.all(),
      'type': 'timeline:query'
    };
    return {
      'effects': [{ 'message': message, 'variant': 'sendWorker' }],
      'state': { ...state, 'timelineStatus': { 'queryId': event.queryId, 'status': 'loading' } }
    };
  },

  'REQUEST_TRIPS': (state, event) => {
    const message: Protocol.TripsQueryMsgType = {
      'drilldownConfig': state.drilldownConfig,
      'queryId': event.queryId,
      'scope': state.drilldownScope ?? DrilldownScope.all(),
      'type': 'trips:query'
    };
    return {
      'effects': [{ 'message': message, 'variant': 'sendWorker' }],
      'state': { ...state, 'tripsPending': true, 'tripsPendingQueryId': event.queryId, 'tripsVisible': true }
    };
  },

  'RESET_DRILLDOWN': (state, event) => {
    const scope = DrilldownScope.all();
    const drilldownConfig = DrillDownConfig.DEFAULT;
    const resetState: AppStateType = {
      ...state,
      'drilldownConfig': drilldownConfig,
      'drilldownCounters': null,
      'drilldownDiscovery': null,
      'drilldownMapScope': null,
      'drilldownRetainedCount': null,
      'drilldownScope': scope,
      'drilldownTree': null,
      'groupBy': [],
      'ui': markDrilldownInteracted(state)
    };
    if (state.recordCount <= 0) {
      return {
        'effects': [],
        'state': {
          ...resetState,
          'drilldownPendingQueryId': null,
          'drilldownStatus': { 'status': 'idle' }
        }
      };
    }
    const message: Protocol.QueryMsgType = {
      'drilldownConfig': drilldownConfig,
      'queryId': event.queryId,
      'queryVariant': 'drilldown',
      'scope': scope,
      'type': 'query'
    };
    return {
      'effects': [{ 'message': message, 'variant': 'sendWorker' }],
      'state': {
        ...resetState,
        'drilldownPendingQueryId': event.queryId,
        'drilldownStatus': { 'queryId': event.queryId, 'status': 'loading' }
      }
    };
  },

  'RETUNE': (state) => {return {
    'effects': [{ 'message': { 'signals': state.config.signals, 'thresholds': state.thresholds, 'type': 'retune' }, 'variant': 'sendWorker' }],
    'state': state
  };},

  'RUN_DRILLDOWN': (state, event) => {
    const result = drilldownQueryStep(state, event.queryId, event.scope, event.drilldownConfig, event.force);
    return result;
  },

  'RUN_CONNECTOR_REFRESH': (state) => {
    if (state.variant === 'ingesting' || state.connectorRefresh.status === 'running') {
      return { 'effects': [], 'state': state };
    }
    const now = Date.now();
    const toast: ToastType = {
      'id': state.toastSeq,
      'message': 'Connector refresh started from the sample-generator connector.',
      'severity': 'info'
    };
    return {
      'effects': [{ 'genConfig': state.genConfig, 'variant': 'generateAndIngest' }],
      'state': {
        ...state,
        'connectorRefresh': {
          ...state.connectorRefresh,
          'lastMessage': 'Connector refresh running through the ingest pipeline.',
          'lastRunAt': now,
          'nextRunAt': null,
          'runCount': state.connectorRefresh.runCount + 1,
          'status': 'running'
        },
        'stage': { ...state.stage, 'phase': 'loading' },
        'toasts': [...state.toasts, toast],
        'toastSeq': state.toastSeq + 1
      }
    };
  },

  'RUN_EXPERIMENT': (state, event) => {
    const message: Protocol.ExperimentQueryMsgType = {
      'analysis': event.analysis,
      'params': event.params,
      'queryId': event.queryId,
      'type': 'experiment:query'
    };
    return {
      'effects': [{ 'message': message, 'variant': 'sendWorker' }],
      'state': {
        ...state,
        'experimentPending': event.analysis,
        'experimentStatus': { 'queryId': event.queryId, 'status': 'loading' }
      }
    };
  },

  'RUN_INSIGHT': (state, event) => {
    const params = event.params;
    const message: Protocol.InsightQueryMsgType = params !== undefined
      ? { 'params': params, 'preset': event.preset, 'queryId': event.queryId, 'type': 'insight:query' }
      : { 'preset': event.preset, 'queryId': event.queryId, 'type': 'insight:query' };
    return {
      'effects': [{ 'message': message, 'variant': 'sendWorker' }],
      'state': {
        ...state,
        'insightPendingPreset': event.preset,
        'insightStatus': { 'queryId': event.queryId, 'status': 'loading' }
      }
    };
  },

  'SCHEMA_PROPOSED': (state, event) => {
    const proposal: SchemaMappingProposalType = {
      'columns': event.columns,
      'fileName': event.fileName,
      'fingerprintGuess': event.fingerprintGuess,
      'inducedSchemaId': event.inducedSchemaId,
      'uploadId': event.uploadId
    };
    const nextPending = new Map(state.pendingSchemaMapping);
    nextPending.set(event.uploadId, proposal);
    return {
      'effects': [],
      'state': { ...state, 'pendingSchemaMapping': nextPending }
    };
  },

  'SEEK': (state, event) => {return {
    'effects': [],
    'state': { ...state, 'playCursorMs': event.cursorMs }
  };},

  'SELECT_POCKET': (state, event) => {return {
    'effects': [{
      'message': { 'pocketId': event.pocketId, 'queryId': event.queryId, 'queryVariant': 'evidence', 'type': 'query' },
      'variant': 'sendWorker'
    }],
    'state': {
      ...state,
      'evidence': { 'queryId': event.queryId, 'status': 'loading' },
      'narrative': null,
      'selectedPocketId': event.pocketId,
      'ui': markDrilldownInteracted(state)
    }
  };},

  'SEMANTIC_RESULT': (state, event) => {
    // F-U-8: same staleness guard as DRILLDOWN_RESULT/EVIDENCE_RESULT — a
    // result whose queryId doesn't match the currently-loading query is a
    // stale, out-of-order worker response and is dropped.
    if (state.askStatus.status !== 'loading' || event.queryId !== state.askStatus.queryId) {
      return { 'effects': [], 'state': state };
    }
    return {
      'effects': [],
      'state': { ...state, 'askHits': event.hits, 'askStatus': { 'status': 'ready' } }
    };
  },

  'SET_BOTTOM_TAB': (state, event) => {return {
    'effects': [],
    'state': {
      ...state,
      // UI-navigation only; drilldown execution still flows via RUN_DRILLDOWN in
      // the dedicated drilldown control plane.
      'experimentPreselectPocketId': event.tab === 'enrichments'
        ? (event.preselectPocketId ?? null)
        : null,
      'ui': visitBottomTab(state, event.tab)
    }
  };},

  'FOCUS_LEFT_RAIL': (state, event) => {return {
    'effects': [],
    'state': { ...state, 'ui': focusLeftRail(state, event.section) }
  };},

  'CLEAR_EXPERIMENT_PRESELECT': (state) => {return {
    'effects': [],
    'state': { ...state, 'experimentPreselectPocketId': null }
  };},

  'SET_CAP': (state, event) => {return {
    'effects': [{ 'message': { 'cap': event.cap, 'type': 'set-cap' }, 'variant': 'sendWorker' }],
    'state': { ...state, 'cap': event.cap }
  };},

  'SET_CONFIG': (state, event) => {
    const patch = event.config;
    // Deep-merge: each group spreads over the current config group.
    const merged: ConfigEntity.Type = {
      'identity': patch.identity !== undefined
        ? { ...state.config.identity, ...patch.identity }
        : state.config.identity,
      'llm': patch.llm !== undefined
        ? { ...state.config.llm, ...patch.llm }
        : state.config.llm,
      'performance': patch.performance !== undefined
        ? { ...state.config.performance, ...patch.performance }
        : state.config.performance,
      'signals': patch.signals ?? state.config.signals,
      'sourceEval': patch.sourceEval !== undefined
        ? { ...state.config.sourceEval, ...patch.sourceEval }
        : state.config.sourceEval,
      'tierThresholds': patch.tierThresholds !== undefined
        ? { ...state.config.tierThresholds, ...patch.tierThresholds }
        : state.config.tierThresholds,
      'vectorCollection': patch.vectorCollection ?? state.config.vectorCollection
    };
    return {
      'effects': [{ 'message': { 'config': merged, 'type': 'set-config' }, 'variant': 'sendWorker' }],
      'state': {
        ...state,
        'config': merged,
        // Keep thresholds sub-view in sync.
        'thresholds': merged.tierThresholds
      }
    };
  },

  'SET_DRILLDOWN_DATE_RANGE': (state, event) => {
    const property = dateFilterProperty(state, event.property);
    if (property === null) {
      return { 'effects': [], 'state': state };
    }
    const nextConfig = withDateRange(state.drilldownConfig, property, event.start, event.end);
    const scope = state.drilldownScope ?? DrilldownScope.all();
    if (state.recordCount <= 0) {
      return {
        'effects': [],
        'state': {
          ...state,
          'drilldownConfig': nextConfig,
          'ui': markDrilldownInteracted(state)
        }
      };
    }
    const result = drilldownQueryStep(state, event.queryId, scope, nextConfig);
    result.state.ui = markDrilldownInteracted(result.state);
    return result;
  },

  'SET_GEOHASH_LOD': (state, event) => {return {
    'effects': [],
    'state': {
      ...state,
      // Named keys only (no computed [event.level] property) — same
      // monomorphic-shape convention as SET_LAYER_VISIBILITY/SET_TIER_FILTER.
      'geohashLod': {
        'coarse': event.level === 'coarse' ? event.visible : state.geohashLod.coarse,
        'fine': event.level === 'fine' ? event.visible : state.geohashLod.fine
      }
    }
  };},

  'SET_GROUP_BY': (state, event) => {
    const nextConfig = DrilldownScope.configForGrouping(event.groupBy, state.drilldownConfig);
    const nextState = { ...state, 'groupBy': event.groupBy, 'ui': markDrilldownInteracted(state) };
    if (state.recordCount <= 0) {
      return { 'effects': [], 'state': { ...nextState, 'drilldownConfig': nextConfig } };
    }
    const result = drilldownQueryStep(nextState, event.queryId, state.drilldownScope ?? DrilldownScope.all(), nextConfig);
    return result;
  },

  'SET_LAYER_VISIBILITY': (state, event) => {return {
    'effects': [],
    'state': {
      ...state,
      // Named keys only (no computed [event.layer] property) — same
      // monomorphic-shape convention as the tier-selection reducer.
      'layerVisibility': {
        'arcs': event.layer === 'arcs' ? event.visible : state.layerVisibility.arcs,
        'drilldownScope': event.layer === 'drilldownScope' ? event.visible : state.layerVisibility.drilldownScope,
        'heatmap': event.layer === 'heatmap' ? event.visible : state.layerVisibility.heatmap
      }
    }
  };},

  'SET_LLM_BACKEND': (state, event) => {return {
    'effects': [],
    'state': {
      ...state,
      'llmBackendCommand': { 'backend': event.backend, 'kind': 'set', 'nonce': (state.llmBackendCommand?.nonce ?? 0) + 1 }
    }
  };},

  'SET_MAP_MODE': (state, event) => {return {
    'effects': [],
    'state': { ...state, 'mapMode': event.mode }
  };},

  'SET_CONNECTOR_REFRESH': (state, event) => {
    const intervalMs = event.intervalMs ?? state.connectorRefresh.intervalMs;
    const nextRunAt = event.enabled ? connectorRefreshNextRun(intervalMs) : null;
    return {
      'effects': [],
      'state': {
        ...state,
        'connectorRefresh': {
          ...state.connectorRefresh,
          'enabled': event.enabled,
          'intervalMs': intervalMs,
          'lastMessage': event.enabled ? 'Connector refresh scheduled.' : 'Connector refresh paused.',
          'nextRunAt': nextRunAt,
          'status': event.enabled ? 'scheduled' : 'paused'
        }
      }
    };
  },

  'SET_PROFIT_ACTION_WORKFLOW': (state, event) => {
    const existing = state.profitActionWorkflow.get(event.pocketId) ?? null;
    const entry: ProfitActionWorkflowEntryType = {
      'note': event.note !== undefined ? event.note : existing?.note ?? null,
      'owner': event.owner !== undefined ? event.owner : existing?.owner ?? null,
      'pocketId': event.pocketId,
      'status': event.status,
      'updatedAt': event.updatedAt ?? Date.now()
    };
    if (
      existing === null &&
      entry.note === null &&
      entry.owner === null &&
      entry.status === 'queued'
    ) {
      return { 'effects': [], 'state': state };
    }
    if (
      existing !== null &&
      existing.note === entry.note &&
      existing.owner === entry.owner &&
      existing.status === entry.status
    ) {
      return { 'effects': [], 'state': state };
    }
    const nextWorkflow = new Map(state.profitActionWorkflow);
    nextWorkflow.set(event.pocketId, entry);
    const auditEntry: ProfitActionWorkflowAuditEntryType = {
      ...entry,
      'previousStatus': existing?.status ?? null
    };
    return {
      'effects': [],
      'state': {
        ...state,
        'profitActionWorkflow': nextWorkflow,
        'profitActionWorkflowAudit': [auditEntry, ...state.profitActionWorkflowAudit].slice(0, PROFIT_ACTION_WORKFLOW_AUDIT_CAP)
      }
    };
  },

  'SET_SHARED_FILTER': (state, event) => {
    const current = drilldownFilterState(state.drilldownScope);
    const scope = DrilldownScope.fromFilterState({
      'country': event.dimension === 'country' ? event.values : current.country,
      'device': event.dimension === 'device' ? event.values : current.device,
      'geo': event.dimension === 'geo' ? event.values : current.geo,
      'source': event.dimension === 'source' ? event.values : current.source,
      'tier': current.tier
    });
    const nextConfig = DrilldownScope.configForGrouping(state.groupBy, state.drilldownConfig);
    if (state.recordCount <= 0) {
      return { 'effects': [], 'state': { ...state, 'drilldownConfig': nextConfig, 'drilldownScope': scope, 'ui': markDrilldownInteracted(state) } };
    }
    const result = drilldownQueryStep(state, event.queryId, scope, nextConfig);
    result.state.ui = markDrilldownInteracted(result.state);
    return result;
  },

  'SET_THEME': (state, event) => {
    const schema = event.schema ?? state.theme.schema;
    const nextTheme = { 'mode': event.mode, 'schema': schema, 'seeds': event.seeds };
    return {
      'effects': [{ 'mode': event.mode, 'schema': schema, 'seeds': event.seeds, 'variant': 'derivePalette' as const }],
      'state': { ...state, 'theme': nextTheme }
    };
  },

  'SET_THRESHOLDS': (state, event) => {return {
    'effects': [],
    'state': {
      ...state,
      'config': { ...state.config, 'tierThresholds': event.thresholds },
      'thresholds': event.thresholds
    }
  };},

  'SET_TIER_FILTER': (state, event) => {
    const current = drilldownFilterState(state.drilldownScope);
    const scope = DrilldownScope.fromFilterState({
      'country': current.country,
      'device': current.device,
      'geo': current.geo,
      'source': current.source,
      'tier': {
        'poison': event.tier === 'poison' ? event.enabled : current.tier.poison,
        'scale': event.tier === 'scale' ? event.enabled : current.tier.scale,
        'uncertain': event.tier === 'uncertain' ? event.enabled : current.tier.uncertain,
        'watchlist': event.tier === 'watchlist' ? event.enabled : current.tier.watchlist
      }
    });
    const nextConfig = DrilldownScope.configForGrouping(state.groupBy, state.drilldownConfig);
    if (state.recordCount <= 0) {
      return { 'effects': [], 'state': { ...state, 'drilldownConfig': nextConfig, 'drilldownScope': scope, 'ui': markDrilldownInteracted(state) } };
    }
    const result = drilldownQueryStep(state, event.queryId, scope, nextConfig);
    result.state.ui = markDrilldownInteracted(result.state);
    return result;
  },

  'SET_TRIPS_VISIBLE': (state, event) => {return {
    'effects': [],
    'state': { ...state, 'tripsVisible': event.visible }
  };},

  'SOURCE_DETECTED': (state, event) => {
    const detection: SourceDetectionType = {
      'autoProceeded': event.autoProceeded,
      'confidence': event.confidence,
      'detectedModel': event.detectedModel,
      'fileName': event.fileName,
      'recordType': event.recordType,
      'uploadId': event.uploadId
    };
    const nextPending = new Map(state.pendingSourceConfirm);
    nextPending.set(event.uploadId, detection);
    return {
      'effects': [],
      'state': { ...state, 'pendingSourceConfirm': nextPending }
    };
  },

  'STOP_PLAYBACK': (state) => {
    const minMs = state.timeline !== null ? state.timeline.range.minMs : 0;
    return {
      'effects': [],
      'state': { ...state, 'playCursorMs': minMs, 'playState': 'idle' }
    };
  },

  'TABLE_VIEW_CHANGED': (state, event) => {
    const nextViews = { ...state.tableViews };
    nextViews[event.id] = { ...(nextViews[event.id] ?? DEFAULT_TABLE_VIEW), ...event.patch };
    return {
      'effects': [],
      'state': { ...state, 'tableViews': nextViews }
    };
  },

  'TIMELINE_RESULT': (state, event) => {
    // F-U-8 staleness guard for a user-initiated REQUEST_TIMELINE: while a
    // fetch is in flight, only the matching queryId's response is accepted.
    // A tuning-driven recalc (worker's RepostStaleProjections) pushes a
    // timeline refresh unsolicited, once a timeline has already loaded —
    // that arrives while status is 'ready' (no queryId to match against), so
    // it's accepted unconditionally rather than dropped as stale.
    if (state.timelineStatus.status === 'loading' && event.queryId !== state.timelineStatus.queryId) {
      return { 'effects': [], 'state': state };
    }
    return {
      'effects': [],
      'state': {
        ...state,
        'playCursorMs': event.range.minMs,
        'playState': 'paused',
        'timeline': { 'buckets': event.buckets, 'range': event.range },
        'timelineStatus': { 'status': 'ready' }
      }
    };
  },

  'TRIPS_RESULT': (state, event) => {return {
    'effects': [],
    'state': state.tripsPendingQueryId !== event.queryId
      ? state
      : { ...state, 'trips': event.trips, 'tripsPending': false, 'tripsPendingQueryId': null }
  };},

  'UPLOAD_FILES': (state, event) => {
    const nextProgress = new Map(state.ingestProgress);
    nextProgress.set(event.uploadId, {
      'acceptedCount': 0,
      'rejectCount': 0,
      'rowsProcessed': 0,
      'throughputRps': 0,
      'uploadId': event.uploadId
    });
    return {
      'effects': [{ 'message': { 'file': event.file, 'type': 'upload', 'uploadId': event.uploadId }, 'variant': 'sendWorker' }],
      'state': { ...state, 'ingestProgress': nextProgress, 'stage': { ...state.stage, 'phase': 'loading' } }
    };
  }

};

// ── Variant derivation (F-T-1) ──────────────────────────────────────────────
// `variant` is a single derived view of `stage.phase` — computed centrally in
// `reduce()` below rather than written independently by each reducer branch,
// so the two can never disagree.

class DeriveVariant {
  static fromPhase(phase: AppStateType['stage']['phase']): AppStateType['variant'] {
    if (phase === 'idle') { return 'empty'; }
    // 'error' is a genuine terminal state (F-D-1): whatever pockets already
    // streamed in before the failure stay interactive rather than the UI
    // hanging on a stalled in-flight phase forever.
    if (phase === 'ready' || phase === 'error') { return 'ready'; }
    return 'ingesting';
  }
}

// ── Machine ────────────────────────────────────────────────────────────────

export class AppMachine extends StateMachine<AppStateType, AppEventType, AppEffectType> {

  constructor() { super(); }

  getInitialState(): AppStateType {
    const result = InitialState.make();
    return result;
  }

  reduce(state: AppStateType, event: AppEventType): FsmStepType<AppStateType, AppEffectType> {
    let result: FsmStepType<AppStateType, AppEffectType>;
    if (!StagePhaseGate.allowsAction(state, event.type)) {
      return { 'effects': [], 'state': state };
    }
    try {
      result = (REDUCERS[event.type] as (s: AppStateType, e: AppEventType) => FsmStepType<AppStateType, AppEffectType>)(state, event);
    } catch (err) {
      // Every branch in REDUCERS is a pure, total function over its typed
      // event — this only fires for a malformed event (an unrecognized
      // `type`, or worker-origin data violating its contract at runtime).
      // Surface it loudly instead of discarding it silently: a console error
      // with the full event for diagnosis, and a toast so the failure is
      // visible in the UI rather than presenting as an inexplicable no-op.
      // The event is dropped rather than rethrown — the FSM interpreter's
      // drain loop has no recovery path for a thrown transition.
      const error = err instanceof Error ? err : new Error(String(err));
      globalThis.console.error(`[AppMachine] reducer threw on '${event.type}'`, { 'event': event, 'stack': error.stack });
      const toast: ToastType = {
        'id': state.toastSeq,
        'message': `Internal error processing '${event.type}' — see console`,
        'severity': 'critical'
      };
      result = { 'effects': [], 'state': { ...state, 'toasts': enqueueToast(state.toasts, toast), 'toastSeq': state.toastSeq + 1 } };
    }
    return {
      'effects': result.effects,
      'state': { ...result.state, 'variant': DeriveVariant.fromPhase(result.state.stage.phase) }
    };
  }

}
