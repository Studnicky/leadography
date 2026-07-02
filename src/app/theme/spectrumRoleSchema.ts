import type { RoleSchemaInterfaceType } from './iridis/core/src/types/index.ts';

/**
 * spectrumRoleSchema — a 12-hue categorical taxonomy for chart/accent roles.
 *
 * Only the roles that must genuinely differ from `leadographyRoleSchema` are
 * declared here: `primary`/`accent` take fixed absolute hues (independent of
 * the seed color) and `chart-1..chart-12` form an evenly-spaced 12-hue wheel
 * (30° steps) instead of leadography's 5-hue, seed-relative family. Every
 * other role (chrome, surface/text depth aliases, sidebar, map/heat ramps)
 * is inherited unchanged from `leadographyRoleSchema` via
 * `RoleSchemaRegistry`'s fallback merge, so this file only expresses what
 * actually distinguishes the "spectrum" look.
 *
 * Design decision: the 4 tier-family roles (Poison/Scale/Uncertain/
 * Watchlist) are intentionally NOT redeclared here. They inherit
 * `leadographyRoleSchema`'s fixed hueOffsets (25/145/60/270) unchanged, so a
 * pocket's tier color reads identically no matter which palette is active —
 * a stable semantic anchor, not an oversight.
 *
 * @module
 */
export const spectrumRoleSchema: RoleSchemaInterfaceType = {
  'contrastPairs': [
    { 'algorithm': 'wcag21', 'background': 'primary', 'foreground': 'primary-foreground', 'minRatio': 7.0 },
    { 'algorithm': 'wcag21', 'background': 'accent',  'foreground': 'accent-foreground',  'minRatio': 7.0 }
  ],
  'description': 'Spectrum: a 12-hue categorical wheel for primary/accent/chart roles, layered over leadography\'s chrome and tier anchors.',
  'name': 'spectrum',
  'roles': [
    {
      // F-U-6: see leadographyRoleSchema's primary/accent comments — a
      // mid-lightness, highly saturated accent caps achievable text
      // contrast well below 7:1 for any foreground color. Brightened and
      // desaturated so near-black primary-foreground text can reach AAA.
      'chromaRange':    [0.08, 0.14],
      'hueOffset':      260,
      'intent': 'accent',
      'lightnessRange': [0.72, 0.84],
      'name': 'primary',
      'required': true
    },
    {
      // Same reasoning, mirrored: darkened and desaturated so near-white
      // accent-foreground text can reach AAA.
      'chromaRange':    [0.08, 0.14],
      'hueOffset':      100,
      'intent': 'accent',
      'lightnessRange': [0.16, 0.26],
      'name': 'accent',
      'required': true
    },
    {
      'chromaRange': [0.16, 0.28],
      'hueOffset':   10,
      'intent': 'accent',
      'name': 'chart-1',
      'required': true
    },
    { 'derivedFrom': 'chart-1', 'hueOffset': 30,  'intent': 'accent', 'name': 'chart-2' },
    { 'derivedFrom': 'chart-1', 'hueOffset': 60,  'intent': 'accent', 'name': 'chart-3' },
    { 'derivedFrom': 'chart-1', 'hueOffset': 90,  'intent': 'accent', 'name': 'chart-4' },
    { 'derivedFrom': 'chart-1', 'hueOffset': 120, 'intent': 'accent', 'name': 'chart-5' },
    { 'derivedFrom': 'chart-1', 'hueOffset': 150, 'intent': 'accent', 'name': 'chart-6' },
    { 'derivedFrom': 'chart-1', 'hueOffset': 180, 'intent': 'accent', 'name': 'chart-7' },
    { 'derivedFrom': 'chart-1', 'hueOffset': 210, 'intent': 'accent', 'name': 'chart-8' },
    { 'derivedFrom': 'chart-1', 'hueOffset': 240, 'intent': 'accent', 'name': 'chart-9' },
    { 'derivedFrom': 'chart-1', 'hueOffset': 270, 'intent': 'accent', 'name': 'chart-10' },
    { 'derivedFrom': 'chart-1', 'hueOffset': 300, 'intent': 'accent', 'name': 'chart-11' },
    { 'derivedFrom': 'chart-1', 'hueOffset': 330, 'intent': 'accent', 'name': 'chart-12' }
  ]
};
