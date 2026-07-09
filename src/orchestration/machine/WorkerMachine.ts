/**
 * WorkerMachine — FSM for the ingest-pipeline worker. Every
 * `WorkerEventType['type']` key has a real reducer. worker.ts's
 * `addEventListener('message', ...)` listener does nothing but log and
 * call `workerRuntime.dispatch(msg)` — `WorkerRuntime.dispatch` is the only
 * path every message takes.
 *
 * Mirrors `src/app/machine/AppMachine.ts`: a dispatch map (not a switch) for
 * every key. Reducers are pure — no I/O — side effects are described as
 * `WorkerEffectType` data for `WorkerRuntime`'s interpreter to execute.
 *
 * Every reducer is either a fully-inlined exact reproduction of the old
 * handler (`'insight:list'`), a genuine no-op matching the old handler's own
 * real (already-no-op) behavior (`'remap'`, via the shared `noop` helper —
 * see its own comment below), or a *bridge* to worker.ts's still-real,
 * unmodified handler class via a `WorkerRuntime`-injected callable (see
 * `WorkerEffectType.ts`'s module doc for why bridging, not inlining, is
 * correct for handlers that touch shared module-level state — this is every
 * other key).
 *
 * @module
 */

import type { FsmStepType } from '@studnicky/fsm';

import { StateMachine } from '@studnicky/fsm';

import type { Protocol } from '../../app/worker/protocol.js';
import type { WorkerEffectType } from './WorkerEffectType.js';
import type { WorkerEventType } from './WorkerEventType.js';
import type { WorkerStateType } from './WorkerStateType.js';

import { Insights } from '../../insights/Insights.js';
import { WorkerInitialState } from './WorkerInitialState.js';

type ReducerMapType = {
  [K in WorkerEventType['type']]: (
    state: WorkerStateType,
    event: Extract<WorkerEventType, { 'type': K }>
  ) => FsmStepType<WorkerStateType, WorkerEffectType>
};

function noop(state: WorkerStateType): FsmStepType<WorkerStateType, WorkerEffectType> {
  return { 'effects': [], 'state': state };
}

// ── Reducer dispatch map ───────────────────────────────────────────────────

