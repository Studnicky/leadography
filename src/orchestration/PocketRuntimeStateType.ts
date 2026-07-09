/**
 * PocketRuntimeStateType — worker.ts's fold accumulator: pocket metrics,
 * their per-pocket UI projections, and per-pocket version counters.
 * Persists across uploads (accumulates); reset wholesale on `clear`.
 *
 * @module
 */

import type { Protocol } from '../app/worker/protocol.js';
import type { GeoSegmentMetrics } from '../dags/state/GeoSegmentMetrics.js';

export type PocketRuntimeStateType = {
  'metrics': GeoSegmentMetrics.FoldAccumulatorType;
  'metricsVersion': number;
  'projections': Map<string, Protocol.GeoSegmentMetricsType>;
  'versions': Map<string, number>;
};
