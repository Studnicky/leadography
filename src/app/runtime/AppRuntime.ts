/**
 * AppRuntime — integration hub.
 *
 * Wires:
 *   LoggingEventBus → LoggingInterpreter  (bus events → machine)
 *   WorkerClient → LoggingEventBus        (worker messages → bus events)
 *   LoggingInterpreter handlers           → WorkerClient + Generators + StreamDownload
 *
 * @module
 */

import type { EffectHandlerMapType, EffectInterpreter } from '@studnicky/fsm';
import type { LogLevelStringType } from '@studnicky/logger/types';

import { ConsoleTransport, Logger } from '@studnicky/logger';

import type { AppEffectType } from '../machine/AppEffect.js';
import type { AppEventType } from '../machine/AppEvent.js';
import type { AppStateType } from '../machine/AppStateType.js';
import type { Protocol } from '../worker/protocol.js';

import { NoopLlmClient } from '../../llm/NoopLlmClient.js';
import { LlmProvider } from '../../llm/providers/LlmProvider.js';
import { EvidencePayloadMapper } from '../../narrative/EvidencePayloadMapper.js';
import { NarrativeComposer } from '../../narrative/NarrativeComposer.js';
import { ThemePreference } from '../../storage/ThemePreference.js';
import { DrilldownScope } from '../drilldown/DrilldownScope.js';
import { AppMachine } from '../machine/AppMachine.js';
import { StagePhaseGate } from '../machine/StagePhaseGate.js';
import { buildPaletteArtifact } from '../theme/BuildPaletteArtifact.js';
import { ColorSeed } from '../theme/ColorSeed.js';
import { iridisEngine } from '../theme/iridisEngine.js';
import { leadographyRoleSchema } from '../theme/leadographyRoleSchema.js';
import { RoleSchemaRegistry } from '../theme/RoleSchemaRegistry.js';
import { LoggingEventBus } from './LoggingEventBus.js';
import { LoggingInterpreter } from './LoggingInterpreter.js';
import { WorkerClient } from './WorkerClient.js';
import { WorkerQueryClient } from './WorkerQueryClient.js';

type AppBusTopicMapType = { 'event': AppEventType };

// ── Runtime log forwarding ────────────────────────────────────────────────────
// Numeric levels: trace=0, debug=1, info=2, warn=3, error=4.
const DEFAULT_APP_LOG_LEVEL: LogLevelStringType = 'warn';
const DEFAULT_WORKER_LOG_THRESHOLD = 3;

const APP_LOG_LEVEL_DISPATCH: Readonly<Record<string, LogLevelStringType>> = {
  'debug': 'debug',
  'error': 'error',
  'info': 'info',
  'silent': 'silent',
  'trace': 'trace',
  'warn': 'warn'
};

const WORKER_LOG_LEVEL_NUM: Readonly<Record<string, number>> = {
  'debug': 1,
  'error': 4,
  'info': 2,
  'silent': 5,
  'trace': 0,
  'warn': 3
};

// Dispatch map: level name → bound console method. trace maps to console.debug
// because console.trace prints a stack trace (unhelpful for worker log lines).
const WORKER_LOG_DISPATCH: Readonly<Record<string, (line: string) => void>> = {
  'debug': (line) => { globalThis.console.debug('[worker]', line); },
  'error': (line) => { globalThis.console.error('[worker]', line); },
  'info': (line) => { globalThis.console.info('[worker]', line); },
  'trace': (line) => { globalThis.console.debug('[worker]', line); },
  'warn': (line) => { globalThis.console.warn('[worker]', line); }
};

function runtimeLogLevel(): LogLevelStringType {
  const state = globalThis as typeof globalThis & { readonly '__leadographyAppLogLevel'?: string };
  const queryLevel = typeof globalThis.location === 'undefined'
    ? null
    : new URLSearchParams(globalThis.location.search).get('appLogLevel');
  return APP_LOG_LEVEL_DISPATCH[state.__leadographyAppLogLevel ?? queryLevel ?? ''] ?? DEFAULT_APP_LOG_LEVEL;
}

function workerLogThreshold(level: LogLevelStringType): number {
  return WORKER_LOG_LEVEL_NUM[level] ?? DEFAULT_WORKER_LOG_THRESHOLD;
}

