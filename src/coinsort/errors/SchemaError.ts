/**
 * Base error class for all coin-sorter errors.
 *
 * @module
 */

import type { ModuleErrorCreateOptionsType, ModuleErrorOptionsType } from '@studnicky/errors';

import { ErrorDefaults, ModuleError } from '@studnicky/errors';

import type { SchemaErrorInterface } from '../types/SchemaErrorInterface.js';

/**
 * Base error class.
 *
 * All coin-sorter errors extend this class.
 * Use `ConfigurationError` or `RegistryError` for specific error types.
 */
export class SchemaError extends ModuleError implements SchemaErrorInterface {
  public static override create(
    message: string,
    options?: Omit<ModuleErrorCreateOptionsType, 'scenario'>
  ): SchemaError {
    return new SchemaError(message, SchemaError.buildOptions('INTERNAL', options));
  }

  /**
   * Merges caller-supplied `options` with the defaults for `defaultsKey`.
   *
   * Shared by `SchemaError` and its subclasses so each `create()` override
   * only needs to supply its own `ErrorDefaults` key and constructed class.
   */
  protected static buildOptions(
    defaultsKey: keyof typeof ErrorDefaults,
    options?: Omit<ModuleErrorCreateOptionsType, 'scenario'>
  ): ModuleErrorOptionsType {
    const defaults = ErrorDefaults[defaultsKey];

    return {
      'cause': options?.cause,
      'code': defaults.code,
      'context': options?.context,
      'retryable': options?.retryable ?? defaults.retryable,
      'statusCode': options?.statusCode ?? defaults.statusCode
    };
  }
}