const REDUCERS: ReducerMapType = {

  // Bridge reducer (Migration Batch 2) — see 'set-cap' below for the pattern.
  // arcAssociationCache/activeCampaignRuntimeState/ingestGeneration are
  // worker.ts module-level singletons still read by unmigrated handlers.
  'arcs:associations': (state, event) => {return {
    'effects': [{ 'message': event, 'variant': 'arcAssociationsQuery' }],
    'state': state
  };},

  // Bridge reducer (Migration Batch 5) — see 'set-cap' below. Clear.handle
  // resets nearly every worker.ts module-level singleton (fold accumulator,
  // sample ring, campaign/graph/semantic runtime state, every cache,
  // registry, keywordIndex, persistence) — genuinely the widest-blast-radius
  // handler migrated so far, not reducer-shaped.
  'clear': (state, event) => {return {
    'effects': [{ 'message': event, 'variant': 'clear' }],
    'state': state
  };},

  // Bridge reducer (Migration Batch 3) — see 'set-cap' below for the pattern.
  'compose-sparql:query': (state, event) => {return {
    'effects': [{ 'message': event, 'variant': 'composeSparqlQuery' }],
    'state': state
  };},

  // Bridge reducer (Migration Batch 5) — see 'set-cap' below. Delegates to
  // the unchanged ConfirmMapping.handle (reads activePendingUploads/
  // activeContainer, enqueues a real ingest run).
  'confirm-mapping': (state, event) => {return {
    'effects': [{ 'message': event, 'variant': 'confirmMapping' }],
    'state': state
  };},

  // Bridge reducer (Migration Batch 5) — see 'set-cap' below. Delegates to
  // the unchanged ConfirmSource.handle (reads activePendingUploads/
  // activeContainer, enqueues a real ingest run).
  'confirm-source': (state, event) => {return {
    'effects': [{ 'message': event, 'variant': 'confirmSource' }],
    'state': state
  };},

  // Bridge reducer (Migration Batch 2) — see 'set-cap' below. runExperimentRows
  // reads activeSampleRuntimeState/activePocketRuntimeState directly.
  'experiment:query': (state, event) => {return {
    'effects': [{ 'message': event, 'variant': 'experimentQuery' }],
    'state': state
  };},

  // Bridge reducer (Migration Batch 3) — see 'set-cap' below.
  'explain-bad-data:query': (state, event) => {return {
    'effects': [{ 'message': event, 'variant': 'explainBadDataQuery' }],
    'state': state
  };},

  // Bridge reducer (Migration Batch 3) — see 'set-cap' below.
  'graph:query': (state, event) => {return {
    'effects': [{ 'message': event, 'variant': 'graphQuery' }],
    'state': state
  };},

  // Reproduces `InsightList.handle` (worker.ts) exactly: reads the static
  // insight-preset catalog and echoes it back via `insight:catalog`. Touches
  // no WorkerStateType field, so this is a genuine no-state-change proof of
  // the effect pipeline, not just a placeholder.
  'insight:list': (state, event) => {
    const presets = Insights.list();
    const summaries: Protocol.PresetSummaryType[] = presets.map((p) => {
      return {
        'description': p.description,
        'id': p.id,
        'label': p.label,
        'params': p.params.map((param) => {
          const paramEntry: { 'default'?: number | string; 'label': string; 'name': string } = {
            'label': param.label,
            'name': param.name
          };
          if (param.default !== undefined) {
            paramEntry.default = param.default;
          }
          return paramEntry;
        })
      };
    });
    const message: Protocol.InsightCatalogMsgType = {
      'presets': summaries,
      'queryId': event.queryId,
      'type': 'insight:catalog'
    };
    return {
      'effects': [{ 'message': message, 'variant': 'postToUi' }],
      'state': state
    };
  },

  // Bridge reducer (Migration Batch 2) — see 'set-cap' below. Delegates to the
  // unchanged InsightQuery.handle, still wrapped in the same QueryErrorGuard.
  'insight:query': (state, event) => {return {
    'effects': [{ 'message': event, 'variant': 'insightQuery' }],
    'state': state
  };},

  // Bridge reducer (Migration Batch 2) — see 'set-cap' below. Delegates to the
  // unchanged LineageQueryHandler.handle (reads the detached graph store).
  'lineage:query': (state, event) => {return {
    'effects': [{ 'message': event, 'variant': 'lineageQuery' }],
    'state': state
  };},

  'myrm:clear-context': (state) => {return {
    'effects': [{ 'variant': 'myrmClearContext' }],
    'state': state
  };},

  // Bridge reducer (Migration Batch 3) — see 'set-cap' below.
  'myrm:intent:query': (state, event) => {return {
    'effects': [{ 'message': event, 'variant': 'myrmIntentQuery' }],
    'state': state
  };},

  'myrm:load-context': (state) => {return {
    'effects': [{ 'variant': 'myrmLoadContext' }],
    'state': state
  };},

  'myrm:save-turn': (state, event) => {return {
    'effects': [{ 'turn': event.turn, 'variant': 'myrmSaveTurn' }],
    'state': state
  };},

  // Bridge reducer (Migration Batch 3) — see 'set-cap' below.
  'pockets:geohash-lod': (state, event) => {return {
    'effects': [{ 'message': event, 'variant': 'geohashLodQuery' }],
    'state': state
  };},

  // Bridge reducer (Migration Batch 3) — see 'set-cap' below.
  'pockets:windowed': (state, event) => {return {
    'effects': [{ 'message': event, 'variant': 'windowedPocketsQuery' }],
    'state': state
  };},

  // Bridge reducer (Migration Batch 6) — see 'set-cap' above. Delegates to
  // the unchanged Query.handle (drilldown/evidence projection, 733 lines).
  // See WorkerEffectType.ts's 'query' variant doc for the exact
  // projection-computation + lastDrilldownQuery + QueryErrorGuard ordering
  // the injected runQuery closure must preserve.
  'query': (state, event) => {return {
    'effects': [{ 'message': event, 'variant': 'query' }],
    'state': state
  };},

  // Bridge reducer (Migration Batch 3) — see 'set-cap' below.
  'query-graph:query': (state, event) => {return {
    'effects': [{ 'message': event, 'variant': 'queryGraphQuery' }],
    'state': state
  };},

  // Bridge reducer (Migration Batch 3) — see 'set-cap' below.
  'records:viewport': (state, event) => {return {
    'effects': [{ 'message': event, 'variant': 'viewportRecordsQuery' }],
    'state': state
  };},

  // Bridge reducer (Migration Batch 5) — see 'set-cap' above. Delegates to
  // the unchanged RejectMapping.handle (dead-letter write via RejectsGraph).
  'reject-mapping': (state, event) => {return {
    'effects': [{ 'message': event, 'variant': 'rejectMapping' }],
    'state': state
  };},

  // Real reducer (Migration Batch 4) — NOT a bridge. The old if-branch's
  // `Remap.handle` was already a genuine terminal no-op (a full re-ingest
  // needs the original File, which the worker never retains; the UI-level
  // remap flow handles this via re-upload instead), so this reproduces that
  // exact behavior directly. `Remap` class deleted as dead code.
  'remap': noop,

  // Bridge reducer (Migration Batch 4) — see 'set-cap' below. Delegates to
  // the unchanged Retune.handle, which builds a config from
  // signals/thresholds and calls the still-real Recalc.fromConfig.
  'retune': (state, event) => {return {
    'effects': [{ 'message': event, 'variant': 'retune' }],
    'state': state
  };},

  // Bridge reducer (Migration Batch 3) — see 'set-cap' below.
  'semantic:query': (state, event) => {return {
    'effects': [{ 'message': event, 'variant': 'semanticQuery' }],
    'state': state
  };},

  // Bridge reducer (Migration Batch 1): the actual cap-recompute work is a
  // complex async retry loop over module-level worker.ts state
  // (activeSampleRuntimeState/activePocketRuntimeState/registry) that many
  // still-unmigrated message types also read/write — see WorkerEffectType.ts.
  // This reducer only decides the effect runs; `SetCap.handle` (unchanged,
  // still in worker.ts) does the work via WorkerRuntime's injected `runSetCap`.
  'set-cap': (state, event) => {return {
    'effects': [{ 'message': event, 'variant': 'setCap' }],
    'state': state
  };},

  // Bridge reducer (Migration Batch 4) — see 'set-cap' above. Delegates to
  // the unchanged SetConfig.handle, which calls the still-real Recalc.fromConfig.
  'set-config': (state, event) => {return {
    'effects': [{ 'message': event, 'variant': 'setConfig' }],
    'state': state
  };},

  // Bridge reducer (Migration Batch 1) — see 'set-cap' above. activeLlmConfig
  // stays a worker.ts module-level singleton, read directly by many
  // still-unmigrated handlers; WorkerStateType.activeLlmConfig is not yet
  // wired to real data (see WorkerStateType.ts's categorization doc).
  'set-llm-config': (state, event) => {return {
    'effects': [{ 'config': event.config, 'variant': 'setLlmConfig' }],
    'state': state
  };},

  // Bridge reducer (Migration Batch 3) — see 'set-cap' above. The old
  // if-branch also set lastTimelineQuery = msg BEFORE running the handler
  // (RepostStaleProjections replays it after config changes) — the injected
  // runTimelineQuery closure preserves that exact assign-then-run ordering.
  'timeline:query': (state, event) => {return {
    'effects': [{ 'message': event, 'variant': 'timelineQuery' }],
    'state': state
  };},

  // Bridge reducer (Migration Batch 2) — see 'set-cap' above. Delegates to the
  // unchanged TripsQuery.handle (reads the detached graph store).
  'trips:query': (state, event) => {return {
    'effects': [{ 'message': event, 'variant': 'tripsQuery' }],
    'state': state
  };},

  // Bridge reducer (Migration Batch 7, final) — see 'set-cap' above.
  // Delegates to the unchanged Upload.handle (882 lines across it and
  // IngestAndPost#runLoad/#runFinalize). See WorkerEffectType.ts's 'upload'
  // variant doc for the exact error-handling behavior runUpload preserves.
  'upload': (state, event) => {return {
    'effects': [{ 'message': event, 'variant': 'upload' }],
    'state': state
  };}
};

export class WorkerMachine extends StateMachine<WorkerStateType, WorkerEventType, WorkerEffectType> {

  constructor() { super(); }

  getInitialState(): WorkerStateType {
    const result = WorkerInitialState.make();
    return result;
  }

  reduce(state: WorkerStateType, event: WorkerEventType): FsmStepType<WorkerStateType, WorkerEffectType> {
    const reducer = REDUCERS[event.type] as (
      state: WorkerStateType,
      event: WorkerEventType
    ) => FsmStepType<WorkerStateType, WorkerEffectType>;
    try {
      const result = reducer(state, event);
      return result;
    } catch (err) {
      // Every branch in REDUCERS is a pure, total function over its typed
      // event — this only fires for a malformed event. Surfaced loudly
      // (mirrors AppMachine.reduce's safety net) and dropped rather than
      // rethrown, since the FSM interpreter's drain loop has no recovery path
      // for a thrown transition.
      const error = err instanceof Error ? err : new Error(String(err));
      globalThis.console.error(`[WorkerMachine] reducer threw on '${event.type}'`, { 'event': event, 'stack': error.stack });
      return { 'effects': [], 'state': state };
    }
  }

}
