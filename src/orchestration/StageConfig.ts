/**
 * StageConfig — adaptive load-stage knob resolver for the ingest pipeline.
 *
 * Derives `concurrency`, `batchSize` (reservoir capacity), and `recordClamp`
 * from `@studnicky/system` `System` at runtime. All values are clamped to
 * safe ranges and may be overridden per-call.
 *
 * Browser-safe: `System` works in-browser (no `node:os` dependency).
 *
 * @module
 */

import { System } from '@studnicky/system';

import { ConfigEntity } from '../schemas/config/ConfigEntity.js';

export namespace StageConfig {

  export type ResolvedType = {
    /** Reservoir capacity for the scatter-rows scatter (rows per batch). */
    'batchSize': number;
    /** Scatter concurrency (number of parallel scatter workers). */
    'concurrency': number;
    /** Cap for the capped FIFO sample ring in SegmentFoldGather. */
    'recordClamp': number;
  };

  export type OverridesType = Partial<ResolvedType>;

  /**
   * Resolve adaptive load-stage parameters from live system metrics.
   *
   * - `concurrency` = `System.optimalWorkerCount`
   * - `batchSize`   = clamp(logicalCpuCount × 250, 250, 2000)
   *   Roughly one batch per logical core at 250 rows each; capped at 2000 to
   *   avoid large reservation latency on high-core-count machines.
   * - `recordClamp` = clamp(round(totalMb × 4), 10_000, 200_000)
   *   K=4 → ~32k on 8 GB, ~64k on 16 GB machines; always ≥ 10k, ≤ 200k.
   *
   * Overrides win over all computed values. Supply `performance` to use live
   * config bounds instead of the module defaults.
   */
  export function resolve(input?: { 'overrides'?: OverridesType; 'performance'?: ConfigEntity.Type['performance'] }): ResolvedType {
    const overrides = input?.overrides;

    const concurrency = overrides?.concurrency ?? System.optimalWorkerCount;

    const { 'batchSizeMax': batchMax, 'batchSizeMin': batchMin, 'recordClampMax': clampMax, 'recordClampMin': clampMin } = input?.performance ?? ConfigEntity.CONFIG_DEFAULTS.performance;

    const rawBatch = System.logicalCpuCount * batchMin;
    const batchSize = overrides?.batchSize
      ?? Math.min(batchMax, Math.max(batchMin, rawBatch));

    const rawClamp = Math.round(System.memory.totalMb * 4);
    const recordClamp = overrides?.recordClamp
      ?? Math.min(clampMax, Math.max(clampMin, rawClamp));

    return { 'batchSize': batchSize, 'concurrency': concurrency, 'recordClamp': recordClamp };
  }

}
