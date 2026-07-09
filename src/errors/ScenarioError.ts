/**
 * Shared base for domain error classes whose `create()` factory merges
 * caller-supplied options over `ErrorDefaults` for a fixed scenario.
 *
 * Domain error classes (`GraphError`, `SemanticError`, `SchemaError`, ...)
 * extend `ScenarioError` and implement `create()` as a one-line call to
 * `buildScenarioOptions()`, passed straight into their own constructor.
 *
 * @module
 */

import type { ErrorScenarioType, ModuleErrorCreateOptionsType, ModuleErrorOptionsType } from '@studnicky/errors';

import { ErrorDefaults, ModuleError } from '@studnicky/errors';

export abstract class ScenarioError extends ModuleError {
  /**
   * Merges caller-supplied options over the `ErrorDefaults` for the given
   * scenario into a `ModuleErrorOptionsType`.
   *
   * Subclasses call this from their own `create()` factory and pass the
   * result to their own (subclass-typed) constructor, so each factory still
   * returns its own concrete type.
   */
  protected static buildScenarioOptions(
    scenario: ErrorScenarioType,
    options?: Omit<ModuleErrorCreateOptionsType, 'scenario'>
  ): ModuleErrorOptionsType {
    const defaults = ErrorDefaults[scenario];
    return {
      'cause': options?.cause,
      'code': defaults.code,
      'context': options?.context,
      'retryable': options?.retryable ?? defaults.retryable,
      'statusCode': options?.statusCode ?? defaults.statusCode
    };
  }
}
