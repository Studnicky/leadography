/**
 * Base interface for all coin-sorter errors.
 *
 * Behavioural contract (has method `toJSON`) — declared as `interface`.
 *
 * @module
 */

/**
 * Common contract shared by `SchemaError`, `ConfigurationError`, and `RegistryError`.
 */
export interface SchemaErrorInterface {
  readonly 'code': string
  readonly 'context': Record<string, unknown> | undefined
  readonly 'timestamp': number
  toJSON(): Record<string, unknown>
}