class WorkerMsgToEvent {
  static map(msg: Protocol.WorkerToUiMsgType): AppEventType | null {
    if (msg.type === 'ingest:progress') {
      return { 'progress': msg.progress, 'type': 'INGEST_PROGRESS' };
    }
    if (msg.type === 'aggregate:delta') {
      return { 'pockets': msg.pockets, 'type': 'AGGREGATE_DELTA' };
    }
    if (msg.type === 'reject:row') {
      return { 'rows': msg.rows, 'type': 'REJECT_ROW' };
    }
    if (msg.type === 'ingest:error') {
      return { 'message': msg.message, 'stage': msg.stage, 'type': 'INGEST_ERROR', 'uploadId': msg.uploadId };
    }
    if (msg.type === 'query:result') {
      const payload = msg.payload;
      if (payload !== null && 'confidence' in payload) {
        return { 'payload': payload, 'queryId': msg.queryId, 'type': 'EVIDENCE_RESULT' };
      }
      return { 'payload': payload, 'queryId': msg.queryId, 'type': 'DRILLDOWN_RESULT' };
    }
    if (msg.type === 'graph:progress') {
      return null;
    }
    if (msg.type === 'graph:result') {
      return null;
    }
    if (msg.type === 'query:error') {
      return { 'message': msg.message, 'projection': msg.projection, 'queryId': msg.queryId, 'type': 'QUERY_ERROR' };
    }
    if (msg.type === 'semantic:result') {
      return { 'hits': msg.hits, 'queryId': msg.queryId, 'type': 'SEMANTIC_RESULT' };
    }
    if (msg.type === 'insight:result') {
      return { ...(msg.auto === undefined ? {} : { 'auto': msg.auto }), 'columns': msg.columns, 'preset': msg.preset, 'queryId': msg.queryId, 'ready': msg.ready, 'rows': msg.rows, 'type': 'INSIGHT_RESULT' };
    }
    if (msg.type === 'insight:catalog') {
      return { 'presets': msg.presets, 'queryId': msg.queryId, 'type': 'INSIGHT_CATALOG' };
    }
    if (msg.type === 'cleared') {
      return { 'type': 'CLEARED' };
    }
    if (msg.type === 'data:gap') {
      return {
        'gaps': msg.gaps,
        'globalWarnings': msg.globalWarnings,
        'lowSamplePocketIds': msg.lowSamplePocketIds,
        'type': 'DATA_GAPS'
      };
    }
    if (msg.type === 'load:progress') {
      return { 'processed': msg.processed, 'total': msg.total, 'type': 'LOAD_PROGRESS' };
    }
    if (msg.type === 'load:complete') {
      return {
        'dateWindow': msg.dateWindow,
        'recordCount': msg.recordCount,
        'sampleCount': msg.sampleCount,
        'type': 'LOAD_COMPLETE'
      };
    }
    if (msg.type === 'reify:progress') {
      return { 'processed': msg.processed, 'total': msg.total, 'type': 'REIFY_PROGRESS' };
    }
    if (msg.type === 'reify:complete') {
      return { 'entityCount': msg.entityCount, 'quadCount': msg.quadCount, 'type': 'REIFY_COMPLETE' };
    }
    if (msg.type === 'embed:progress') {
      return { 'processed': msg.processed, 'total': msg.total, 'type': 'EMBED_PROGRESS' };
    }
    if (msg.type === 'pipeline:ready') {
      return { 'type': 'EMBED_COMPLETE', 'vectorCount': msg.vectorCount };
    }
    if (msg.type === 'embed:complete') {
      return { 'type': 'EMBED_COMPLETE', 'vectorCount': msg.vectorCount };
    }
    if (msg.type === 'trips:result') {
      return { 'degenerateCount': msg.degenerateCount, 'queryId': msg.queryId, 'trips': msg.trips, 'type': 'TRIPS_RESULT' };
    }
    if (msg.type === 'source:detected') {
      return {
        'autoProceeded': msg.autoProceeded,
        'confidence': msg.confidence,
        'detectedModel': msg.detectedModel,
        'fileName': msg.fileName,
        'recordType': msg.recordType,
        'type': 'SOURCE_DETECTED',
        'uploadId': msg.uploadId
      };
    }
    if (msg.type === 'schema:proposed') {
      return {
        'columns': msg.columns,
        'fileName': msg.fileName,
        'fingerprintGuess': msg.fingerprintGuess,
        'inducedSchemaId': msg.inducedSchemaId,
        'type': 'SCHEMA_PROPOSED',
        'uploadId': msg.uploadId
      };
    }
    if (msg.type === 'timeline:result') {
      return {
        'buckets': msg.buckets,
        'queryId': msg.queryId,
        'range': msg.range,
        'type': 'TIMELINE_RESULT'
      };
    }
    if (msg.type === 'drilldown:map') {
      return { 'points': msg.points, 'queryId': msg.queryId, 'type': 'DRILLDOWN_MAP_RESULT' };
    }
    if (msg.type === 'anomaly:detected') {
      return { 'anomalies': msg.anomalies, 'type': 'ANOMALIES_DETECTED' };
    }
    if (msg.type === 'experiment:result') {
      return { 'analysis': msg.analysis, ...(msg.auto === undefined ? {} : { 'auto': msg.auto }), 'queryId': msg.queryId, 'rows': msg.rows, 'type': 'EXPERIMENT_RESULT' };
    }
    if (msg.type === 'myrm:context') {
      return { 'turns': msg.turns, 'type': 'MYRM_CONTEXT' };
    }
    if (msg.type === 'persistence:status') {
      return {
        'expiresAt': msg.expiresAt,
        'message': msg.message,
        'savedAt': msg.savedAt,
        'stateVersion': msg.stateVersion,
        'status': msg.status,
        'type': 'PERSISTENCE_STATUS'
      };
    }
    return null;
  }
}

