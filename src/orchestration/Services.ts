/**
 * Services — composition root for the W4-A orchestration layer.
 *
 * Assembles the concrete `DagServices.Interface` from all infrastructure
 * implementations (graph store, IRI minter, vector store, embedder, adapters,
 * scoring, geo, time, LLM utilities). Headless-safe: no browser-only APIs in
 * `build()`. The browser worker entry must call `forBrowser()` so the real
 * `TransformersEmbedder` is wired for vector indexing and semantic search.
 *
 * @module
 */

import type { EmbedderInterface } from '@studnicky/dagonizer/adapter';
import type { Logger } from '@studnicky/logger';

import type { DagServices } from '../dags/services/DagServices.js';

import { AdapterRegistry } from '../adapters/AdapterRegistry.js';
import { SchemaValidator } from '../coinsort/validators/SchemaValidator.js';
import { CountryCentroid } from '../geo/CountryCentroid.js';
import { GeohashTzMap } from '../geo/GeohashTzMap.js';
import { IriMint } from '../graph/IriMint.js';
import { TieredGraphStore } from '../graph/TieredGraphStore.js';
import { Decode } from '../llm/Decode.js';
import { Route } from '../llm/Route.js';
import { ConfigEntity } from '../schemas/config/ConfigEntity.js';
import { SourceEvaluator } from '../scoring/SourceEvaluator.js';
import { InMemoryVecStore } from '../semantic/InMemoryVecStore.js';
import { TransformersEmbedder } from '../semantic/TransformersEmbedder.js';
import { LocalTime } from '../time/LocalTime.js';
import { NumberLocale } from '../time/NumberLocale.js';
import { StubEmbedder } from './StubEmbedder.js';

// ── Module-private validator instance (shared across build calls) ────────────

/** Detection schemas with injected $id for unambiguous SchemaValidator LRU keys. */
const DETECTION_SCHEMAS = Object.fromEntries(
  AdapterRegistry.all().map((a) => {
    const schema = { ...a.detectionSchema, '$id': `urn:leadography:detection:${a.id}` };
    return [a.id, schema] as const;
  })
);

/** Shared SchemaValidator instance for `coinsort.classify`. */
const COINSORT_VALIDATOR = SchemaValidator.create({ 'cacheSize': 512 });

export class Services {

  /**
   * Build a complete `DagServices.Interface`.
   *
   * Headless-safe: no browser-only APIs. Use `forBrowser()` from the Web
   * Worker entry point to wire `TransformersEmbedder` for real embedding.
   */
  /**
   * Optional embedder override for `build()`. Defaults to `StubEmbedder`
   * (zero-vectors, headless-safe) when omitted. Pass `TransformersEmbedder.create()`
   * or call `forBrowser()` for real in-browser embedding.
   */
  static build(opts?: { 'embedder'?: EmbedderInterface; 'logger'?: Logger }): DagServices.Interface {
    const geoMap = new GeohashTzMap();
    const embedder: EmbedderInterface = opts?.embedder ?? new StubEmbedder();
    const adapters = AdapterRegistry.createClassifier();

    const geo: DagServices.GeoServiceInterface = {
      'centroid': function(countryCode: string) {
        const args = { 'country': countryCode };
        return CountryCentroid.lookup(args);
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

    const time: DagServices.TimeServiceInterface = {
      'deriveLocal': LocalTime.derive,
      'parseNumber': NumberLocale.parse
    };

    const llm: DagServices.LlmServiceInterface = {
      'decodeNumbered': Decode.fromNumbered,
      'decodeToolCall': Decode.fromToolCall,
      'routeDeterministic': Route.deterministic
    };

    return {
      'adapters': adapters,
      'coinsort': {
        'classify': function(row: Record<string, unknown>) {
          const result = COINSORT_VALIDATOR.classify(row, DETECTION_SCHEMAS);
          return result;
        }
      },
      'config': {
        'corefAmbiguousMin': ConfigEntity.CONFIG_DEFAULTS.identity.corefAmbiguousMin,
        'corefAutoThreshold': ConfigEntity.CONFIG_DEFAULTS.identity.corefAutoThreshold,
        'llmConfidenceThreshold': ConfigEntity.CONFIG_DEFAULTS.llm.llmConfidenceThreshold,
        'vectorCollection': ConfigEntity.CONFIG_DEFAULTS.vectorCollection
      },
      'embedder': embedder,
      'geo': geo,
      'graphStore': opts?.logger !== undefined ? TieredGraphStore.oneTier(opts.logger) : TieredGraphStore.oneTier(),
      'iriMint': IriMint,
      'llm': llm,
      'scoring': { 'evaluate': SourceEvaluator.evaluate },
      'time': time,
      'vecStore': new InMemoryVecStore()
    };
  }

  /**
   * Build a `DagServices.Interface` for the browser Web Worker.
   *
   * Identical to `build()` but wires `TransformersEmbedder` (transformers.js /
   * ONNX WASM, ~384-dim, no SharedArrayBuffer) so `VectorSinkNode` and
   * reification produce real semantic vectors and `HybridSearch` can answer
   * queries over the populated index.
   */
  static forBrowser(): DagServices.Interface {
    const result = Services.build({ 'embedder': TransformersEmbedder.create() });
    return result;
  }
}
