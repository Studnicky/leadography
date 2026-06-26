/**
 * Type-safe AJV validator instance interface.
 *
 * Exposes only the subset of AJV methods used by `SchemaValidator`,
 * decoupling consumers from the concrete AJV class.
 *
 * @module
 */

import type { ValidateFunction } from 'ajv';

/**
 * Minimal AJV validator instance surface needed by the coin-sorter.
 */
export interface AjvInstanceInterface {
  /** Compiles a JSON Schema and returns a validation function. */
  compile(schema: unknown): ValidateFunction
  /** Gets a previously compiled schema by its `$id`. */
  getSchema(key: string): undefined | ValidateFunction
  /** Removes a compiled schema from the internal registry. */
  removeSchema(key: string): void
}
