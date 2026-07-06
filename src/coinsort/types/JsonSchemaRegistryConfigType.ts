/**
 * Configuration options for `JsonSchemaRegistry`.
 *
 * @module
 */

/**
 * Registry construction options.
 *
 * The registry stores all schemas in-memory using nested Maps.
 */
export type JsonSchemaRegistryConfigType = {
  'cacheSize'?: number
};
