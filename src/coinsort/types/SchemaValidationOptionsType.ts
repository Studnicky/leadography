/**
 * Options for schema validation operations.
 *
 * @module
 */

/**
 * Configures how `SchemaValidator.validate()` and `classify()` behave.
 */
export type SchemaValidationOptionsType = {
  /**
   * When true, `additionalProperties` constraints are relaxed so objects
   * with extra fields still pass.
   *
   * Default: `false`.
   */
  'allowCustomExtensions'?: boolean

  /**
   * Maximum number of validation results to cache.
   * `0` disables the cache entirely.
   *
   * Default: `0`.
   */
  'cacheSize'?: number

  /**
   * Enable strict AJV mode.
   *
   * Default: `false`.
   */
  'strict'?: boolean

  /**
   * Validate that all fields listed in `required` are present.
   *
   * Default: `true`.
   */
  'validateRequired'?: boolean
};
