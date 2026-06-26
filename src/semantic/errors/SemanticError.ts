/**
 * Typed error for semantic store and embedding operation failures.
 *
 * Uses the DATABASE scenario as the default classification: vector store
 * operations are database-class failures (code `DATABASE_ERROR`, status 500,
 * non-retryable by default). Callers may override `retryable` for transient
 * failures such as network-layer embedding errors.
 *
 * @module
 */

import type { ModuleErrorCreateOptionsType, ModuleErrorOptionsType } from '@studnicky/errors';

import { ErrorDefaults, ModuleError } from '@studnicky/errors';

export class SemanticError extends ModuleError {
  public static override create(
    message: string,
    options?: Omit<ModuleErrorCreateOptionsType, 'scenario'>
  ): SemanticError {
    const defaults = ErrorDefaults.DATABASE;
    const merged: ModuleErrorOptionsType = {
      'cause': options?.cause,
      'code': defaults.code,
      'context': options?.context,
      'retryable': options?.retryable ?? defaults.retryable,
      'statusCode': options?.statusCode ?? defaults.statusCode
    };
    return new SemanticError(message, merged);
  }
}
