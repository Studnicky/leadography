/**
 * ValidatorFactory — shared AJV compilation helper for entity schemas.
 *
 * Every entity schema compiles its own AJV instance (one compile per module)
 * and exposes a `value is Type` guard. This factory centralises that
 * boilerplate so entity files write `export const validate = compileValidator<Type>(Schema);`.
 *
 * @module
 */

import { Ajv } from 'ajv';

/** Compiles `schema` against a fresh AJV instance and returns a `value is Type` guard. */
export function compileValidator<Type>(schema: object): (value: unknown) => value is Type {
  const ajv = new Ajv({ 'allErrors': true, 'strict': false });
  const validateFn = ajv.compile(schema);
  return function validate(value: unknown): value is Type {
    return validateFn(value);
  };
}
