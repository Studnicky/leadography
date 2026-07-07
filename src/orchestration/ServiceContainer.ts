/**
 * ServiceContainer — per-phase lifecycle for the ingest pipeline DI bag.
 *
 * Replaces the monolithic `Services.forBrowser()` eager construction with
 * explicit, observable phase preparation:
 *
 *   prepareLoad()  — constructs ONLY load services (geo, time, scoring,
 *                    adapters, coinsort). NO TieredGraphStore, NO Comunica,
 *                    NO embedder. Fast — safe on the hot upload path.
 *   prepareReify() — dynamically imports + constructs TieredGraphStore
 *                    (N3 + Comunica). Called after load completes.
 *   prepareEmbed() — dynamically imports + constructs the configured vector
 *                    store backend ('memory' → InMemoryVecStore, 'sqlite' →
 *                    SqliteVecStore with MemoryVFS fallback) and the embedder
 *                    (TransformersEmbedder in browser, StubEmbedder headless).
 *                    Calls connect() on both. Called after reify.
 *
 * Dispose methods free resources but do not have to be called between
 * reify and embed — the worker keeps graph + vec alive for drilldown/ask
 * and only calls disposeAll() on clear.
 *
 * services() — returns the DagServices.Interface bag populated incrementally
 * as phases prepare. Fields not yet prepared are backed by guard objects that
 * throw a descriptive error on first access (misuse is loud, not a silent hang).
 *
 * @module
 */

import type { EmbedderInterface } from '@studnicky/dagonizer/adapter';
import type { Logger } from '@studnicky/logger';

import type { DagServices } from '../dags/services/DagServices.js';
import type { TieredGraphStore } from '../graph/TieredGraphStore.js';
import type { InMemoryVecStore } from '../semantic/InMemoryVecStore.js';
import type { SqliteVecStore } from '../semantic/SqliteVecStore.js';
import type { VectorStoreInterface } from '../semantic/types/VectorStoreInterface.js';

import { AdapterRegistry } from '../adapters/AdapterRegistry.js';
import { SchemaValidator } from '../coinsort/validators/SchemaValidator.js';
import { CountryCentroid } from '../geo/CountryCentroid.js';
import { GeohashTzMap } from '../geo/GeohashTzMap.js';
import { IriMint } from '../graph/IriMint.js';
import { Decode } from '../llm/Decode.js';
import { Route } from '../llm/Route.js';
import { ConfigEntity } from '../schemas/config/ConfigEntity.js';
import { SourceEvaluator } from '../scoring/SourceEvaluator.js';
import { LocalTime } from '../time/LocalTime.js';
import { NumberLocale } from '../time/NumberLocale.js';
import { Log } from './Log.js';
import { StubEmbedder } from './StubEmbedder.js';

// ── Module-level constants (light — pure JS, no I/O, no heavy construction) ──

const DETECTION_SCHEMAS: Record<string, Record<string, unknown> & { '$id': string }> =
  Object.fromEntries(
    AdapterRegistry.all().map((a) => {
      const schema = { ...a.detectionSchema, '$id': `urn:leadography:detection:${a.id}` };
      return [a.id, schema] as const;
    })
  );

const COINSORT_VALIDATOR = SchemaValidator.create({ 'cacheSize': 512 });

const SERVICE_CONFIG: DagServices.ConfigType = {
  'corefAmbiguousMin': ConfigEntity.CONFIG_DEFAULTS.identity.corefAmbiguousMin,
  'corefAutoThreshold': ConfigEntity.CONFIG_DEFAULTS.identity.corefAutoThreshold,
  'llmConfidenceThreshold': ConfigEntity.CONFIG_DEFAULTS.llm.llmConfidenceThreshold,
  'vectorCollection': ConfigEntity.CONFIG_DEFAULTS.vectorCollection
};

// ── Guard classes — throw on any access when service is not yet prepared ─────

/** Produces an EmbedderInterface guard that rejects on every call. */
class EmbedderGuard {
  static make(): EmbedderInterface {
    const msg = 'embedder not prepared — call prepareEmbed() before the embed stage';
    const guard: EmbedderInterface = {
      'connect': function() { const result = Promise.reject(new Error(msg));
        return result; },
      'dimensions': 0,
      'disconnect': function() { const result = Promise.reject(new Error(msg));
        return result; },
      'displayName': 'not-prepared',
      'embed': function() { const result = Promise.reject(new Error(msg));
        return result; },
      'embedBatch': function() { const result = Promise.reject(new Error(msg));
        return result; },
      'id': 'not-prepared',
      'listModels': function() { const result = Promise.reject(new Error(msg));
        return result; },
      'probe': function() { const result = Promise.resolve(false);
        return result; }
    };
    return guard;
  }
}