export class AppRuntime {

  private readonly _bus: LoggingEventBus<AppBusTopicMapType>;
  private readonly _interpreter: EffectInterpreter<AppStateType, AppEventType, AppEffectType>;
  private readonly _queryClient: WorkerQueryClient;
  private readonly _worker: WorkerClient;
  private _connectorTimer: ReturnType<typeof globalThis.setTimeout> | null;
  private _connectorTimerSignature: string | null;
  private _drilldownDataSignature: string | null;
  private _timelineSignature: string | null;
  private _tripsSignature: string | null;
  private _stateUnsubscribe: (() => void) | null;
  private _started: boolean;
  private readonly _workerLogThreshold: number;

  constructor() {
    this._started = false;
    this._connectorTimer = null;
    this._connectorTimerSignature = null;
    this._drilldownDataSignature = null;
    this._timelineSignature = null;
    this._tripsSignature = null;
    this._stateUnsubscribe = null;
    const logLevel = runtimeLogLevel();
    this._workerLogThreshold = workerLogThreshold(logLevel);
    const logger = Logger.create({ 'level': logLevel, 'transports': [ConsoleTransport.create({ 'level': logLevel })] });
    this._bus = new LoggingEventBus<AppBusTopicMapType>(logger);
    this._worker = new WorkerClient();
    this._queryClient = new WorkerQueryClient(this._worker);
    const machine = new AppMachine();
    this._interpreter = LoggingInterpreter.loggingBuilder<AppStateType, AppEventType, AppEffectType>(logger, 'app-machine')
      .withMachine(machine)
      .withHandlers(this._makeHandlers())
      .build();
    // Start synchronously at construction so getState()/subscribe() are valid
    // on React's first render (useSyncExternalStore reads getState before effects run).
    this.start();
  }

