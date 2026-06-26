/**
 * Error codes for configuration validation failures.
 *
 * @module
 */

/**
 * Discriminant codes for `ConfigurationError`.
 */
export const ConfigurationErrorCodes = {
  'INVALID_CACHE_SIZE': 'INVALID_CACHE_SIZE',
  'INVALID_CONFIG_TYPE': 'INVALID_CONFIG_TYPE',
  'UNKNOWN_CONFIG_KEY': 'UNKNOWN_CONFIG_KEY',
  'VALIDATION_FAILED': 'VALIDATION_FAILED'
} as const;
