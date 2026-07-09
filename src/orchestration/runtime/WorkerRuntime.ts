/**
 * WorkerRuntime — integration hub for `WorkerMachine`.
 *
 * Mirrors `src/app/runtime/AppRuntime.ts`'s constructor wiring exactly —
 * `LoggingInterpreter.loggingBuilder(logger, 'worker-machine').withMachine(machine).withHandlers(...).build()`
 * — by importing that same generic `LoggingInterpreter` directly rather than
 * writing a second copy of the interpreter-construction boilerplate.
 * `componentName` is `'worker-machine'` here and `'app-machine'` in
 * `AppRuntime` so FSM log lines from the two runtimes stay distinguishable.
 * `src/app/` and `src/orchestration/` are not separate packages (worker.ts
 * already imports `Protocol`/`ProfitActions` from `src/app/` directly) and
 * `LoggingInterpreter` itself has no DOM/browser-only dependency — it only
 * touches `@studnicky/fsm`, `@studnicky/logger`, and this package's own
 * `Log.entry` — so there is no bundle-boundary reason to fork it.
 *
 * `postToUi` plus every Migration Batch 1-7 bridge effect are wired to real
 * handlers (see `WorkerEffectType.ts`'s module doc for the full list).
 * `graphStoreSync`/`vectorStoreSync`/`persistSnapshot` throw a clear "not
 * yet migrated" error if invoked; nothing dispatches them yet, so this is
 * safe.
 *
 * `WorkerRuntimeDependenciesType` intentionally omits worker.ts's
 * queues/locks/stores/registry/keywordIndex/activeContainer — each is
 * threaded into this constructor by the migration wave that first ports a
 * real reducer needing it. The `myrmGraph`/`run*`/`setActiveLlmConfig`
 * fields are the exception: their message types are migrated, but the
 * underlying state they touch (the myrm session graph, worker.ts's fold
 * accumulator/sample ring, the `activeLlmConfig` singleton, the detached
 * graph store, the campaign accumulator) is still shared with many
 * not-yet-migrated handlers, so they're injected as *bridge* callables that
 * delegate straight into worker.ts's existing (unmodified) handler classes
 * rather than forking a second copy of that state — see
 * `WorkerEffectType.ts`'s module doc.
 *
 * Every bridge effect handler runs through `_runBridge`, which catches and
 * logs (never rethrows) any error a bridge callable throws — see
 * `WorkerEffectType.ts`'s module doc for why: `@studnicky/fsm`'s
 * `EffectInterpreter#drain` permanently wedges dispatch for every
 * subsequent message if any awaited effect handler throws.
 *
 * @module
 */

import type { EffectHandlerMapType, EffectInterpreter } from '@studnicky/fsm';
import type { Logger } from '@studnicky/logger';

import type { Protocol } from '../../app/worker/protocol.js';
import type { LlmWorkerConfigType } from '../../llm/providers/ProviderId.js';
import type { MyrmTurnType } from '../../myrm/MyrmTurn.js';
import type { WorkerEffectType } from '../machine/WorkerEffectType.js';
import type { WorkerEventType } from '../machine/WorkerEventType.js';
import type { WorkerStateType } from '../machine/WorkerStateType.js';

import { LoggingInterpreter } from '../../app/runtime/LoggingInterpreter.js';
import { Log } from '../Log.js';
import { WorkerMachine } from '../machine/WorkerMachine.js';

/** Minimal surface `WorkerRuntime` needs from worker.ts's `workerContext` — avoids importing worker.ts's private `WorkerContextType`. */
type WorkerPostMessageInterface = {
  postMessage(msg: unknown): void;
};

/** Minimal surface `WorkerRuntime` needs from worker.ts's `myrmGraph` singleton. */
type MyrmGraphBridgeInterface = {
  clear(): void;
  loadContext(): MyrmTurnType[];
  saveTurn(turn: MyrmTurnType): void;
};

/**
 * Bridge callables — each pre-bound to `workerContext` by worker.ts, so
 * `WorkerRuntime` only ever passes the original message through. Every one
 * delegates to a still-real, unmodified handler class (see
 * `WorkerEffectType.ts`'s module doc for the full list).
 */
