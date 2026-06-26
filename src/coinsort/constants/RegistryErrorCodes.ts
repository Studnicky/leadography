/**
 * Error codes for schema-registry failures.
 *
 * @module
 */

/**
 * Discriminant codes for `RegistryError`.
 */
export const RegistryErrorCodes = {
  'INVALID_SCHEMA': 'INVALID_SCHEMA',
  'INVALID_SCHEMA_ID': 'INVALID_SCHEMA_ID',
  'INVALID_SCHEMA_TYPE': 'INVALID_SCHEMA_TYPE',
  'MISSING_SCHEMA_ID': 'MISSING_SCHEMA_ID',
  'NETWORK_ERROR': 'NETWORK_ERROR'
} as const;
