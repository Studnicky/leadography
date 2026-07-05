/**
 * BusEmbedRunner — bus-driven, off-critical-path embedding for settled entities.
 *
 * Wires a per-upload pipeline `EventBus` so the embed/vector-upsert step is a
 * decoupled `entity:settled` subscriber rather than an inline blocking call:
 *
 *   1. Create a fresh `EventBus<PipelineBusTopicMapType>`.
 *   2. Subscribe a handler that handles EITHER `entity:settled` payload variant:
 *      `'batch'` (raw records — this runner's own `run()` publishes this
 *      shape) runs `EmbedStage` (batch embed + vecStore upsert); `'item'`
 *      (a single pre-computed iri+text pair — `VectorSinkNode`'s per-entity
 *      publish shape) embeds and upserts that one item directly. Reconciles
 *      the item/batch payload split documented on `PipelineBusTopicMapType`
 *      so this subscriber is a correct handler for either producer, not just
 *      its own `run()` call.
 *   3. `void publish('entity:settled', { type: 'batch', records })` — the publish
 *      is intentionally not awaited; the runner instead awaits the captured
 *      completion promise the handler resolves.
 *   4. `await` the completion promise → guarantees the async subscriber has FULLY
 *      run (not merely been dequeued) before the runner returns.
 *   5. `close()` the bus to release the per-upload subscriber.
 *
 * Correctness does NOT depend on `EventBus.drain()` microtask ordering: the
 * runner awaits the handler's own completion promise directly, so the timing is
 * deterministic regardless of the bus's internal scheduling. `drain()`/`close()`
 * are used only for teardown after the handler has already settled.
 *
 * @module
 */

import type { Logger } from '@studnicky/logger';

import { EventBus } from '@studnicky/event-bus';

import type { DagServices } from '../dags/services/DagServices.js';
import type { PipelineBusTopicMapType } from '../dags/services/PipelineBusTopicMap.js';

import { EmbedStage } from './EmbedStage.js';

type VectorStoreInitCacheType = WeakMap<DagServices.Interface, Promise<void>>;

const vectorStoreInitCache: VectorStoreInitCacheType = new WeakMap();

async function ensureVectorStoreReady(services: DagServices.Interface): Promise<void> {
  const cached = vectorStoreInitCache.get(services);
  if (cached !== undefined) {
    await cached;
    return;
  }
  const initPromise = (async () => {
    const collection = services.config.vectorCollection;
    await services.vecStore.connect();
    await services.vecStore.createCollection(collection, services.embedder.dimensions);
  })();
  vectorStoreInitCache.set(services, initPromise);
  await initPromise;
}

export namespace BusEmbedRunner {

  export type RunInputType = {
    'onProgress'(state: { 'processed': number; 'total': number }): void;
    'batchSize': number;
    'logger'?: Logger;
    'records': Record<string, unknown>[];
    'services': DagServices.Interface;
  };

  export type SettleOptsType = {
    'onProgress'(state: { 'processed': number; 'total': number }): void;
    'batchSize': number;
    'logger'?: Logger;
  };

  async function embedItem(
    services: DagServices.Interface,
    iri: string,
    text: string
  ): Promise<EmbedStage.RunResultType> {
    const collection = services.config.vectorCollection;
    await ensureVectorStoreReady(services);
    const numbers = await services.embedder.embed(text);
    await services.vecStore.upsert(collection, [{
      'id': iri,
      'metadata': { 'recordIri': iri },
      'text': text,
      'vector': new Float32Array(numbers)
    }]);
    return { 'keywordDocs': [{ 'id': iri, 'text': text }], 'vectorCount': 1 };
  }

  /**
   * Dispatches on the `entity:settled` payload shape — `'batch'` (raw records,
   * `run()`'s own publish shape) runs `EmbedStage`; `'item'` (a single
   * pre-computed iri+text pair, `VectorSinkNode`'s per-entity publish shape)
   * embeds and upserts that one item directly. The single reconciliation
   * point for both documented `PipelineBusTopicMapType` producer shapes.
   */
  export async function settle(
    services: DagServices.Interface,
    payload: PipelineBusTopicMapType['entity:settled'],
    opts: SettleOptsType
  ): Promise<EmbedStage.RunResultType> {
    if (payload.type === 'item') {
      return await embedItem(services, payload.iri, payload.text);
    }
    const stageInput: EmbedStage.RunInputType = {
      'batchSize': opts.batchSize,
      'onProgress': opts.onProgress,
      'records': [...payload.records],
      'services': services
    };
    if (opts.logger !== undefined) {
      stageInput.logger = opts.logger;
    }
    return await EmbedStage.run(stageInput);
  }

  /**
   * Publish `entity:settled` (batch) and resolve once the embedding subscriber
   * has fully completed. Returns the `EmbedStage` result (vector count + keyword
   * docs). Embedding failures are caught — the runner resolves with an empty
   * result rather than rejecting, preserving the headless/no-graph degradation.
   */
  export async function run(input: RunInputType): Promise<EmbedStage.RunResultType> {
    const { batchSize, logger, onProgress, records, services } = input;
    const bus = EventBus.create<PipelineBusTopicMapType>();

    let result: EmbedStage.RunResultType = { 'keywordDocs': [], 'vectorCount': 0 };

    // The handler resolves this promise in `finally`, so awaiting `completed`
    // proves the async subscriber ran to completion — independent of drain().
    const completed = new Promise<void>((resolve) => {
      bus.subscribe('entity:settled', async (payload) => {
        try {
          const opts: SettleOptsType = logger !== undefined
            ? { 'batchSize': batchSize, 'logger': logger, 'onProgress': onProgress }
            : { 'batchSize': batchSize, 'onProgress': onProgress };
          result = await settle(services, payload, opts);
        } catch {
          // Embed failed; leave `result` as the empty default.
        } finally {
          resolve();
        }
      });
    });

    // Publish without awaiting (the handler's completion promise is the barrier).
    void bus.publish('entity:settled', { 'records': records, 'type': 'batch' });

    await completed;
    await bus.close();

    return result;
  }

}
