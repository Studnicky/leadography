/**
 * Base error class for all coin-sorter errors.
 *
 * @module
 */

import type { ModuleErrorCreateOptionsType } from '@studnicky/errors';

import type { SchemaErrorInterface } from '../types/SchemaErrorInterface.js';

import { ScenarioError } from '../../errors/ScenarioError.js';

/**
 * Base error class.
 *
 * All coin-sorter errors extend this class.
 * Use `ConfigurationError` or `RegistryError` for specific error types.
 */
export class SchemaError extends ScenarioError implements SchemaErrorInterface {
  public static override create(
    message: string,
    options?: Omit<ModuleErrorCreateOptionsType, 'scenario'>
  ): SchemaError {
    return new SchemaError(message, this.buildScenarioOptions('INTERNAL', options));
  }
}
