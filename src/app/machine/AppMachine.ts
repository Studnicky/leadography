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

import type { Protocol } from '../worker/protocol.js';
import type { AppEffectType } from './AppEffect.js';
import type { AppEventType } from './AppEvent.js';
import type { AppStateType } from './AppState.js';

import { ConfigEntity } from '../../schemas/config/ConfigEntity.js';

// ── Initial state factory ──────────────────────────────────────────────────

class InitialState {
  static make(): AppStateType {
    return {
      'askHits': [],
      'cap': 10_000,
      'config': ConfigEntity.CONFIG_DEFAULTS,
      'count': 10_000,
      'drilldownPocketId': null,
      'drilldownTree': null,
      'evidence': { 'status': 'idle' },
      'groupBy': [],
      'gzip': false,
      'ingestProgress': new Map(),
      'insightCatalog': [],
      'insightPendingPreset': null,
      'insightResult': null,
      'mapMode': '2d',
      'pockets': new Map(),
      'recordCount': 0,
      'rejects': [],
      'selectedPocketId': null,
      'selections': [],
      'stage': { 'embedProgress': null, 'loadProgress': null, 'phase': 'idle', 'reifyProgress': null },
      'thresholds': ConfigEntity.CONFIG_DEFAULTS.tierThresholds,
      'variant': 'empty',
      'weights': ConfigEntity.CONFIG_DEFAULTS.scoringWeights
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

  'ASK_SEMANTIC': (state, event) => {
    const topK = event.topK;
    const message: Protocol.SemanticQueryMsgType = topK !== undefined
      ? { 'queryId': event.queryId, 'queryText': event.queryText, 'topK': topK, 'type': 'semantic:query' }
      : { 'queryId': event.queryId, 'queryText': event.queryText, 'type': 'semantic:query' };
    return { 'effects': [{ 'message': message, 'variant': 'sendWorker' }], 'state': state };
  },

  'CLEAR': (state) => {return {
    'effects': [{ 'message': { 'type': 'clear' }, 'variant': 'sendWorker' }],
    'state': state
  };},

  'CLEARED': (state) => {return {
    'effects': [],
    'state': {
      ...InitialState.make(),
      'cap': state.cap,
      'config': state.config,
      'count': state.count,
      'gzip': state.gzip,
      'insightCatalog': state.insightCatalog,
      'selections': state.selections,
      'stage': { 'embedProgress': null, 'loadProgress': null, 'phase': 'idle', 'reifyProgress': null },
      'thresholds': state.thresholds,
      'weights': state.weights
    }
  };},

  'DRILLDOWN_RESULT': (state, event) => {
    const payload = event.payload;
    if (payload === null) {
      return { 'effects': [], 'state': state };
    }
    return {
      'effects': [],
      'state': { ...state, 'drilldownPocketId': payload.pocketId, 'drilldownTree': payload.groupRoot }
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
    const payload = event.payload;
    const evidence = payload === null
      ? { 'status': 'idle' as const }
      : { 'evidence': payload, 'status': 'loaded' as const };
    return { 'effects': [], 'state': { ...state, 'evidence': evidence } };
  },

  'GEN_CONFIG_CHANGE': (state, event) => {return {
    'effects': [],
    'state': { ...state, 'count': event.count, 'gzip': event.gzip, 'selections': event.selections }
  };},

  'GENERATE_DOWNLOAD': (state) => {return {
    'effects': [{ 'count': state.count, 'gzip': state.gzip, 'selections': state.selections, 'variant': 'streamDownload' }],
    'state': state
  };},

  'GENERATE_INGEST': (state) => {return {
    'effects': [{ 'count': state.count, 'gzip': state.gzip, 'selections': state.selections, 'variant': 'generateAndIngest' }],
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

  'INSIGHT_RESULT': (state, event) => {return {
    'effects': [],
    'state': {
      ...state,
      'insightPendingPreset': null,
      'insightResult': {
        'columns': event.columns,
        'preset': state.insightPendingPreset ?? '',
        'rows': event.rows
      }
    }
  };},

  'LOAD_COMPLETE': (state) => {return {
    'effects': [],
    'state': { ...state, 'stage': { ...state.stage, 'loadProgress': null, 'phase': 'reifying' } }
  };},

  'LOAD_PROGRESS': (state, event) => {return {
    'effects': [],
    'state': { ...state, 'stage': { ...state.stage, 'loadProgress': { 'processed': event.processed, 'total': event.total } } }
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

  'RETUNE': (state) => {return {
    'effects': [{ 'message': { 'thresholds': state.thresholds, 'type': 'retune', 'weights': state.weights }, 'variant': 'sendWorker' }],
    'state': state
  };},

  'RUN_DRILLDOWN': (state, event) => {
    const groupBy = event.groupBy;
    const message: Protocol.QueryMsgType = groupBy !== undefined
      ? { 'groupBy': groupBy, 'pocketId': event.pocketId, 'queryId': event.queryId, 'queryVariant': 'drilldown', 'type': 'query' }
      : { 'pocketId': event.pocketId, 'queryId': event.queryId, 'queryVariant': 'drilldown', 'type': 'query' };
    return { 'effects': [{ 'message': message, 'variant': 'sendWorker' }], 'state': state };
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

  'SELECT_POCKET': (state, event) => {return {
    'effects': [{
      'message': { 'pocketId': event.pocketId, 'queryId': event.queryId, 'queryVariant': 'evidence', 'type': 'query' },
      'variant': 'sendWorker'
    }],
    'state': { ...state, 'evidence': { 'queryId': event.queryId, 'status': 'loading' }, 'selectedPocketId': event.pocketId }
  };},

  'SEMANTIC_RESULT': (state, event) => {return {
    'effects': [],
    'state': { ...state, 'askHits': event.hits }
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
      'scoringWeights': patch.scoringWeights !== undefined
        ? { ...state.config.scoringWeights, ...patch.scoringWeights }
        : state.config.scoringWeights,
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
        // Keep convenience sub-views in sync.
        'thresholds': merged.tierThresholds,
        'weights': merged.scoringWeights
      }
    };
  },

  'SET_GROUP_BY': (state, event) => {return {
    'effects': [],
    'state': { ...state, 'groupBy': event.groupBy }
  };},

  'SET_MAP_MODE': (state, event) => {return {
    'effects': [],
    'state': { ...state, 'mapMode': event.mode }
  };},

  'SET_THRESHOLDS': (state, event) => {return {
    'effects': [],
    'state': {
      ...state,
      'config': { ...state.config, 'tierThresholds': event.thresholds },
      'thresholds': event.thresholds
    }
  };},

  'SET_WEIGHTS': (state, event) => {return {
    'effects': [],
    'state': {
      ...state,
      'config': { ...state.config, 'scoringWeights': event.weights },
      'weights': event.weights
    }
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
    const result = (REDUCERS[event.type] as (s: AppStateType, e: AppEventType) => FsmStepType<AppStateType, AppEffectType>)(state, event);
    return result;
  }

}
