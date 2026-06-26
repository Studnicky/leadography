/**
 * Contract for the coin-sorter's schema validator.
 *
 * @module
 */

import type { CacheStatsType } from '../types/CacheStatsType.js';
import type { JsonSchemaType } from '../types/JsonSchemaInterface.js';
import type { MultiSchemaValidationResultType } from '../types/MultiSchemaValidationResultType.js';
import type { SchemaValidationOptionsType } from '../types/SchemaValidationOptionsType.js';
import type { ValidationResultType } from '../types/ValidationResultType.js';

/**
 * Schema validator interface.
 *
 * The two primary coin-sorter operations are `classify()` and `validate()`.
 */
export interface SchemaValidatorInterface {
  /**
   * Classifies an object against multiple named schemas.
   *
   * Returns every schema grouped into `pass` or `fail` along with aggregate
   * counts and an `allValid` flag.
   */
  classify(
    jsonObject: Record<string, unknown>,
    schemas: Record<string, JsonSchemaType>,
    options?: Partial<SchemaValidationOptionsType>
  ): MultiSchemaValidationResultType

  /** Resets the validation cache and recompiles a fresh AJV instance. */
  clearCache(): void

  /**
   * Returns validation-cache statistics, or `undefined` when the cache is
   * disabled (`cacheSize === 0`).
   */
  getCacheStats(): CacheStatsType | undefined

  /**
   * Validates an object against an ordered list of schemas.
   *
   * Errors are collected from every schema; the result is invalid if any
   * schema fails.
   */
  validate(
    jsonObject: Record<string, unknown>,
    schemas: JsonSchemaType[],
    options?: Partial<SchemaValidationOptionsType>
  ): ValidationResultType

  /**
   * Validates multiple objects in a single pass.
   *
   * Returns a `Map` keyed by the index of each object in the input array.
   */
  validateMany(
    jsonObjects: Record<string, unknown>[],
    schemas: JsonSchemaType[],
    options?: Partial<SchemaValidationOptionsType>
  ): Map<number, ValidationResultType>
}
