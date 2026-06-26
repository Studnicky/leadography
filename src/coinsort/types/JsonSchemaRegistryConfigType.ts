/**
 * Configuration options for `JsonSchemaRegistry`.
 *
 * @module
 */

/**
 * Registry construction options.
 *
 * The registry stores all schemas in-memory using nested Maps.
 * `cacheSize` is accepted for forward-compatibility but has no effect
 * in the current in-memory implementation (no LRU eviction).
 */
export type JsonSchemaRegistryConfigType = {
  /**
   * Reserved for future bounded-cache support.
   * Currently unused — the registry keeps all schemas in memory indefinitely.
   */
  'cacheSize'?: number
};
