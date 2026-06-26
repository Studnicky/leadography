/**
 * Contract for the in-memory JSON Schema registry.
 *
 * All operations are purely in-memory; there is no filesystem or network
 * access. Schemas are registered programmatically via `addSchema()`.
 *
 * @module
 */

import type { JsonSchemaType } from '../types/JsonSchemaInterface.js';
import type { SchemaCategoryType } from '../types/SchemaCategoryType.js';

/**
 * Programmatic JSON Schema registry — register, retrieve, and enumerate schemas.
 */
export interface JsonSchemaRegistryInterface {
  /**
   * Registers a schema under the given `name`, `version`, and `category` key.
   *
   * If the schema has a `$id`, it is also indexed for fast `getSchemaById()` lookup.
   */
  addSchema(
    name: string,
    version: string,
    category: string,
    schema: JsonSchemaType
  ): void

  /** Removes all registered schemas from both indexes. */
  clearCache(): void

  /**
   * Retrieves a schema by name, version, and optional category.
   *
   * Returns `undefined` when no matching schema is registered.
   * When `category` is omitted, all three categories are searched in order.
   *
   * Returns a `Promise` to allow subclasses to add async lazy-loading.
   */
  getSchema(
    name: string,
    version: string,
    category?: string
  ): Promise<JsonSchemaType | undefined>

  /**
   * Retrieves a schema by its `$id` URI.
   *
   * Returns `undefined` when no schema with that `$id` is registered.
   */
  getSchemaById(id: string): JsonSchemaType | undefined

  /**
   * Returns all registered schemas that satisfy `predicate`.
   *
   * Searches the `$id` index, which contains every schema added via `addSchema()`.
   */
  getSchemasWhere(predicate: (schema: JsonSchemaType) => boolean): JsonSchemaType[]

  /**
   * Lists names of all registered schemas.
   *
   * When `opts.version` is omitted, returns names across all versions.
   * When `opts.category` is supplied, restricts results to that category.
   */
  listCachedSchemas(opts?: ListCachedSchemasOptsType): string[]

  /** Returns all `$id` values currently in the `$id` index. */
  listSchemaIds(): string[]

  /**
   * Lists names of schemas registered under `version` (and optionally `category`).
   */
  listSchemas(version: string, category?: SchemaCategoryType): string[]
}

/** Options accepted by `listCachedSchemas`. */
export type ListCachedSchemasOptsType = {
  'category'?: SchemaCategoryType
  'version'?: string
};