type WorkerRuntimeDependenciesType = {
  readonly 'logger': Logger;
  readonly 'myrmGraph': MyrmGraphBridgeInterface;
  readonly 'runArcAssociationsQuery': (message: Protocol.ArcAssociationsQueryMsgType) => void;
  /** Delegates to worker.ts's still-real `Clear.handle` — resets nearly every module-level singleton. */
  readonly 'runClear': (message: Protocol.ClearMsgType) => Promise<void>;
  readonly 'runComposeSparqlQuery': (message: Protocol.ComposeSparqlQueryMsgType) => Promise<void>;
  readonly 'runConfirmMapping': (message: Protocol.ConfirmMappingMsgType) => Promise<void>;
  readonly 'runConfirmSource': (message: Protocol.ConfirmSourceMsgType) => Promise<void>;
  readonly 'runExperimentQuery': (message: Protocol.ExperimentQueryMsgType) => Promise<void>;
  readonly 'runExplainBadDataQuery': (message: Protocol.ExplainBadDataQueryMsgType) => Promise<void>;
  readonly 'runGeohashLodQuery': (message: Protocol.GeohashLodQueryMsgType) => void;
  readonly 'runGraphQuery': (message: Protocol.GraphQueryMsgType) => Promise<void>;
  readonly 'runInsightQuery': (message: Protocol.InsightQueryMsgType) => Promise<void>;
  readonly 'runLineageQuery': (message: Protocol.LineageQueryMsgType) => Promise<void>;
  readonly 'runMyrmIntentQuery': (message: Protocol.MyrmIntentQueryMsgType) => Promise<void>;
  /** Reproduces the old if-branch's projection computation + conditional `lastDrilldownQuery` assignment + `QueryErrorGuard.run` wrap — see `WorkerEffectType.ts`'s `'query'` variant doc. */
  readonly 'runQuery': (message: Protocol.QueryMsgType) => Promise<void>;
  readonly 'runQueryGraphQuery': (message: Protocol.QueryGraphQueryMsgType) => Promise<void>;
  readonly 'runRejectMapping': (message: Protocol.RejectMappingMsgType) => Promise<void>;
  readonly 'runRetune': (message: Protocol.RetuneMsgType) => Promise<void>;
  readonly 'runSemanticQuery': (message: Protocol.SemanticQueryMsgType) => Promise<void>;
  /** Delegates to worker.ts's still-real `SetCap.handle` — pre-bound to `workerContext`, so it takes only the message. */
  readonly 'runSetCap': (message: Protocol.SetCapMsgType) => Promise<void>;
  readonly 'runSetConfig': (message: Protocol.SetConfigMsgType) => Promise<void>;
  /** Also sets worker.ts's `lastTimelineQuery` before running — matches the old if-branch's exact side effect (see `WorkerEffectType.ts`). */
  readonly 'runTimelineQuery': (message: Protocol.TimelineQueryMsgType) => Promise<void>;
  readonly 'runTripsQuery': (message: Protocol.TripsQueryMsgType) => Promise<void>;
  /** Already reproduces the old if-branch's own `.catch()` internally (logs + posts a real `ingest:error`) — see `WorkerEffectType.ts`'s `'upload'` variant doc. */
  readonly 'runUpload': (message: Protocol.UploadMsgType) => Promise<void>;
  readonly 'runViewportRecordsQuery': (message: Protocol.ViewportRecordsQueryMsgType) => Promise<void>;
  readonly 'runWindowedPocketsQuery': (message: Protocol.WindowedPocketsQueryMsgType) => Promise<void>;
  readonly 'setActiveLlmConfig': (config: LlmWorkerConfigType) => void;
  readonly 'workerContext': WorkerPostMessageInterface;
};

export class WorkerRuntime {

  private readonly _interpreter: EffectInterpreter<WorkerStateType, WorkerEventType, WorkerEffectType>;
  private readonly _logger: Logger;
  private readonly _myrmGraph: MyrmGraphBridgeInterface;
  private readonly _runArcAssociationsQuery: (message: Protocol.ArcAssociationsQueryMsgType) => void;
  private readonly _runClear: (message: Protocol.ClearMsgType) => Promise<void>;
  private readonly _runComposeSparqlQuery: (message: Protocol.ComposeSparqlQueryMsgType) => Promise<void>;
  private readonly _runConfirmMapping: (message: Protocol.ConfirmMappingMsgType) => Promise<void>;
  private readonly _runConfirmSource: (message: Protocol.ConfirmSourceMsgType) => Promise<void>;
  private readonly _runExperimentQuery: (message: Protocol.ExperimentQueryMsgType) => Promise<void>;
  private readonly _runExplainBadDataQuery: (message: Protocol.ExplainBadDataQueryMsgType) => Promise<void>;
  private readonly _runGeohashLodQuery: (message: Protocol.GeohashLodQueryMsgType) => void;
  private readonly _runGraphQuery: (message: Protocol.GraphQueryMsgType) => Promise<void>;
  private readonly _runInsightQuery: (message: Protocol.InsightQueryMsgType) => Promise<void>;
  private readonly _runLineageQuery: (message: Protocol.LineageQueryMsgType) => Promise<void>;
  private readonly _runMyrmIntentQuery: (message: Protocol.MyrmIntentQueryMsgType) => Promise<void>;
  private readonly _runQuery: (message: Protocol.QueryMsgType) => Promise<void>;
  private readonly _runQueryGraphQuery: (message: Protocol.QueryGraphQueryMsgType) => Promise<void>;
  private readonly _runRejectMapping: (message: Protocol.RejectMappingMsgType) => Promise<void>;
  private readonly _runRetune: (message: Protocol.RetuneMsgType) => Promise<void>;
  private readonly _runSemanticQuery: (message: Protocol.SemanticQueryMsgType) => Promise<void>;
  private readonly _runSetCap: (message: Protocol.SetCapMsgType) => Promise<void>;
  private readonly _runSetConfig: (message: Protocol.SetConfigMsgType) => Promise<void>;
  private readonly _runTimelineQuery: (message: Protocol.TimelineQueryMsgType) => Promise<void>;
  private readonly _runTripsQuery: (message: Protocol.TripsQueryMsgType) => Promise<void>;
  private readonly _runUpload: (message: Protocol.UploadMsgType) => Promise<void>;
  private readonly _runViewportRecordsQuery: (message: Protocol.ViewportRecordsQueryMsgType) => Promise<void>;
  private readonly _runWindowedPocketsQuery: (message: Protocol.WindowedPocketsQueryMsgType) => Promise<void>;
  private readonly _setActiveLlmConfig: (config: LlmWorkerConfigType) => void;
  private readonly _workerContext: WorkerPostMessageInterface;
  private _started: boolean;

