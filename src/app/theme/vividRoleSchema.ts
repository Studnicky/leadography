import type { RoleSchemaInterfaceType } from './iridis/core/src/types/index.ts';

/**
 * vividRoleSchema — an 8-hue categorical taxonomy for chart/accent roles.
 *
 * Only the roles that must genuinely differ from `leadographyRoleSchema` are
 * declared here: `primary`/`accent` take fixed absolute hues (independent of
 * the seed color) and `chart-1..chart-8` form an evenly-spaced 8-hue wheel
 * (45° steps) instead of leadography's 5-hue, seed-relative family. Every
 * other role (chrome, surface/text depth aliases, sidebar, map/heat ramps)
 * is inherited unchanged from `leadographyRoleSchema` via
 * `RoleSchemaRegistry`'s fallback merge, so this file only expresses what
 * actually distinguishes the "vivid" look.
 *
 * Design decision: the 4 tier-family roles (Poison/Scale/Uncertain/
 * Watchlist) are intentionally NOT redeclared here. They inherit
 * `leadographyRoleSchema`'s fixed hueOffsets (25/145/60/270) unchanged, so a
 * pocket's tier color reads identically no matter which palette is active —
 * a stable semantic anchor, not an oversight.
 *
 * @module
 */
export const vividRoleSchema: RoleSchemaInterfaceType = {
  'contrastPairs': [
    { 'algorithm': 'wcag21', 'background': 'primary', 'foreground': 'primary-foreground', 'minRatio': 7.0 },
    { 'algorithm': 'wcag21', 'background': 'accent',  'foreground': 'accent-foreground',  'minRatio': 7.0 }
  ],
  'description': 'Vivid: an 8-hue categorical wheel for primary/accent/chart roles, layered over leadography\'s chrome and tier anchors.',
  'name': 'vivid',
  'roles': [
    {
      // F-U-6: see leadographyRoleSchema's primary/accent comments — a
      // mid-lightness, highly saturated accent caps achievable text
      // contrast well below 7:1 for any foreground color. Brightened and
      // desaturated so near-black primary-foreground text can reach AAA.
      'chromaRange':    [0.08, 0.14],
      'hueOffset':      210,
      'intent': 'accent',
      'lightnessRange': [0.72, 0.84],
      'name': 'primary',
      'required': true
    },
    {
      // Same reasoning, mirrored: darkened and desaturated so near-white
      // accent-foreground text can reach AAA.
      'chromaRange':    [0.08, 0.14],
      'hueOffset':      30,
      'intent': 'accent',
      'lightnessRange': [0.16, 0.26],
      'name': 'accent',
      'required': true
    },
    {
      'chromaRange': [0.16, 0.28],
      'hueOffset':   0,
      'intent': 'accent',
      'name': 'chart-1',
      'required': true
    },
    { 'derivedFrom': 'chart-1', 'hueOffset': 45,  'intent': 'accent', 'name': 'chart-2' },
    { 'derivedFrom': 'chart-1', 'hueOffset': 90,  'intent': 'accent', 'name': 'chart-3' },
    { 'derivedFrom': 'chart-1', 'hueOffset': 135, 'intent': 'accent', 'name': 'chart-4' },
    { 'derivedFrom': 'chart-1', 'hueOffset': 180, 'intent': 'accent', 'name': 'chart-5' },
    { 'derivedFrom': 'chart-1', 'hueOffset': 225, 'intent': 'accent', 'name': 'chart-6' },
    { 'derivedFrom': 'chart-1', 'hueOffset': 270, 'intent': 'accent', 'name': 'chart-7' },
    { 'derivedFrom': 'chart-1', 'hueOffset': 315, 'intent': 'accent', 'name': 'chart-8' }
  ]
};
