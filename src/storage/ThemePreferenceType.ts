/**
 * ThemePreferenceType — persisted theme preference shape.
 *
 * `{ mode, schema, seed }` stored in localStorage via PersistedStore.
 *
 * @module
 */

export type ThemePreferenceType = {
  'mode': 'dark' | 'light';
  'schema': string;
  'seed': string;
};