  constructor(dependencies: WorkerRuntimeDependenciesType) {
    this._started = false;
    this._logger = dependencies.logger;
    this._myrmGraph = dependencies.myrmGraph;
    this._runArcAssociationsQuery = dependencies.runArcAssociationsQuery;
    this._runClear = dependencies.runClear;
    this._runComposeSparqlQuery = dependencies.runComposeSparqlQuery;
    this._runConfirmMapping = dependencies.runConfirmMapping;
    this._runConfirmSource = dependencies.runConfirmSource;
    this._runExperimentQuery = dependencies.runExperimentQuery;
    this._runExplainBadDataQuery = dependencies.runExplainBadDataQuery;
    this._runGeohashLodQuery = dependencies.runGeohashLodQuery;
    this._runGraphQuery = dependencies.runGraphQuery;
    this._runInsightQuery = dependencies.runInsightQuery;
    this._runLineageQuery = dependencies.runLineageQuery;
    this._runMyrmIntentQuery = dependencies.runMyrmIntentQuery;
    this._runQuery = dependencies.runQuery;
    this._runQueryGraphQuery = dependencies.runQueryGraphQuery;
    this._runRejectMapping = dependencies.runRejectMapping;
    this._runRetune = dependencies.runRetune;
    this._runSemanticQuery = dependencies.runSemanticQuery;
    this._runSetCap = dependencies.runSetCap;
    this._runSetConfig = dependencies.runSetConfig;
    this._runTimelineQuery = dependencies.runTimelineQuery;
    this._runTripsQuery = dependencies.runTripsQuery;
    this._runUpload = dependencies.runUpload;
    this._runViewportRecordsQuery = dependencies.runViewportRecordsQuery;
    this._runWindowedPocketsQuery = dependencies.runWindowedPocketsQuery;
    this._setActiveLlmConfig = dependencies.setActiveLlmConfig;
    this._workerContext = dependencies.workerContext;
    const machine = new WorkerMachine();
    this._interpreter = LoggingInterpreter.loggingBuilder<WorkerStateType, WorkerEventType, WorkerEffectType>(dependencies.logger, 'worker-machine')
      .withMachine(machine)
      .withHandlers(this._makeHandlers())
      .build();
  }

  start(): void {
    if (this._started) {
      return;
    }
    this._started = true;
    this._interpreter.start();
  }

  stop(): void {
    this._interpreter.stop();
  }

  dispatch(event: WorkerEventType): Promise<void> {
    const result = this._interpreter.send(event);
    return result;
  }

  subscribe(listener: (state: WorkerStateType) => void): () => void {
    const result = this._interpreter.subscribe(listener);
    return result;
  }

  getState(): WorkerStateType {
    const result = this._interpreter.getState();
    return result;
  }

  /**
   * Runs a bridge callable, catching and logging (never rethrowing) any
   * error. `@studnicky/fsm`'s `EffectInterpreter#drain` never resets its
   * internal `#draining` flag if an awaited effect handler throws, which
   * permanently wedges dispatch for every subsequent message — see this
   * file's module doc and `WorkerEffectType.ts`'s module doc. Every bridge
   * handler in `_makeHandlers` routes through this instead of awaiting its
   * `_run*` callable directly.
   */
  private async _runBridge<TMessage>(variant: string, message: TMessage, fn: (message: TMessage) => Promise<void> | void): Promise<void> {
    try {
      await fn(message);
    } catch (err) {
      const error = err instanceof Error ? err : new Error(String(err));
      this._logger.error(Log.entry({
        'component': 'worker-runtime',
        'context': { 'error': error.message, 'variant': variant },
        'message': `bridge effect '${variant}' threw: ${error.message}`,
        'operation': 'bridge-effect-error'
      }));
    }
  }

