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
import type { Protocol } from '../worker/protocol.js';
import type { AppEffectType } from './AppEffect.js';
import type { AppEventType } from './AppEvent.js';
import type { AppStateType, ExperimentHistoryEntryType } from './AppStateType.js';
import type { SchemaMappingProposalType } from './SchemaMappingProposalType.js';
import type { SourceDetectionType } from './SourceDetectionType.js';
import type { TableViewStateType } from './TableViewStateType.js';
import type { ToastType } from './ToastType.js';

import { ConfigEntity } from '../../schemas/config/ConfigEntity.js';
import { GenConfigEntity } from '../../schemas/config/GenConfigEntity.js';
import { ColorSeed } from '../theme/ColorSeed.js';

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
const REJECTS_CAP = 500;

// Experiment history (F-PERF-11) — newest-first, retains the most recent
// this-many runs across all analysis types combined.
const EXPERIMENT_HISTORY_CAP = 20;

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
      'dataGaps': new Map<string, DataGap.Type[]>(),
      'dataGlobalWarnings': [],
      'drilldownCounters': null,
      'drilldownMapScope': null,
      'drilldownPendingQueryId': null,
      'drilldownPocketId': null,
      'drilldownRetainedCount': null,
      'drilldownStatus': { 'status': 'idle' },
      'drilldownTree': null,
      'evidence': { 'status': 'idle' },
      'experimentHistory': [],
      'experimentPending': null,
      'experimentPreselectPocketId': null,
      'experimentResult': null,
      'experimentStatus': { 'status': 'idle' },
      'genConfig': GenConfigEntity.DEFAULTS,
      'graphFocusRequest': null,
      'groupBy': [],
      'ingestProgress': new Map(),
      'insightCatalog': [],
      'insightPendingPreset': null,
      'insightResult': null,
      'insightStatus': { 'status': 'idle' },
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
      'playCursorMs': 0,
      'playState': 'idle',
      'pockets': new Map(),
      'recordCount': 0,
      'rejects': [],
      'selectedDaypart': null,
      'selectedPocketId': null,
      'stage': { 'embedProgress': null, 'loadProgress': null, 'phase': 'idle', 'reifyProgress': null },
      'tableViews': {},
      'theme': { 'mode': 'dark', 'schema': 'leadography', 'seeds': [...ColorSeed.DEFAULT_SEEDS] },
      'thresholds': ConfigEntity.CONFIG_DEFAULTS.tierThresholds,
      'tierFilter': { 'poison': true, 'scale': true, 'uncertain': true, 'watchlist': true },
      'timeline': null,
      'timelineStatus': { 'status': 'idle' },
      'toasts': [],
      'toastSeq': 0,
      'trips': [],
      'tripsPending': false,
      'tripsVisible': false,
      'ui': { 'bottomTab': 'drilldown' },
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
    return {
      'effects': [],
      'state': { ...state, 'pockets': nextPockets, 'recordCount': recordCount }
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
      'state': { ...state, 'anomalies': event.anomalies, 'toasts': [...state.toasts, toast], 'toastSeq': state.toastSeq + 1 }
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
    'effects': [{ 'message': { 'type': 'clear' }, 'variant': 'sendWorker' }],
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
      'genConfig': state.genConfig,
      'insightCatalog': state.insightCatalog,
      'mapMode': state.mapMode,
      'mapReady': state.mapReady,
      'palette': null,
      'pendingSchemaMapping': new Map<string, SchemaMappingProposalType>(),
      'pendingSourceConfirm': new Map<string, SourceDetectionType>(),
      'stage': { 'embedProgress': null, 'loadProgress': null, 'phase': 'idle', 'reifyProgress': null },
      'theme': state.theme,
      'thresholds': state.thresholds
      // drilldownMapScope, timeline, playState, playCursorMs all reset by InitialState.make()
    }
  };},

  'CLOSE_DRILLDOWN': (state) => {return {
    'effects': [],
    'state': {
      ...state,
      'drilldownCounters': null,
      'drilldownMapScope': null,
      'drilldownPendingQueryId': null,
      'drilldownPocketId': null,
      'drilldownRetainedCount': null,
      'drilldownStatus': { 'status': 'idle' },
      'drilldownTree': null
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
        'drilldownCounters': payload.counters,
        'drilldownMapScope': null,
        'drilldownPocketId': payload.pocketId,
        'drilldownRetainedCount': payload.retainedCount,
        'drilldownStatus': { 'status': 'ready' },
        'drilldownTree': payload.groupRoot
      }
    };
  },

  'EMBED_COMPLETE': (state) => {return {
    'effects': [],
    'state': { ...state, 'stage': { ...state.stage, 'embedProgress': null, 'phase': 'ready' } }
  };},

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
    if (state.experimentStatus.status !== 'loading' || event.queryId !== state.experimentStatus.queryId) {
      return { 'effects': [], 'state': state };
    }
    const entry: ExperimentHistoryEntryType = {
      'analysis': event.analysis,
      'id': crypto.randomUUID(),
      'ranAt': Date.now(),
      'rows': event.rows
    };
    return {
      'effects': [],
      'state': {
        ...state,
        'experimentHistory': [entry, ...state.experimentHistory].slice(0, EXPERIMENT_HISTORY_CAP),
        'experimentPending': null,
        'experimentResult': { 'analysis': event.analysis, 'rows': event.rows },
        'experimentStatus': { 'status': 'ready' }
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
    return {
      'effects': [],
      'state': {
        ...state,
        'stage': { 'embedProgress': null, 'loadProgress': null, 'phase': 'error', 'reifyProgress': null },
        'toasts': [...state.toasts, toast],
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
    if (state.insightStatus.status !== 'loading' || event.queryId !== state.insightStatus.queryId) {
      return { 'effects': [], 'state': state };
    }
    const presetLabel = state.insightCatalog.find((p) => { return p.id === state.insightPendingPreset; })?.label
      ?? state.insightPendingPreset
      ?? '';
    return {
      'effects': [],
      'state': {
        ...state,
        'insightPendingPreset': null,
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

  'LOAD_COMPLETE': (state) => {return {
    'effects': [],
    'state': { ...state, 'stage': { ...state.stage, 'loadProgress': null, 'phase': 'reifying' } }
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

  // F-U-8: a projection's worker-side query threw. Dispatched by projection
  // (QUERY_ERROR_HANDLERS, defined above) — each handler applies the same
  // staleness guard every *_RESULT reducer already uses before flipping that
  // projection's status to `error`, so an error from an already-superseded
  // query can't clobber a newer one's state.
  'QUERY_ERROR': (state, event) => { const result = QUERY_ERROR_HANDLERS[event.projection](state, event);
    return result; },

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
    const message: Protocol.TimelineQueryMsgType = { 'queryId': event.queryId, 'type': 'timeline:query' };
    return {
      'effects': [{ 'message': message, 'variant': 'sendWorker' }],
      'state': { ...state, 'timelineStatus': { 'queryId': event.queryId, 'status': 'loading' } }
    };
  },

  'REQUEST_TRIPS': (state, event) => {
    const message: Protocol.TripsQueryMsgType = { 'queryId': event.queryId, 'type': 'trips:query' };
    return {
      'effects': [{ 'message': message, 'variant': 'sendWorker' }],
      'state': { ...state, 'tripsPending': true, 'tripsVisible': true }
    };
  },

  'RETUNE': (state) => {return {
    'effects': [{ 'message': { 'signals': state.config.signals, 'thresholds': state.thresholds, 'type': 'retune' }, 'variant': 'sendWorker' }],
    'state': state
  };},

  'RUN_DRILLDOWN': (state, event) => {
    const message: Protocol.QueryMsgType = {
      'drilldownConfig': event.drilldownConfig,
      'pocketId': event.pocketId,
      'queryId': event.queryId,
      'queryVariant': 'drilldown',
      'type': 'query'
    };
    return {
      'effects': [{ 'message': message, 'variant': 'sendWorker' }],
      'state': {
        ...state,
        'drilldownPendingQueryId': event.queryId,
        'drilldownStatus': { 'queryId': event.queryId, 'status': 'loading' }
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
      'selectedPocketId': event.pocketId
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
      'experimentPreselectPocketId': event.preselectPocketId ?? null,
      'ui': { ...state.ui, 'bottomTab': event.tab }
    }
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

  'SET_DAYPART': (state, event) => {return {
    'effects': [],
    'state': { ...state, 'selectedDaypart': event.daypart }
  };},

  'SET_GROUP_BY': (state, event) => {return {
    'effects': [],
    'state': { ...state, 'groupBy': event.groupBy }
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

  'SET_TIER_FILTER': (state, event) => {return {
    'effects': [],
    'state': {
      ...state,
      // Named keys only (no computed [event.tier] property) — keeps every
      // tierFilter object the same monomorphic shape for V8.
      'tierFilter': {
        'poison': event.tier === 'poison' ? event.enabled : state.tierFilter.poison,
        'scale': event.tier === 'scale' ? event.enabled : state.tierFilter.scale,
        'uncertain': event.tier === 'uncertain' ? event.enabled : state.tierFilter.uncertain,
        'watchlist': event.tier === 'watchlist' ? event.enabled : state.tierFilter.watchlist
      }
    }
  };},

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
    'state': { ...state, 'trips': event.trips, 'tripsPending': false }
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
      result = { 'effects': [], 'state': { ...state, 'toasts': [...state.toasts, toast], 'toastSeq': state.toastSeq + 1 } };
    }
    return {
      'effects': result.effects,
      'state': { ...result.state, 'variant': DeriveVariant.fromPhase(result.state.stage.phase) }
    };
  }

}
