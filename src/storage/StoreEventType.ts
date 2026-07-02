/**
 * StoreEventType — lifecycle event emitted by a PersistedStore on `set` and
 * `clear`.
 *
 * @module
 */

export type StoreEventType<T> =
  | { 'type': 'set'; 'value': T }
  | { 'type': 'clear' };
