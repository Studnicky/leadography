/**
 * PersistenceMetricsJsonCacheType — worker.ts's memoized serialized metrics
 * JSON for durable snapshot writes, keyed by state version.
 *
 * @module
 */

export type PersistenceMetricsJsonCacheType = {
  'metricsJson': string;
  'stateVersion': number;
};
