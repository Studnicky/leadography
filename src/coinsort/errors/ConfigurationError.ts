/**
 * Error thrown when `SchemaValidationOptionsType` values are invalid.
 *
 * @module
 */

import type { ModuleErrorCreateOptionsType, ModuleErrorOptionsType } from '@studnicky/errors';

import { ErrorDefaults } from '@studnicky/errors';

import { SchemaError } from './SchemaError.js';

/**
 * Configuration validation failure.
 *
 * Thrown by `validateConfig()` for unknown keys, wrong types, or
 * invalid values in the supplied `SchemaValidationOptionsType`.
 * The discriminant code is available via `error.context['code']`.
 */
export class ConfigurationError extends SchemaError {
  public static override create(
    message: string,
    options?: Omit<ModuleErrorCreateOptionsType, 'scenario'>
  ): ConfigurationError {
    const defaults = ErrorDefaults.CONFIGURATION;
    const merged: ModuleErrorOptionsType = {
      'cause': options?.cause,
      'code': defaults.code,
      'context': options?.context,
      'retryable': options?.retryable ?? defaults.retryable,
      'statusCode': options?.statusCode ?? defaults.statusCode
    };

    return new ConfigurationError(message, merged);
  }
}
