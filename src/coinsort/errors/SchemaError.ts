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
    const defaults = ErrorDefaults.INTERNAL;
    const merged: ModuleErrorOptionsType = {
      'cause': options?.cause,
      'code': defaults.code,
      'context': options?.context,
      'retryable': options?.retryable ?? defaults.retryable,
      'statusCode': options?.statusCode ?? defaults.statusCode
    };

    return new SchemaError(message, merged);
  }
}
