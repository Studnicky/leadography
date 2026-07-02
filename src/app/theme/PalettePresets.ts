/**
 * PalettePresets — curated named-palette list shown in the theme switcher.
 *
 * The first entry ('leadography') is the app default used by AppRuntime at
 * startup when nothing is persisted. Names were chosen against the iridis
 * engine's actual resolved `primary`/`accent`/`chart-*` output for each seed
 * under the 'leadography' role schema, dark mode, AAA contrast — not guessed
 * from the raw seed hex.
 *
 * @module
 */

import type { PalettePresetType } from './PalettePresetType.js';

export const PALETTE_PRESETS: readonly [PalettePresetType, ...PalettePresetType[]] = [
  { 'id': 'leadography', 'name': 'Leadography', 'schema': 'leadography', 'seed': '#7FE7D8' },
  { 'id': 'ocean',       'name': 'Ocean',        'schema': 'leadography', 'seed': '#4FA8E0' },
  { 'id': 'sunset',      'name': 'Sunset',       'schema': 'leadography', 'seed': '#E8935A' },
  { 'id': 'forest',      'name': 'Forest',       'schema': 'leadography', 'seed': '#5CB87A' },
  { 'id': 'berry',       'name': 'Berry',        'schema': 'leadography', 'seed': '#D45BA0' },
  { 'id': 'amber',       'name': 'Amber',        'schema': 'leadography', 'seed': '#E0B04A' },
  { 'id': 'violet',      'name': 'Violet',       'schema': 'leadography', 'seed': '#9B6FE0' }
];
