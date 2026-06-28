/**
 * BusEmbedRunner — bus-driven, off-critical-path embedding for settled entities.
 *
 * Wires a per-upload pipeline `EventBus` so the embed/vector-upsert step is a
 * decoupled `entity:settled` subscriber rather than an inline blocking call:
 *
 *   1. Create a fresh `EventBus<PipelineBusTopicMapType>`.
 *   2. Subscribe a handler that runs `EmbedStage` (batch embed + vecStore upsert)
 *      and resolves a captured completion promise in `finally`.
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

export namespace BusEmbedRunner {

  export type RunInputType = {
    'onProgress'(state: { 'processed': number; 'total': number }): void;
    'batchSize': number;
    'logger'?: Logger;
    'records': Record<string, unknown>[];
    'services': DagServices.Interface;
  };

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
          if (payload.type !== 'batch') {
            return;
          }
          const stageInput: EmbedStage.RunInputType = {
            'batchSize': batchSize,
            'onProgress': onProgress,
            'records': [...payload.records],
            'services': services
          };
          if (logger !== undefined) {
            stageInput.logger = logger;
          }
          result = await EmbedStage.run(stageInput);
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
