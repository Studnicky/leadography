/**
 * Error raised when a GeohashTzMap binary artifact is missing or corrupt.
 *
 * @module
 */

import type { ModuleErrorCreateOptionsType, ModuleErrorOptionsType } from '@studnicky/errors';

import { ErrorDefaults, ModuleError } from '@studnicky/errors';

/**
 * Thrown when a geohash/timezone artifact fails header validation or when the
 * locale-extended tuples table is malformed. Treated as a configuration-class
 * failure — the data artifact is invalid or absent.
 */
export class GeohashTzMapError extends ModuleError {
  public static override create(
    message: string,
    options?: Omit<ModuleErrorCreateOptionsType, 'scenario'>
  ): GeohashTzMapError {
    const defaults = ErrorDefaults.CONFIGURATION;
    const merged: ModuleErrorOptionsType = {
      'cause': options?.cause,
      'code': defaults.code,
      'context': options?.context,
      'retryable': options?.retryable ?? defaults.retryable,
      'statusCode': options?.statusCode ?? defaults.statusCode
    };

    return new GeohashTzMapError(`GeohashTzMap: ${message}`, merged);
  }
}
