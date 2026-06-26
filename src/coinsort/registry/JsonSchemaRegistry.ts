/**
 * Programmatic, in-memory JSON Schema registry.
 *
 * Schemas are stored in two parallel indexes:
 * 1. A nested `Map<version, Map<category, Map<name, schema>>>` for
 *    name/version/category lookups.
 * 2. A flat `Map<$id, schema>` for fast `$id`-based retrieval.
 *
 * There is no filesystem or network access — all schemas are registered
 * via `addSchema()` at runtime.
 *
 * @module
 */

import type { JsonSchemaRegistryInterface, ListCachedSchemasOptsType } from '../interfaces/JsonSchemaRegistryInterface.js';
import type { JsonSchemaType } from '../types/JsonSchemaInterface.js';
import type { JsonSchemaRegistryConfigType } from '../types/JsonSchemaRegistryConfigType.js';
import type { SchemaCategoryType } from '../types/SchemaCategoryType.js';

import { schemaCategories } from '../constants/schemaCategories.js';

/**
 * In-memory JSON Schema registry with programmatic registration.
 *
 * @example
 * ```typescript
 * const registry = JsonSchemaRegistry.create();
 * registry.addSchema('lead', 'v1', 'objects', leadSchema);
 *
 * const schema = await registry.getSchema('lead', 'v1', 'objects');
 * ```
 */
export class JsonSchemaRegistry implements JsonSchemaRegistryInterface {
  /** Primary index: version → category → name → schema. */
  private readonly schemas: Map<string, Map<string, Map<string, JsonSchemaType>>>;

  /** Secondary index: `$id` → schema (populated for schemas that have a `$id`). */
  private readonly schemasById: Map<string, JsonSchemaType>;

  private constructor() {
    this.schemas = new Map();
    this.schemasById = new Map();
  }

  /**
   * Factory method — preferred over calling `new` directly.
   *
   * @param _config - Accepted for API compatibility; currently unused.
   */
  public static create(_config?: JsonSchemaRegistryConfigType): JsonSchemaRegistry {
    return new JsonSchemaRegistry();
  }

  /**
   * Registers a schema under `name`, `version`, and `category`.
   *
   * If the schema has a non-empty `$id`, it is also inserted into the
   * `$id` index for use by `getSchemaById()`.
   */
  public addSchema(
    name: string,
    version: string,
    category: string,
    schema: JsonSchemaType
  ): void {
    let versionMap = this.schemas.get(version);

    if (versionMap === undefined) {
      versionMap = new Map<string, Map<string, JsonSchemaType>>();
      this.schemas.set(version, versionMap);
    }

    let categoryMap = versionMap.get(category);

    if (categoryMap === undefined) {
      categoryMap = new Map<string, JsonSchemaType>();
      versionMap.set(category, categoryMap);
    }

    categoryMap.set(name, schema);

    const schemaId = schema.$id;

    if (typeof schemaId === 'string' && schemaId !== '') {
      this.schemasById.set(schemaId, schema);
    }
  }

  /** Removes all schemas from both indexes. */
  public clearCache(): void {
    this.schemas.clear();
    this.schemasById.clear();
  }

  /**
   * Retrieves a schema by name, version, and optional category.
   *
   * When `category` is omitted, searches `classes`, `events`, and `objects`
   * in that order and returns the first match.
   *
   * Returns a `Promise` to satisfy the interface contract (supports
   * async subclass overrides without breaking the call-site API).
   */
  public getSchema(
    name: string,
    version: string,
    category?: string
  ): Promise<JsonSchemaType | undefined> {
    const versionMap = this.schemas.get(version);

    if (versionMap === undefined) {
      return Promise.resolve(undefined);
    }

    if (category !== undefined && category !== '') {
      return Promise.resolve(versionMap.get(category)?.get(name));
    }

    for (const cat of schemaCategories) {
      const schema = versionMap.get(cat)?.get(name);

      if (schema !== undefined) {
        return Promise.resolve(schema);
      }
    }

    return Promise.resolve(undefined);
  }

  /**
   * Retrieves a schema by its `$id` URI.
   *
   * Returns `undefined` when no schema with that `$id` is registered,
   * or when `id` is an empty string (which is never a valid schema `$id`).
   */
  public getSchemaById(id: string): JsonSchemaType | undefined {
    if (id === '') {
      return undefined;
    }

    return this.schemasById.get(id);
  }

  /**
   * Returns all schemas from the `$id` index that satisfy `predicate`.
   */
  public getSchemasWhere(
    predicate: (schema: JsonSchemaType) => boolean
  ): JsonSchemaType[] {
    const results: JsonSchemaType[] = [];

    for (const schema of this.schemasById.values()) {
      if (predicate(schema)) {
        results.push(schema);
      }
    }

    return results;
  }

  /**
   * Lists names of registered schemas.
   *
   * When `opts.version` is omitted, returns names across all versions.
   * When `opts.category` is supplied, restricts results to that category.
   */
  public listCachedSchemas(opts?: ListCachedSchemasOptsType): string[] {
    const { category, version } = opts ?? {};
    const names: string[] = [];

    if (version === undefined) {
      for (const versionMap of this.schemas.values()) {
        for (const [cat, categoryMap] of versionMap.entries()) {
          if (category === undefined || cat === category) {
            for (const name of categoryMap.keys()) {
              names.push(name);
            }
          }
        }
      }

      return names;
    }

    const versionMap = this.schemas.get(version);

    if (versionMap === undefined) {
      return names;
    }

    if (category !== undefined) {
      const categoryMap = versionMap.get(category);

      if (categoryMap !== undefined) {
        for (const name of categoryMap.keys()) {
          names.push(name);
        }
      }

      return names;
    }

    for (const categoryMap of versionMap.values()) {
      for (const name of categoryMap.keys()) {
        names.push(name);
      }
    }

    return names;
  }

  /** Returns all `$id` values in the `$id` index. */
  public listSchemaIds(): string[] {
    return [...this.schemasById.keys()];
  }

  /**
   * Lists names of schemas registered under `version` (and optionally `category`).
   */
  public listSchemas(version: string, category?: SchemaCategoryType): string[] {
    const names: string[] = [];
    const versionMap = this.schemas.get(version);

    if (versionMap === undefined) {
      return names;
    }

    if (category !== undefined) {
      const categoryMap = versionMap.get(category);

      if (categoryMap !== undefined) {
        for (const name of categoryMap.keys()) {
          names.push(name);
        }
      }

      return names;
    }

    for (const categoryMap of versionMap.values()) {
      for (const name of categoryMap.keys()) {
        names.push(name);
      }
    }

    return names;
  }
}
