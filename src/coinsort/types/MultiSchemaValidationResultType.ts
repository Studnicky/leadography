/**
 * Result of classifying an object against multiple named schemas.
 *
 * Returned by `SchemaValidator.classify()`.
 *
 * @module
 */

import type { SchemaValidationDetailType } from './SchemaValidationDetailType.js';

/**
 * Coin-sorter output: schemas grouped into pass/fail buckets.
 */
export type MultiSchemaValidationResultType = {
  /** True when every supplied schema passed (i.e. `failCount === 0`). */
  'allValid': boolean
  /** Schemas that the object did NOT structurally match. */
  'fail': Record<string, SchemaValidationDetailType>
  /** Number of schemas that failed. */
  'failCount': number
  /** Schemas that the object structurally matched. */
  'pass': Record<string, SchemaValidationDetailType>
  /** Number of schemas that passed. */
  'passCount': number
};