  start(): void {
    if (this._started) {
      return;
    }
    this._started = true;
    this._interpreter.start();
    this._stateUnsubscribe = this._interpreter.subscribe((state) => {
      this._syncConnectorSchedule(state);

      const nextDataSignature = AppRuntime.#drilldownDataSignature(state);
      const nextTimelineSignature = AppRuntime.#timelineSignature(state);
      const nextTripsSignature = AppRuntime.#tripsSignature(state);
      const drilldownScope = state.drilldownScope ?? DrilldownScope.all();
      const hasLoadedData = state.recordCount > 0;
      const stageReadyForProjection = StagePhaseGate.isProjectionReady(state.stage.phase);

      const shouldAutoRunDrilldown = hasLoadedData
        && state.drilldownStatus.status !== 'loading'
        && nextDataSignature !== this._drilldownDataSignature
        && stageReadyForProjection;
      const shouldAutoRequestTimeline = hasLoadedData
        && stageReadyForProjection
        && state.timelineStatus.status !== 'loading'
        && nextTimelineSignature !== this._timelineSignature;
      const shouldRequestTrips = state.tripsVisible
        && !state.tripsPending
        && nextTripsSignature !== this._tripsSignature;

      if (shouldAutoRunDrilldown) {
        void this.dispatch({
          'drilldownConfig': state.drilldownConfig,
          'force': true,
          'queryId': `dd-enrich-${Date.now()}`,
          'scope': drilldownScope,
          'type': 'RUN_DRILLDOWN'
        });
      }

      if (shouldAutoRequestTimeline) {
        this._timelineSignature = nextTimelineSignature;
        void this.dispatch({ 'queryId': `tl-${Date.now()}`, 'type': 'REQUEST_TIMELINE' });
      }
      if (shouldRequestTrips) {
        this._tripsSignature = nextTripsSignature;
        void this.dispatch({ 'queryId': `trips-${Date.now()}`, 'type': 'REQUEST_TRIPS' });
      }

      this._drilldownDataSignature = nextDataSignature;
      if (!shouldRequestTrips && this._tripsSignature === null) {
        this._tripsSignature = nextTripsSignature;
      }
    });

    // Bridge bus → machine. send() is async — errors from the interpreter's
    // drain are caught here so a single bad reducer can't permanently lock the
    // drain loop (which leaves #draining=true and silently drops all subsequent
    // events). The reducer itself already catches and logs its own errors (and
    // returns state unchanged), so this path is a last-resort safety net.
    this._bus.subscribe('event', (event) => {
      this._interpreter.send(event).catch((err) => {
        globalThis.console.error('[AppRuntime] interpreter.send threw on', (event as { 'type': string }).type, err);
      });
    });

    // Bridge worker → bus
    this._worker.onMessage((msg) => {
      if (msg.type === 'log') {
        const levelNum = WORKER_LOG_LEVEL_NUM[msg.level] ?? this._workerLogThreshold;
        if (levelNum >= this._workerLogThreshold) {
          const dispatch = WORKER_LOG_DISPATCH[msg.level];
          if (dispatch !== undefined) {
            dispatch(msg.line);
          } else {
            globalThis.console.log('[worker]', msg.line);
          }
        }
        return;
      }
      const event = WorkerMsgToEvent.map(msg);
      if (event !== null) {
        void this._bus.publish('event', event);
      }
    });

    // Request the insight catalog on startup (direct worker send, not an FSM event)
    this._worker.send({ 'queryId': `catalog-${Date.now()}`, 'type': 'insight:list' });

    // Derive the initial palette from the user's persisted theme choice,
    // falling back to the default seed set when nothing has been saved yet.
    const persistedTheme = ThemePreference.load();
    void this._bus.publish('event', {
      'mode': persistedTheme?.mode ?? 'dark',
      'schema': persistedTheme?.schema ?? 'leadography',
      'seeds': [...(persistedTheme?.seeds ?? ColorSeed.DEFAULT_SEEDS)],
      'type': 'SET_THEME'
    });

    // Resolve the active LLM backend and forward a serialisable config to the
    // worker so the ingest pipeline has a real client on the first upload.
    void LlmProvider.resolveConfig().then((llmConfig) => {
      if (llmConfig !== null) {
        this._worker.send({ 'config': llmConfig, 'type': 'set-llm-config' });
      }
    });
  }

  stop(): void {
    if (this._stateUnsubscribe !== null) {
      this._stateUnsubscribe();
      this._stateUnsubscribe = null;
    }
    this._clearConnectorTimer();
    this._interpreter.stop();
    this._worker.terminate();
  }

  dispatch(event: AppEventType): Promise<void> {
    const result = this._bus.publish('event', event);
    return result;
  }

  subscribe(listener: (state: AppStateType) => void): () => void {
    const result = this._interpreter.subscribe(listener);
    return result;
  }

  onWorkerMessage(handler: (msg: Protocol.WorkerToUiMsgType) => void): () => void {
    const result = this._worker.onMessage(handler);
    return result;
  }

  getState(): AppStateType {
    const result = this._interpreter.getState();
    return result;
  }

  get queryClient(): WorkerQueryClient {
    return this._queryClient;
  }

