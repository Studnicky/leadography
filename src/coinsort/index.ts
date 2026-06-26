/**
 * Coin-sorter: structural schema classification for detect-model.
 *
 * Public surface:
 * - `SchemaValidator` — `validate()` + `classify()` (the coin-sorter core)
 * - `JsonSchemaRegistry` — in-memory schema store
 * - All types and interfaces these classes depend on
 * - Error classes and error-code constants
 *
 * @module
 */

export { ConfigurationErrorCodes, LEADING_SLASH_PATTERN, RegistryErrorCodes, schemaCategories } from './constants/index.js';
export { ConfigurationError } from './errors/ConfigurationError.js';
export type { ConfigurationErrorCodeType } from './errors/ConfigurationErrorCode.js';
export { RegistryError } from './errors/RegistryError.js';
export type { RegistryErrorCodeType } from './errors/RegistryErrorCode.js';
export { SchemaError } from './errors/SchemaError.js';
export type { SchemaErrorOptsType } from './errors/SchemaErrorOptsType.js';
export type { JsonSchemaRegistryInterface, ListCachedSchemasOptsType, SchemaValidatorInterface } from './interfaces/index.js';
export { JsonSchemaRegistry } from './registry/JsonSchemaRegistry.js';
export type {
  AjvInstanceInterface,
  CacheStatsType,
  JsonSchemaPropertyType,
  JsonSchemaRegistryConfigType,
  JsonSchemaType,
  MultiSchemaValidationResultType,
  SchemaCategoryType,
  SchemaErrorInterface,
  SchemaValidationDetailType,
  SchemaValidationOptionsType,
  ValidationErrorType,
  ValidationResultType
} from './types/index.js';
export { SchemaValidator } from './validators/SchemaValidator.js';