/** Produces a TieredGraphStore guard that throws on any property access. */
class GraphStoreGuard {
  static make(): TieredGraphStore {
    const msg = 'graphStore not prepared — call prepareReify() before the reify stage';
    return new Proxy(
      {} as unknown as TieredGraphStore,
      {
        'get': function(_target: TieredGraphStore, prop: string | symbol): unknown {
          if (prop === 'then') {
            return undefined;
          }
          throw new Error(`${msg} (accessed .${String(prop)})`);
        }
      }
    );
  }
}

/** Produces a VectorStoreInterface guard that rejects on every call. */
class VecStoreGuard {
  static make(): VectorStoreInterface {
    const msg = 'vecStore not prepared — call prepareEmbed() before the embed stage';
    const guard: VectorStoreInterface = {
      'collections': function() { const result = Promise.reject(new Error(msg));
        return result; },
      'connect': function() { const result = Promise.reject(new Error(msg));
        return result; },
      'count': function() { const result = Promise.reject(new Error(msg));
        return result; },
      'createCollection': function() { const result = Promise.reject(new Error(msg));
        return result; },
      'delete': function() { const result = Promise.reject(new Error(msg));
        return result; },
      'disconnect': function() { const result = Promise.reject(new Error(msg));
        return result; },
      'existingIds': function() { const result = Promise.reject(new Error(msg));
        return result; },
      'query': function() { const result = Promise.reject(new Error(msg));
        return result; },
      'queryById': function() { const result = Promise.reject(new Error(msg));
        return result; },
      'queryByIds': function() { const result = Promise.reject(new Error(msg));
        return result; },
      'upsert': function() { const result = Promise.reject(new Error(msg));
        return result; }
    };
    return guard;
  }
}

// ── ServiceContainer ─────────────────────────────────────────────────────────

export class ServiceContainer {

  readonly #config: ConfigEntity.Type;
  readonly #forBrowser: boolean;
  readonly #logger: Logger | null;

  // ── Phase flags ──────────────────────────────────────────────────────────

  #embedPrepared = false;
  #loadPrepared = false;
  #reifyPrepared = false;

  // ── Load-phase services (set by prepareLoad) ─────────────────────────────

  #adapters: DagServices.AdaptersInterface | null = null;
  #coinsort: DagServices.CoinsortInterface | null = null;
  #geo: DagServices.GeoServiceInterface | null = null;
  #llm: DagServices.LlmServiceInterface | null = null;
  #scoring: DagServices.ScoringServiceInterface | null = null;
  #time: DagServices.TimeServiceInterface | null = null;

  // ── Reify-phase services (set by prepareReify) ───────────────────────────

  #graphStore: TieredGraphStore | null = null;

  // ── Embed-phase services (set by prepareEmbed) ───────────────────────────

  #embedder: EmbedderInterface | null = null;
  #vecStore: VectorStoreInterface | null = null;
  #vecStoreImpl: InMemoryVecStore | null = null;

  constructor(options?: { 'config'?: ConfigEntity.Type; 'forBrowser'?: boolean; 'logger'?: Logger; }) {
    this.#config = options?.config ?? ConfigEntity.CONFIG_DEFAULTS;
    this.#forBrowser = options?.forBrowser === true;
    this.#logger = options?.logger ?? null;
  }

  // ── Phase-readiness accessors ─────────────────────────────────────────────

  get embedPrepared(): boolean {
    return this.#embedPrepared;
  }

  get loadPrepared(): boolean {
    return this.#loadPrepared;
  }

  get reifyPrepared(): boolean {
    return this.#reifyPrepared;
  }

  // ── Lifecycle — prepare ──────────────────────────────────────────────────

