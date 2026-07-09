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

import type { ModuleErrorCreateOptionsType } from '@studnicky/errors';

import { ScenarioError } from '../../errors/ScenarioError.js';

export class SemanticError extends ScenarioError {
  public static override create(
    message: string,
    options?: Omit<ModuleErrorCreateOptionsType, 'scenario'>
  ): SemanticError {
    return new SemanticError(message, this.buildScenarioOptions('DATABASE', options));
  }
}
