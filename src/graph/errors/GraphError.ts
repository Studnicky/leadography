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

import type { ModuleErrorCreateOptionsType } from '@studnicky/errors';

import { ScenarioError } from '../../errors/ScenarioError.js';

export class GraphError extends ScenarioError {
  public static override create(
    message: string,
    options?: Omit<ModuleErrorCreateOptionsType, 'scenario'>
  ): GraphError {
    return new GraphError(message, this.buildScenarioOptions('DATABASE', options));
  }
}
