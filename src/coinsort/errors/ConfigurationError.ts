/**
 * Error thrown when `SchemaValidationOptionsType` values are invalid.
 *
 * @module
 */

import type { ModuleErrorCreateOptionsType } from '@studnicky/errors';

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
    return new ConfigurationError(message, this.buildScenarioOptions('CONFIGURATION', options));
  }
}
