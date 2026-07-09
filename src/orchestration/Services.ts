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

import { IriMint } from '../graph/IriMint.js';
import { TieredGraphStore } from '../graph/TieredGraphStore.js';
import { ConfigEntity } from '../schemas/config/ConfigEntity.js';
import { InMemoryVecStore } from '../semantic/InMemoryVecStore.js';
import { TransformersEmbedder } from '../semantic/TransformersEmbedder.js';
import { LoadServices } from './LoadServices.js';
import { StubEmbedder } from './StubEmbedder.js';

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
    const embedder: EmbedderInterface = opts?.embedder ?? new StubEmbedder();
    const load = LoadServices.build();

    return {
      'adapters': load.adapters,
      'coinsort': load.coinsort,
      'config': {
        'corefAmbiguousMin': ConfigEntity.CONFIG_DEFAULTS.identity.corefAmbiguousMin,
        'corefAutoThreshold': ConfigEntity.CONFIG_DEFAULTS.identity.corefAutoThreshold,
        'llmConfidenceThreshold': ConfigEntity.CONFIG_DEFAULTS.llm.llmConfidenceThreshold,
        'vectorCollection': ConfigEntity.CONFIG_DEFAULTS.vectorCollection
      },
      'embedder': embedder,
      'geo': load.geo,
      'graphStore': opts?.logger !== undefined ? TieredGraphStore.oneTier(opts.logger) : TieredGraphStore.oneTier(),
      'iriMint': IriMint,
      'llm': load.llm,
      'scoring': load.scoring,
      'time': load.time,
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
