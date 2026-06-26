/**
 * Validation detail for a single named schema inside a `classify()` result.
 *
 * @module
 */

import type { ValidationErrorType } from './ValidationErrorType.js';

/**
 * Per-schema outcome inside a `MultiSchemaValidationResultType`.
 */
export type SchemaValidationDetailType = {
  /** All errors emitted for this schema (empty when valid). */
  'errors': ValidationErrorType[]
  /** Optional caller-provided metadata about the schema. */
  'metadata'?: Record<string, unknown>
  /** The name key as supplied to `classify()`. */
  'schemaName': string
  /** True when the object structurally matches this schema. */
  'valid': boolean
};
