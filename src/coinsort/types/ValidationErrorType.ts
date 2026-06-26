/**
 * Validation error emitted when an object fails schema validation.
 *
 * @module
 */

/**
 * A single validation failure detail.
 */
export type ValidationErrorType = {
  /** Error code for programmatic handling (e.g. the AJV keyword that failed). */
  'code'?: string
  /** Field path that failed validation (e.g. `'metadata.version'`). */
  'field'?: string
  /** Human-readable description of the failure. */
  'message': string
};