  private _clearConnectorTimer(): void {
    if (this._connectorTimer !== null) {
      globalThis.clearTimeout(this._connectorTimer);
      this._connectorTimer = null;
    }
    this._connectorTimerSignature = null;
  }

  private _syncConnectorSchedule(state: AppStateType): void {
    const job = state.connectorRefresh;
    if (!job.enabled || job.nextRunAt === null || job.status === 'running' || state.variant === 'ingesting') {
      this._clearConnectorTimer();
      return;
    }
    const signature = `${job.nextRunAt}:${job.intervalMs}:${job.status}`;
    if (signature === this._connectorTimerSignature) {
      return;
    }
    this._clearConnectorTimer();
    this._connectorTimerSignature = signature;
    const delayMs = Math.max(0, job.nextRunAt - Date.now());
    this._connectorTimer = globalThis.setTimeout(() => {
      this._connectorTimer = null;
      this._connectorTimerSignature = null;
      void this.dispatch({ 'type': 'RUN_CONNECTOR_REFRESH' });
    }, delayMs);
  }

  private _makeHandlers(): EffectHandlerMapType<AppEffectType> {
    return {
      'applyCssVars': (effect) => {
        const STYLE_ID = 'iridis-vars';
        let el = document.getElementById(STYLE_ID);
        if (el === null) {
          el = document.createElement('style');
          el.id = STYLE_ID;
          document.head.appendChild(el);
        }
        el.textContent = effect.css;
      },
      'composeNarrative': async (effect) => {
        const llm = (await LlmProvider.resolve()) ?? new NoopLlmClient();
        const mapper = new EvidencePayloadMapper();
        const evidencePayload = mapper.map(effect.evidence);
        const composer = new NarrativeComposer(llm);
        const output = await composer.compose(evidencePayload);
        await this._bus.publish('event', { 'narrative': output.narrative, 'type': 'NARRATIVE_RESULT' });
      },
      'derivePalette': async (effect) => {
        const roleSchema = RoleSchemaRegistry[effect.schema] ?? leadographyRoleSchema;
        const engineState = await iridisEngine.run({
          'colors': [...effect.seeds],
          // iridis exists FOR accessibility (F-U-6) — every text-bearing
          // contrastPair in the schema now declares its own AAA (7:1)
          // minRatio directly (in both modes, not just dark), so no blanket
          // `contrast.level` floor is set here: that global floor applies
          // indiscriminately to every declared pair, including the
          // chart-*/background pairs that are deliberately kept at the
          // non-text 3:1 UI-component floor. `runtime.framing` drives the
          // role schema's lightness ladder to a genuinely distinct
          // light-mode palette (mirrored around the midpoint) instead of
          // resolving the same values under a different contrast floor.
          'metadata': { 'cssVarPrefix': '--' },
          'roles': roleSchema,
          'runtime': { 'framing': effect.mode }
        });
        const palette = buildPaletteArtifact(engineState);
        await this._bus.publish('event', { 'palette': palette, 'type': 'PALETTE_DERIVED' });
      },
      'generateAndIngest': async (effect) => {
        const { Generators } = await import('../../generators/index.js');
        // Re-resolve the active LLM backend before the upload batch so the
        // worker has the freshest config (handles key rotation mid-session).
        const llmConfig = await LlmProvider.resolveConfig();
        const gc = effect.genConfig;
        const plan = Generators.plan({ 'selections': gc.selections, 'totalCount': gc.count });
        if (llmConfig !== null) {
          this._worker.send({ 'config': llmConfig, 'type': 'set-llm-config' });
        }
        // F-PERF-12: generation is independent per platform — run all exports
        // concurrently instead of one-at-a-time. The worker sends below stay
        // sequential and in plan order: overlapping 'upload' messages would
        // race worker.ts's shared module-level ingest state.
        const exports = await Promise.all(plan.map((item) => {
          const result = Generators.generateExport({
            'options': {
              'anchorJitterDeg': gc.anchorJitterDeg,
              'approvalRateTierA': gc.approvalRateTierA,
              'approvalRateTierB': gc.approvalRateTierB,
              ...(gc.blankFillRate !== null ? { 'blankFillRate': gc.blankFillRate } : {}),
              'count': item.count,
              'emptyRateMax': gc.emptyRateMax,
              'emptyRateMin': gc.emptyRateMin,
              'format': item.format,
              'geoClusterProb': gc.geoClusterProb,
              'geoTierBias': gc.geoTierBias,
              'gzip': gc.gzip,
              'payoutMax': gc.payoutMax,
              'payoutMin': gc.payoutMin,
              'platform': item.platform,
              'revenueMax': gc.revenueMax,
              'revenueMin': gc.revenueMin,
              'seed': gc.seed,
              ...(gc.targetCountries.length === 1 ? { 'targetCountry': gc.targetCountries[0] } : {})
            }
          });
          return result;
        }));
        for (let i = 0; i < plan.length; i++) {
          const item = plan[i];
          const exp = exports[i];
          if (item === undefined || exp === undefined) { continue; }
          const uploadId = `demo-${Date.now()}-${item.platform}`;
          const file = new File([exp.bytes.buffer as ArrayBuffer], exp.filename, { 'type': exp.mimeType });
          this._worker.send({ 'file': file, 'type': 'upload', 'uploadId': uploadId });
        }
      },
      'myrmClearContext': () => {
        this._worker.send({ 'type': 'myrm:clear-context' });
      },
      'myrmLoadContext': () => {
        this._worker.send({ 'type': 'myrm:load-context' });
      },
      'myrmSaveTurn': (effect) => {
        this._worker.send({ 'turn': effect.turn, 'type': 'myrm:save-turn' });
      },
      'sendWorker': async (effect) => {
        // Re-send the LLM config before each file upload so the worker always
        // has a fresh backend descriptor (handles key rotation mid-session).
        if (effect.message.type === 'upload') {
          const llmConfig = await LlmProvider.resolveConfig();
          if (llmConfig !== null) {
            this._worker.send({ 'config': llmConfig, 'type': 'set-llm-config' });
          }
        }
        this._worker.send(effect.message);
      },
      'streamDownload': async (effect) => {
        const { Generators } = await import('../../generators/index.js');
        const { StreamDownload } = await import('../io/StreamDownload.js');
        const gc = effect.genConfig;
        const plan = Generators.plan({ 'selections': gc.selections, 'totalCount': gc.count });
        const tasks = plan.map((item) => {
          const stream = Generators.stream({
            'options': {
              'anchorJitterDeg': gc.anchorJitterDeg,
              'approvalRateTierA': gc.approvalRateTierA,
              'approvalRateTierB': gc.approvalRateTierB,
              ...(gc.blankFillRate !== null ? { 'blankFillRate': gc.blankFillRate } : {}),
              'count': item.count,
              'emptyRateMax': gc.emptyRateMax,
              'emptyRateMin': gc.emptyRateMin,
              'format': item.format,
              'geoClusterProb': gc.geoClusterProb,
              'geoTierBias': gc.geoTierBias,
              'gzip': gc.gzip,
              'payoutMax': gc.payoutMax,
              'payoutMin': gc.payoutMin,
              'platform': item.platform,
              'revenueMax': gc.revenueMax,
              'revenueMin': gc.revenueMin,
              'seed': gc.seed,
              ...(gc.targetCountries.length === 1 ? { 'targetCountry': gc.targetCountries[0] } : {})
            }
          });
          const { filename } = Generators.fileInfo({ 'format': item.format, 'gzip': gc.gzip, 'platform': item.platform });
          return StreamDownload.save({ 'filename': filename, 'stream': stream });
        });
        await Promise.all(tasks);
      }
    };
  }

  static #drilldownDataSignature(state: AppStateType): string {
    const result = JSON.stringify({
      'loadedDateWindow': state.loadedDateWindow,
      'pocketBuckets': state.pockets.size,
      'recordCount': state.recordCount
    });
    return result;
  }

  static #timelineSignature(state: AppStateType): string {
    const result = JSON.stringify({
      'dataSignature': AppRuntime.#drilldownDataSignature(state),
      'drilldownConfig': state.drilldownConfig,
      'drilldownScope': state.drilldownScope
    });
    return result;
  }

  static #tripsSignature(state: AppStateType): string {
    const result = JSON.stringify({
      'drilldownConfig': state.drilldownConfig,
      'drilldownScope': state.drilldownScope,
      'recordCount': state.recordCount,
      'tripsVisible': state.tripsVisible
    });
    return result;
  }

}
