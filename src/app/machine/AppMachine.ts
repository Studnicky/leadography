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
import type { AppStateType } from './AppStateType.js';
import type { SchemaMappingProposalType } from './SchemaMappingProposalType.js';
import type { SourceDetectionType } from './SourceDetectionType.js';
import type { TableViewStateType } from './TableViewStateType.js';
import type { ToastType } from './ToastType.js';

import { ConfigEntity } from '../../schemas/config/ConfigEntity.js';
import { GenConfigEntity } from '../../schemas/config/GenConfigEntity.js';

// ── Constants ─────────────────────────────────────────────────────────────

const DEFAULT_TABLE_VIEW: TableViewStateType = {
  'columnFilters': [],
  'pagination': { 'pageIndex': 0, 'pageSize': 25 },
  'rowSelection': {},
  'sorting': []
};

// ── Initial state factory ──────────────────────────────────────────────────

class InitialState {
  static make(): AppStateType {
    return {
      'anomalies': [],
      'askHits': [],
      'cameraCommand': null,
      'cameraTarget': null,
      'cap': 10_000,
      'config': ConfigEntity.CONFIG_DEFAULTS,
      'dataGaps': new Map<string, DataGap.Type[]>(),
      'dataGlobalWarnings': [],
      'drilldownCounters': null,
      'drilldownMapScope': null,
      'drilldownPocketId': null,
      'drilldownTree': null,
      'evidence': { 'status': 'idle' },
      'experimentPending': null,
      'experimentResult': null,
      'genConfig': GenConfigEntity.DEFAULTS,
      'graphFocusRequest': null,
      'groupBy': [],
      'ingestProgress': new Map(),
      'insightCatalog': [],
      'insightPendingPreset': null,
      'insightResult': null,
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
      'theme': { 'mode': 'dark', 'schema': 'leadography', 'seed': '#7FE7D8' },
      'thresholds': ConfigEntity.CONFIG_DEFAULTS.tierThresholds,
      'timeline': null,
      'toasts': [],
      'toastSeq': 0,
      'trips': [],
      'tripsPending': false,
      'tripsVisible': false,
      'ui': { 'bottomTab': 'drilldown', 'commandOpen': false, 'sidebarOpen': true },
      'variant': 'empty'
    };
  }
}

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
    const nextVariant: AppStateType['variant'] =
      state.variant === 'empty' && nextPockets.size > 0 ? 'ready' : state.variant;
    return {
      'effects': [],
      'state': { ...state, 'pockets': nextPockets, 'recordCount': recordCount, 'variant': nextVariant }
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
    return { 'effects': [{ 'message': message, 'variant': 'sendWorker' }], 'state': state };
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
    'state': { ...state, 'drilldownCounters': null, 'drilldownMapScope': null, 'drilldownPocketId': null, 'drilldownTree': null }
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
    const payload = event.payload;
    if (payload === null) {
      return { 'effects': [], 'state': state };
    }
    return {
      'effects': [],
      'state': { ...state, 'drilldownCounters': payload.counters, 'drilldownMapScope': null, 'drilldownPocketId': payload.pocketId, 'drilldownTree': payload.groupRoot }
    };
  },

  'EMBED_COMPLETE': (state) => {
    const nextVariant: AppStateType['variant'] = state.variant === 'ingesting' ? 'ready' : state.variant;
    return {
      'effects': [],
      'state': { ...state, 'stage': { ...state.stage, 'embedProgress': null, 'phase': 'ready' }, 'variant': nextVariant }
    };
  },

  'EMBED_PROGRESS': (state, event) => {return {
    'effects': [],
    'state': { ...state, 'stage': { ...state.stage, 'embedProgress': { 'processed': event.processed, 'total': event.total } } }
  };},

  'EVIDENCE_RESULT': (state, event) => {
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

  'EXPERIMENT_RESULT': (state, event) => {return {
    'effects': [],
    'state': {
      ...state,
      'experimentPending': null,
      'experimentResult': { 'analysis': event.analysis, 'rows': event.rows }
    }
  };},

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
    'state': { ...state, 'stage': { ...state.stage, 'phase': 'loading' }, 'variant': 'ingesting' }
  };},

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
          'rows': event.rows
        }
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

  'REJECT_ROW': (state, event) => {return {
    'effects': [],
    'state': { ...state, 'rejects': [...state.rejects, event.row] }
  };},

  'REQUEST_TIMELINE': (state, event) => {
    const message: Protocol.TimelineQueryMsgType = { 'queryId': event.queryId, 'type': 'timeline:query' };
    return {
      'effects': [{ 'message': message, 'variant': 'sendWorker' }],
      'state': state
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
    return { 'effects': [{ 'message': message, 'variant': 'sendWorker' }], 'state': state };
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
      'state': { ...state, 'experimentPending': event.analysis }
    };
  },

  'RUN_INSIGHT': (state, event) => {
    const params = event.params;
    const message: Protocol.InsightQueryMsgType = params !== undefined
      ? { 'params': params, 'preset': event.preset, 'queryId': event.queryId, 'type': 'insight:query' }
      : { 'preset': event.preset, 'queryId': event.queryId, 'type': 'insight:query' };
    return {
      'effects': [{ 'message': message, 'variant': 'sendWorker' }],
      'state': { ...state, 'insightPendingPreset': event.preset }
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

  'SEMANTIC_RESULT': (state, event) => {return {
    'effects': [],
    'state': { ...state, 'askHits': event.hits }
  };},

  'SET_BOTTOM_TAB': (state, event) => {return {
    'effects': [],
    'state': { ...state, 'ui': { ...state.ui, 'bottomTab': event.tab } }
  };},

  'SET_CAP': (state, event) => {return {
    'effects': [{ 'message': { 'cap': event.cap, 'type': 'set-cap' }, 'variant': 'sendWorker' }],
    'state': { ...state, 'cap': event.cap }
  };},

  'SET_COMMAND_OPEN': (state, event) => {return {
    'effects': [],
    'state': { ...state, 'ui': { ...state.ui, 'commandOpen': event.open } }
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

  'SET_SIDEBAR': (state, event) => {return {
    'effects': [],
    'state': { ...state, 'ui': { ...state.ui, 'sidebarOpen': event.open } }
  };},

  'SET_THEME': (state, event) => {
    const schema = event.schema ?? state.theme.schema;
    const nextTheme = { 'mode': event.mode, 'schema': schema, 'seed': event.seed };
    return {
      'effects': [{ 'mode': event.mode, 'schema': schema, 'seed': event.seed, 'variant': 'derivePalette' as const }],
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

  'TIMELINE_RESULT': (state, event) => {return {
    'effects': [],
    'state': {
      ...state,
      'playCursorMs': event.range.minMs,
      'playState': 'paused',
      'timeline': { 'buckets': event.buckets, 'range': event.range }
    }
  };},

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
      'state': { ...state, 'ingestProgress': nextProgress, 'stage': { ...state.stage, 'phase': 'loading' }, 'variant': 'ingesting' }
    };
  }

};

// ── Machine ────────────────────────────────────────────────────────────────

export class AppMachine extends StateMachine<AppStateType, AppEventType, AppEffectType> {

  constructor() { super(); }

  getInitialState(): AppStateType {
    const result = InitialState.make();
    return result;
  }

  reduce(state: AppStateType, event: AppEventType): FsmStepType<AppStateType, AppEffectType> {
    try {
      const result = (REDUCERS[event.type] as (s: AppStateType, e: AppEventType) => FsmStepType<AppStateType, AppEffectType>)(state, event);
      return result;
    } catch (err) {
      globalThis.console.error('[AppMachine] reducer threw on', event.type, err);
      return { 'effects': [], 'state': state };
    }
  }

}
