/**
 * PalettePresetType — a single named entry in the theme switcher's palette list.
 *
 * Pairs a display `name` with the `schema` id (resolved via RoleSchemaRegistry)
 * and `seed` hex color that together drive iridisEngine.run(...).
 *
 * @module
 */

export type PalettePresetType = {
  'id': string;
  'name': string;
  'schema': string;
  'seed': string;
};
