/**
 * Cache diagnostic statistics.
 *
 * @module
 */

/**
 * Snapshot of validation-cache performance metrics returned by
 * `SchemaValidator.getCacheStats()`.
 */
export type CacheStatsType = {
  /** Maximum number of entries (`undefined` for unbounded caches). */
  'capacity'?: number
  /** Fraction of requests served from cache (0–1). */
  'hitRate': number
  /** Total cache hits since last `clearCache()`. */
  'hits': number
  /** Total cache misses since last `clearCache()`. */
  'misses': number
  /** Current number of cached entries. */
  'size': number
};
