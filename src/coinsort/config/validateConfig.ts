/**
 * Validates and applies defaults to `SchemaValidationOptionsType` values.
 *
 * @module
 */

import type { SchemaValidationOptionsType } from '../types/SchemaValidationOptionsType.js';

import { ConfigurationErrorCodes } from '../constants/ConfigurationErrorCodes.js';
import { ConfigurationError } from '../errors/ConfigurationError.js';

/**
 * Default values applied when a key is absent from the caller-supplied config.
 */
const DEFAULTS: Required<SchemaValidationOptionsType> = {
  'allowCustomExtensions': false,
  'cacheSize': 0,
  'strict': false,
  'validateRequired': true
};

/**
 * Set of keys accepted by `SchemaValidationOptionsType`.
 * Any unrecognised key throws a `ConfigurationError` with code `UNKNOWN_CONFIG_KEY`.
 */
const VALID_KEYS = new Set<keyof SchemaValidationOptionsType>([
  'allowCustomExtensions',
  'cacheSize',
  'strict',
  'validateRequired'
]);

/**
 * Validates user-supplied configuration and returns it merged with defaults.
 *
 * Validates the shape and value types of each key before merging.
 * Throws `ConfigurationError` for unknown keys or invalid values.
 *
 * @param config - Raw configuration object (may be partial or empty `{}`).
 * @returns Fully-resolved options with defaults applied.
 * @throws {ConfigurationError} On unknown keys or type mismatches.
 *
 * @example
 * ```typescript
 * const options = validateConfig({ strict: true, cacheSize: 100 });
 * ```
 */
export function validateConfig(config: unknown): SchemaValidationOptionsType {
  try {
    if (typeof config !== 'object' || config === null) {
      throw ConfigurationError.create('configuration must be an object', {
        'context': { 'code': ConfigurationErrorCodes.INVALID_CONFIG_TYPE }
      });
    }

    const partial = config as Partial<SchemaValidationOptionsType>;

    for (const key of Object.keys(partial)) {
      if (!VALID_KEYS.has(key as keyof SchemaValidationOptionsType)) {
        throw ConfigurationError.create(`unknown configuration key: ${key}`, {
          'context': { 'code': ConfigurationErrorCodes.UNKNOWN_CONFIG_KEY }
        });
      }
    }

    if (partial.strict !== undefined && typeof partial.strict !== 'boolean') {
      throw ConfigurationError.create('strict must be a boolean', {
        'context': { 'code': ConfigurationErrorCodes.INVALID_CONFIG_TYPE }
      });
    }

    if (
      partial.allowCustomExtensions !== undefined
      && typeof partial.allowCustomExtensions !== 'boolean'
    ) {
      throw ConfigurationError.create('allowCustomExtensions must be a boolean', {
        'context': { 'code': ConfigurationErrorCodes.INVALID_CONFIG_TYPE }
      });
    }

    if (
      partial.validateRequired !== undefined
      && typeof partial.validateRequired !== 'boolean'
    ) {
      throw ConfigurationError.create('validateRequired must be a boolean', {
        'context': { 'code': ConfigurationErrorCodes.INVALID_CONFIG_TYPE }
      });
    }

    if (
      'cacheSize' in partial
      && (typeof partial.cacheSize !== 'number'
        || !Number.isInteger(partial.cacheSize)
        || partial.cacheSize < 0)
    ) {
      throw ConfigurationError.create('cacheSize must be a non-negative integer', {
        'context': { 'code': ConfigurationErrorCodes.INVALID_CACHE_SIZE }
      });
    }

    return { ...DEFAULTS, ...partial };
  }
  catch (error) {
    if (error instanceof ConfigurationError) {
      throw error;
    }
    if (error instanceof Error) {
      throw ConfigurationError.create(error.message, {
        'context': { 'code': ConfigurationErrorCodes.VALIDATION_FAILED }
      });
    }
    throw ConfigurationError.create(String(error), {
      'context': { 'code': ConfigurationErrorCodes.VALIDATION_FAILED }
    });
  }
}