  private _makeHandlers(): EffectHandlerMapType<WorkerEffectType> {
    return {
      'arcAssociationsQuery': async (effect) => {
        await this._runBridge('arcAssociationsQuery', effect.message, this._runArcAssociationsQuery);
      },
      'clear': async (effect) => {
        await this._runBridge('clear', effect.message, this._runClear);
      },
      'composeSparqlQuery': async (effect) => {
        await this._runBridge('composeSparqlQuery', effect.message, this._runComposeSparqlQuery);
      },
      'confirmMapping': async (effect) => {
        await this._runBridge('confirmMapping', effect.message, this._runConfirmMapping);
      },
      'confirmSource': async (effect) => {
        await this._runBridge('confirmSource', effect.message, this._runConfirmSource);
      },
      'experimentQuery': async (effect) => {
        await this._runBridge('experimentQuery', effect.message, this._runExperimentQuery);
      },
      'explainBadDataQuery': async (effect) => {
        await this._runBridge('explainBadDataQuery', effect.message, this._runExplainBadDataQuery);
      },
      'geohashLodQuery': async (effect) => {
        await this._runBridge('geohashLodQuery', effect.message, this._runGeohashLodQuery);
      },
      'graphQuery': async (effect) => {
        await this._runBridge('graphQuery', effect.message, this._runGraphQuery);
      },
      'graphStoreSync': () => {
        throw new Error('WorkerRuntime: graphStoreSync effect not yet migrated');
      },
      'insightQuery': async (effect) => {
        await this._runBridge('insightQuery', effect.message, this._runInsightQuery);
      },
      'lineageQuery': async (effect) => {
        await this._runBridge('lineageQuery', effect.message, this._runLineageQuery);
      },
      'myrmClearContext': async () => {
        await this._runBridge('myrmClearContext', undefined, () => { this._myrmGraph.clear(); });
      },
      'myrmIntentQuery': async (effect) => {
        await this._runBridge('myrmIntentQuery', effect.message, this._runMyrmIntentQuery);
      },
      'myrmLoadContext': async () => {
        await this._runBridge('myrmLoadContext', undefined, () => {
          const turns = this._myrmGraph.loadContext();
          this._workerContext.postMessage({ 'turns': turns, 'type': 'myrm:context' } satisfies Protocol.MyrmContextMsgType);
        });
      },
      'myrmSaveTurn': async (effect) => {
        await this._runBridge('myrmSaveTurn', effect.turn, (turn) => { this._myrmGraph.saveTurn(turn); });
      },
      'persistSnapshot': () => {
        throw new Error('WorkerRuntime: persistSnapshot effect not yet migrated');
      },
      'postToUi': async (effect) => {
        await this._runBridge('postToUi', effect.message, (message) => { this._workerContext.postMessage(message); });
      },
      'query': async (effect) => {
        await this._runBridge('query', effect.message, this._runQuery);
      },
      'queryGraphQuery': async (effect) => {
        await this._runBridge('queryGraphQuery', effect.message, this._runQueryGraphQuery);
      },
      'rejectMapping': async (effect) => {
        await this._runBridge('rejectMapping', effect.message, this._runRejectMapping);
      },
      'retune': async (effect) => {
        await this._runBridge('retune', effect.message, this._runRetune);
      },
      'semanticQuery': async (effect) => {
        await this._runBridge('semanticQuery', effect.message, this._runSemanticQuery);
      },
      'setCap': async (effect) => {
        await this._runBridge('setCap', effect.message, this._runSetCap);
      },
      'setConfig': async (effect) => {
        await this._runBridge('setConfig', effect.message, this._runSetConfig);
      },
      'setLlmConfig': async (effect) => {
        await this._runBridge('setLlmConfig', effect.config, this._setActiveLlmConfig);
      },
      'timelineQuery': async (effect) => {
        await this._runBridge('timelineQuery', effect.message, this._runTimelineQuery);
      },
      'tripsQuery': async (effect) => {
        await this._runBridge('tripsQuery', effect.message, this._runTripsQuery);
      },
      'upload': async (effect) => {
        await this._runBridge('upload', effect.message, this._runUpload);
      },
      'vectorStoreSync': () => {
        throw new Error('WorkerRuntime: vectorStoreSync effect not yet migrated');
      },
      'viewportRecordsQuery': async (effect) => {
        await this._runBridge('viewportRecordsQuery', effect.message, this._runViewportRecordsQuery);
      },
      'windowedPocketsQuery': async (effect) => {
        await this._runBridge('windowedPocketsQuery', effect.message, this._runWindowedPocketsQuery);
      }
    };
  }

}