  /**
   * Construct ONLY the load-phase services (geo, time, scoring, adapters,
   * coinsort/SchemaValidator). No TieredGraphStore, no Comunica engine, no
   * embedder. Idempotent — subsequent calls are no-ops.
   */
  prepareLoad(): Promise<void> {
    if (this.#loadPrepared) {
      return Promise.resolve();
    }

    this.#logger?.info(Log.entry({
      'component': 'service-container',
      'message': 'prepare-load start',
      'operation': 'prepare-load',
      'status': 'in_progress'
    }));

    const geoMap = new GeohashTzMap();

    this.#geo = {
      'centroid': function(countryCode: string) {
        const result = CountryCentroid.lookup({ 'country': countryCode });
        return result;
      },
      'countryFromLocale': function(locale: string): string | null {
        try {
          const parsed = new Intl.Locale(locale);
          return parsed.region ?? null;
        } catch {
          return null;
        }
      },
      'timezoneFromCoords': function(lat: number, lng: number): string | null {
        try {
          const result = geoMap.lookup(lat, lng);
          return result.timezone;
        } catch {
          return null;
        }
      }
    };

    this.#time = {
      'deriveLocal': LocalTime.derive,
      'parseNumber': NumberLocale.parse
    };

    this.#llm = {
      'decodeNumbered': Decode.fromNumbered,
      'decodeToolCall': Decode.fromToolCall,
      'routeDeterministic': Route.deterministic
    };

    this.#scoring = { 'evaluate': SourceEvaluator.evaluate };
    this.#adapters = AdapterRegistry.createClassifier();

    this.#coinsort = {
      'classify': function(row: Record<string, unknown>) {
        const result = COINSORT_VALIDATOR.classify(row, DETECTION_SCHEMAS);
        return result;
      }
    };

    this.#loadPrepared = true;
    this.#logger?.info(Log.entry({
      'component': 'service-container',
      'message': 'prepare-load done',
      'operation': 'prepare-load'
    }));
    return Promise.resolve();
  }

  /**
   * Dynamically import and construct the TieredGraphStore (N3 + Comunica).
   * This is the first phase that touches Comunica — isolated from the load path.
   * Requires prepareLoad() to have run first. Idempotent.
   */
  async prepareReify(): Promise<void> {
    if (this.#reifyPrepared) {
      return;
    }
    if (!this.#loadPrepared) {
      throw new Error('ServiceContainer: call prepareLoad() before prepareReify()');
    }
    this.#logger?.info(Log.entry({
      'component': 'service-container',
      'message': 'prepare-reify start',
      'operation': 'prepare-reify',
      'status': 'in_progress'
    }));
    const { 'TieredGraphStore': TGS } = await import('../graph/TieredGraphStore.js');
    this.#graphStore = this.#logger !== null ? TGS.oneTier(this.#logger) : TGS.oneTier();
    this.#reifyPrepared = true;
    this.#logger?.info(Log.entry({
      'component': 'service-container',
      'message': 'prepare-reify done',
      'operation': 'prepare-reify'
    }));
  }

  /**
   * Dynamically import, construct, and connect the embedder and vector store.
   * The vector store backend is selected from `config.performance.vectorStore`:
   *   - 'memory' (default): InMemoryVecStore — embeddings in RAM.
   *   - 'sqlite': SqliteVecStore — wa-sqlite with session-scoped MemoryVFS.
   *     Falls back to InMemoryVecStore on connect failure.
   * In browser mode (`forBrowser: true`), loads TransformersEmbedder (ONNX WASM).
   * In headless mode, uses StubEmbedder (zero vectors, no I/O).
   * Calls connect() on both services before returning. Idempotent.
   */
  async prepareEmbed(): Promise<void> {
    if (this.#embedPrepared) {
      return;
    }
    if (!this.#loadPrepared) {
      throw new Error('ServiceContainer: call prepareLoad() before prepareEmbed()');
    }

    this.#logger?.info(Log.entry({
      'component': 'service-container',
      'message': 'prepare-embed start',
      'operation': 'prepare-embed',
      'status': 'in_progress'
    }));

    const vectorStoreBackend = this.#config.performance.vectorStore;
    let vecStore: VectorStoreInterface;

    if (vectorStoreBackend === 'sqlite') {
      try {
        const { SqliteVecStore } = await import('../semantic/SqliteVecStore.js');
        const sqliteStore: SqliteVecStore = new SqliteVecStore('leadography-vec');
        await sqliteStore.connect();
        vecStore = sqliteStore;
        // #vecStoreImpl stays null — vecStoreInstance() returns null for sqlite backend
      } catch (err) {
        this.#logger?.warn(Log.entry({
          'component': 'service-container',
          'message': `SqliteVecStore failed to connect — falling back to InMemoryVecStore: ${String(err)}`,
          'operation': 'prepare-embed'
        }));
        const { InMemoryVecStore } = await import('../semantic/InMemoryVecStore.js');
        const memStore = new InMemoryVecStore();
        await memStore.connect();
        vecStore = memStore;
        this.#vecStoreImpl = memStore;
      }
    } else {
      const { InMemoryVecStore } = await import('../semantic/InMemoryVecStore.js');
      const memStore = new InMemoryVecStore();
      await memStore.connect();
      vecStore = memStore;
      this.#vecStoreImpl = memStore;
    }
    this.#vecStore = vecStore;

    this.#logger?.debug(Log.entry({
      'component': 'service-container',
      'message': 'prepare-embed vec-store connected',
      'operation': 'prepare-embed'
    }));

    if (this.#forBrowser) {
      const { TransformersEmbedder } = await import('../semantic/TransformersEmbedder.js');
      const embedder = TransformersEmbedder.create();
      await embedder.connect();
      this.#embedder = embedder;
    } else {
      const embedder = new StubEmbedder();
      await embedder.connect();
      this.#embedder = embedder;
    }

    this.#embedPrepared = true;
    this.#logger?.info(Log.entry({
      'component': 'service-container',
      'message': 'prepare-embed done',
      'operation': 'prepare-embed'
    }));
  }

  // ── Lifecycle — dispose ──────────────────────────────────────────────────

  /**
   * Disconnect the graph store and release its reference. Idempotent.
   * The worker does NOT call this between reify and embed — it is available
   * for explicit teardown when the graph is no longer needed.
   */
  async disposeReify(): Promise<void> {
    this.#logger?.debug(Log.entry({
      'component': 'service-container',
      'message': 'dispose-reify start',
      'operation': 'dispose-reify'
    }));
    if (this.#graphStore !== null) {
      await this.#graphStore.disconnect();
      this.#graphStore = null;
    }
    this.#reifyPrepared = false;
    this.#logger?.debug(Log.entry({
      'component': 'service-container',
      'message': 'dispose-reify done',
      'operation': 'dispose-reify'
    }));
  }

  /**
   * Disconnect the embedder and vector store and release their references.
   * Idempotent. The worker does NOT call this between embed and ask queries —
   * it is available for explicit teardown when vectors are no longer needed.
   */
  async disposeEmbed(): Promise<void> {
    this.#logger?.debug(Log.entry({
      'component': 'service-container',
      'message': 'dispose-embed start',
      'operation': 'dispose-embed'
    }));
    if (this.#embedder !== null) {
      await this.#embedder.disconnect();
      this.#embedder = null;
    }
    if (this.#vecStore !== null) {
      await this.#vecStore.disconnect();
      this.#vecStore = null;
    }
    this.#vecStoreImpl = null;
    this.#embedPrepared = false;
    this.#logger?.debug(Log.entry({
      'component': 'service-container',
      'message': 'dispose-embed done',
      'operation': 'dispose-embed'
    }));
  }

  /**
   * Dispose all phases and reset all state. Idempotent.
   * The worker calls this on `clear` to free graph + vector memory.
   */
  async disposeAll(): Promise<void> {
    this.#logger?.debug(Log.entry({
      'component': 'service-container',
      'message': 'dispose-all start',
      'operation': 'dispose-all'
    }));
    await this.disposeEmbed();
    await this.disposeReify();
    this.#adapters = null;
    this.#coinsort = null;
    this.#geo = null;
    this.#llm = null;
    this.#scoring = null;
    this.#time = null;
    this.#loadPrepared = false;
    this.#logger?.debug(Log.entry({
      'component': 'service-container',
      'message': 'dispose-all done',
      'operation': 'dispose-all'
    }));
  }

  // ── Concrete-type accessors (for serialization) ───────────────────────────

  /**
   * Returns the underlying `TieredGraphStore` instance when the reify phase
   * has been prepared, or `null` before `prepareReify()` completes.
   */
  graphStoreInstance(): TieredGraphStore | null {
    return this.#graphStore;
  }

  /**
   * Returns the underlying `InMemoryVecStore` instance when the embed phase
   * has been prepared, or `null` before `prepareEmbed()` completes.
   */
  vecStoreInstance(): InMemoryVecStore | null {
    return this.#vecStoreImpl;
  }

  /**
   * Returns the underlying vector store runtime when the embed phase has been
   * prepared, or `null` before `prepareEmbed()` completes.
   */
  vecStoreRuntimeInstance(): VectorStoreInterface | null {
    return this.#vecStore;
  }

  // ── Services accessor ─────────────────────────────────────────────────────

  /**
   * Return the current DagServices.Interface bag.
   *
   * Services are populated incrementally as prepare phases run:
   *   - After prepareLoad:  geo, time, scoring, coinsort, adapters, llm, config, iriMint
   *   - After prepareReify: + graphStore (real N3 store)
   *   - After prepareEmbed: + embedder (real or stub) + vecStore
   *
   * Fields not yet prepared are backed by guard objects that throw a descriptive
   * error on first access — misuse is loud, not a silent hang.
   *
   * Throws when called before prepareLoad().
   */
  services(): DagServices.Interface {
    if (!this.#loadPrepared) {
      throw new Error('ServiceContainer: call prepareLoad() before services()');
    }

    const graphStore = this.#graphStore !== null ? this.#graphStore : GraphStoreGuard.make();
    const embedder = this.#embedder !== null ? this.#embedder : EmbedderGuard.make();
    const vecStore = this.#vecStore !== null ? this.#vecStore : VecStoreGuard.make();

    return {
      'adapters': this.#adapters!,
      'coinsort': this.#coinsort!,
      'config': SERVICE_CONFIG,
      'embedder': embedder,
      'geo': this.#geo!,
      'graphStore': graphStore,
      'iriMint': IriMint,
      'llm': this.#llm!,
      'scoring': this.#scoring!,
      'time': this.#time!,
      'vecStore': vecStore
    };
  }

}
