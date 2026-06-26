/**
 * Typed error for graph adapter and store-operation failures.
 *
 * Uses the DATABASE scenario as the default classification: graph query and
 * load operations are database-class failures (code `DATABASE_ERROR`, status 500,
 * non-retryable by default). Callers may override `retryable` for transient
 * failures such as network-layer load errors.
 *
 * @module
 */

import type { ModuleErrorCreateOptionsType, ModuleErrorOptionsType } from '@studnicky/errors';

import { ErrorDefaults, ModuleError } from '@studnicky/errors';

export class GraphError extends ModuleError {
  public static override create(
    message: string,
    options?: Omit<ModuleErrorCreateOptionsType, 'scenario'>
  ): GraphError {
    const defaults = ErrorDefaults.DATABASE;
    const merged: ModuleErrorOptionsType = {
      'cause': options?.cause,
      'code': defaults.code,
      'context': options?.context,
      'retryable': options?.retryable ?? defaults.retryable,
      'statusCode': options?.statusCode ?? defaults.statusCode
    };
    return new GraphError(message, merged);
  }
}
