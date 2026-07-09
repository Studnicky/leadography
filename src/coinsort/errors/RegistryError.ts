/**
 * Error thrown when a `JsonSchemaRegistry` operation fails.
 *
 * @module
 */

import type { ModuleErrorCreateOptionsType } from '@studnicky/errors';

import { SchemaError } from './SchemaError.js';

/**
 * Registry operation failure.
 *
 * Thrown when `JsonSchemaRegistry` encounters an invalid schema,
 * a missing `$id`, or any other storage-layer error.
 * The discriminant code is available via `error.context['code']`.
 */
export class RegistryError extends SchemaError {
  public static override create(
    message: string,
    options?: Omit<ModuleErrorCreateOptionsType, 'scenario'>
  ): RegistryError {
    return new RegistryError(message, this.buildScenarioOptions('INTERNAL', options));
  }
}
