/**
 * TransformersEmbedder — in-browser embedder adapter backed by
 * @studnicky/dagonizer-embedder-transformers (REQ-EMBED-3).
 *
 * Wraps the package's TransformersEmbedder class (transformers.js / ONNX Runtime
 * WASM, no SharedArrayBuffer requirement, ~384-dim default model
 * Xenova/all-MiniLM-L6-v2) and exposes it through the EmbedderInterface
 * contract via a `create()` factory.
 *
 * The underlying pipeline is lazy-loaded on the first `connect()` / `embed()`
 * call and memoised for the adapter's lifetime — no module-load side effects.
 *
 * API assumption: @studnicky/dagonizer-embedder-transformers exports a class
 * TransformersEmbedder that extends BaseEmbedder (which implements
 * EmbedderInterface) and accepts an optional { model?, dimensions? } options
 * object. Verified from the published .d.ts.
 *
 * @module
 */

import type { EmbedderInterface } from '@studnicky/dagonizer/adapter';

import * as TransformersEmbedderPkg from '@studnicky/dagonizer-embedder-transformers';

export namespace TransformersEmbedder {

  // =========================================================================
  // Constants
  // =========================================================================

  /**
   * Default output dimensionality for Xenova/all-MiniLM-L6-v2,
   * the default model loaded when `create()` is called without a model override.
   */
  export const DEFAULT_DIMENSIONS = 384 as const;

  // =========================================================================
  // Types
  // =========================================================================

  export type CreateOptionsType = {
    /** Override the output dimensionality. */
    'dimensions'?: number;
    /** Override the embedding model. Defaults to Xenova/all-MiniLM-L6-v2. */
    'model'?: string;
  };

  // =========================================================================
  // create — public API
  // =========================================================================

  /**
   * Create an EmbedderInterface-compatible adapter backed by transformers.js.
   *
   * Call `connect()` on the returned adapter before the first `embed()` to
   * lazy-load the ONNX pipeline. `connect()` is idempotent.
   *
   * @example
   *   const embedder = TransformersEmbedder.create();
   *   await embedder.connect();
   *   const vector = await embedder.embed('Meta lead Phoenix approved');
   */
  export function create(options?: CreateOptionsType): EmbedderInterface {
    return new TransformersEmbedderPkg.TransformersEmbedder(options);
  }
}
