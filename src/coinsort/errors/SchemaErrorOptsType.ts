/**
 * Constructor options shared by `SchemaError` subclasses.
 *
 * @module
 */

/** Initialisation options for `SchemaError` and its subclasses. */
export type SchemaErrorOptsType = {
  'context'?: Record<string, unknown>
  'options'?: ErrorOptions
};
