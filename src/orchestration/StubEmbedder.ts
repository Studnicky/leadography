/**
 * StubEmbedder — headless EmbedderInterface stub for Node.js test and CI.
 *
 * WebGPU and Gemini embedders cannot run in Node.js; this stub satisfies the
 * `EmbedderInterface` contract by returning zero-vectors without making any
 * network or GPU calls. The 384-dimension shape is consistent with common
 * sentence-transformer models so downstream cosine-similarity code sees a
 * valid (though degenerate) shape.
 *
 * @module
 */

import type { EmbedderInterface } from '@studnicky/dagonizer/adapter';

/** Zero-vector length matching common sentence-transformer embedding models. */
const DIMENSIONS = 384;

export class StubEmbedder implements EmbedderInterface {
  readonly id = 'stub';
  readonly displayName = 'Stub Embedder (headless)';
  readonly dimensions = DIMENSIONS;

  #connected = false;

  listModels(_options?: { 'signal'?: AbortSignal }): Promise<readonly never[]> {
    const models: readonly never[] = [];
    return Promise.resolve(models);
  }

  embed(_text: string, _options?: { 'signal'?: AbortSignal }): Promise<readonly number[]> {
    const zeros = new Array<number>(DIMENSIONS).fill(0);
    return Promise.resolve(zeros);
  }

  embedBatch(texts: readonly string[], options?: { 'signal'?: AbortSignal }): Promise<readonly (readonly number[])[]> {
    const promises = texts.map((t) => {
      const embedding = this.embed(t, options);
      return embedding;
    });
    return Promise.all(promises);
  }

  probe(_options?: { 'signal'?: AbortSignal }): Promise<boolean> {
    const connected = this.#connected;
    return Promise.resolve(connected);
  }

  connect(_options?: { 'signal'?: AbortSignal }): Promise<void> {
    this.#connected = true;
    return Promise.resolve();
  }

  disconnect(_options?: { 'signal'?: AbortSignal }): Promise<void> {
    this.#connected = false;
    return Promise.resolve();
  }
}
