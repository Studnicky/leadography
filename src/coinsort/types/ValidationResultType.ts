/**
 * Result of validating a single object against one or more schemas.
 *
 * @module
 */

import type { ValidationErrorType } from './ValidationErrorType.js';

/**
 * Outcome of a `validate()` call.
 */
export type ValidationResultType = {
  /** All errors collected across every schema in the batch. */
  'errors': ValidationErrorType[]
  /** True when `errors` is empty. */
  'valid': boolean
};
