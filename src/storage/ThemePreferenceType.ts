/**
 * ThemePreferenceType — persisted theme preference shape.
 *
 * `{ mode, schema, seeds }` stored in localStorage via PersistedStore. `schema`
 * is canonicalized to `leadography`; color variation comes from `seeds`.
 * `seeds`
 * always holds at least `ColorSeed.MIN_SEEDS` entries — `ThemePreference.load`
 * tops up anything shorter (including the legacy single-`seed` shape) before
 * handing a value back.
 *
 * @module
 */

export type ThemePreferenceType = {
  'mode': 'dark' | 'light';
  'schema': string;
  'seeds': string[];
};
