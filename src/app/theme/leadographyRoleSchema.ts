import type { RoleSchemaInterfaceType } from './iridis/core/src/types/index.ts';

export const leadographyRoleSchema: RoleSchemaInterfaceType = {
  'contrastPairs': [
    { 'algorithm': 'wcag21',                 'background': 'background',          'foreground': 'foreground', 'minRatio': 7.0 },
    { 'algorithm': 'wcag21',         'background': 'primary',             'foreground': 'primary-foreground', 'minRatio': 4.5 },
    { 'algorithm': 'wcag21',       'background': 'secondary',           'foreground': 'secondary-foreground', 'minRatio': 4.5 },
    { 'algorithm': 'wcag21',          'background': 'accent',              'foreground': 'accent-foreground', 'minRatio': 4.5 },
    { 'algorithm': 'wcag21',           'background': 'background',          'foreground': 'muted-foreground', 'minRatio': 3.0 },
    { 'algorithm': 'wcag21',            'background': 'card',                'foreground': 'card-foreground', 'minRatio': 4.5 },
    { 'algorithm': 'wcag21',         'background': 'popover',             'foreground': 'popover-foreground', 'minRatio': 4.5 },
    { 'algorithm': 'wcag21',         'background': 'sidebar-background',  'foreground': 'sidebar-foreground', 'minRatio': 4.5 },
    { 'algorithm': 'wcag21',                    'background': 'background',          'foreground': 'chart-1', 'minRatio': 3.0 },
    { 'algorithm': 'wcag21',                    'background': 'background',          'foreground': 'chart-2', 'minRatio': 3.0 },
    { 'algorithm': 'wcag21',                    'background': 'background',          'foreground': 'chart-3', 'minRatio': 3.0 },
    { 'algorithm': 'wcag21',                    'background': 'background',          'foreground': 'chart-4', 'minRatio': 3.0 },
    { 'algorithm': 'wcag21',                    'background': 'background',          'foreground': 'chart-5', 'minRatio': 3.0 }
  ],
  'description': 'Full role taxonomy for Leadography: shadcn chrome tokens, tier depth, chart categorical, and map/heat ramps.',
  'name': 'leadography',
  'roles': [
    // ── Chrome: shadcn token names ───────────────────────────────────────────
    {
      'chromaRange':    [0, 0.02],
      'intent': 'background',
      'lightnessRange': [0.04, 0.10],
      'name': 'background',
      'required': true
    },
    {
      'chromaRange':    [0, 0.02],
      'intent': 'text',
      'lightnessRange': [0.92, 0.99],
      'name': 'foreground',
      'required': true
    },
    {
      'derivedFrom':    'background',
      'intent': 'background',
      'lightnessRange': [0.07, 0.14],
      'name': 'card'
    },
    {
      'derivedFrom':    'foreground',
      'intent': 'text',
      'lightnessRange': [0.88, 0.98],
      'name': 'card-foreground'
    },
    {
      'derivedFrom':    'background',
      'intent': 'background',
      'lightnessRange': [0.08, 0.15],
      'name': 'popover'
    },
    {
      'derivedFrom':    'foreground',
      'intent': 'text',
      'lightnessRange': [0.88, 0.98],
      'name': 'popover-foreground'
    },
    {
      'chromaRange':    [0.10, 0.25],
      'intent': 'accent',
      'lightnessRange': [0.55, 0.72],
      'name': 'primary',
      'required': true
    },
    {
      'derivedFrom':    'primary',
      'intent': 'onAccent',
      'lightnessRange': [0.04, 0.16],
      'name': 'primary-foreground'
    },
    {
      'chromaRange':    [0.01, 0.06],
      'intent': 'button',
      'lightnessRange': [0.18, 0.28],
      'name': 'secondary',
      'required': true
    },
    {
      'derivedFrom':    'secondary',
      'intent': 'onButton',
      'lightnessRange': [0.82, 0.96],
      'name': 'secondary-foreground'
    },
    {
      'chromaRange':    [0, 0.03],
      'intent': 'background',
      'lightnessRange': [0.14, 0.22],
      'name': 'muted',
      'required': true
    },
    {
      'derivedFrom':    'muted',
      'intent': 'muted',
      'lightnessRange': [0.55, 0.70],
      'name': 'muted-foreground'
    },
    {
      'chromaRange':    [0.08, 0.18],
      'intent': 'accent',
      'lightnessRange': [0.38, 0.52],
      'name': 'accent',
      'required': true
    },
    {
      'derivedFrom':    'accent',
      'intent': 'onAccent',
      'lightnessRange': [0.88, 0.98],
      'name': 'accent-foreground'
    },
    {
      'chromaRange':    [0.18, 0.30],
      'hueOffset':      25,
      'intent': 'critical',
      'lightnessRange': [0.42, 0.58],
      'name': 'destructive',
      'required': true
    },
    {
      'chromaRange':    [0, 0.02],
      'derivedFrom':    'muted',
      'intent': 'muted',
      'lightnessRange': [0.20, 0.30],
      'name': 'border'
    },
    {
      'chromaRange':    [0, 0.02],
      'derivedFrom':    'muted',
      'intent': 'muted',
      'lightnessRange': [0.20, 0.30],
      'name': 'input'
    },
    {
      'derivedFrom':    'primary',
      'intent': 'muted',
      'lightnessRange': [0.60, 0.76],
      'name': 'ring'
    },
    // ── Sidebar chrome ───────────────────────────────────────────────────────
    {
      'derivedFrom':    'background',
      'intent': 'background',
      'lightnessRange': [0.05, 0.12],
      'name': 'sidebar-background'
    },
    {
      'derivedFrom':    'foreground',
      'intent': 'text',
      'lightnessRange': [0.88, 0.98],
      'name': 'sidebar-foreground'
    },
    {
      'derivedFrom':    'primary',
      'intent': 'accent',
      'name': 'sidebar-primary'
    },
    {
      'derivedFrom':    'primary-foreground',
      'intent': 'onAccent',
      'name': 'sidebar-primary-foreground'
    },
    {
      'derivedFrom':    'accent',
      'intent': 'accent',
      'name': 'sidebar-accent'
    },
    {
      'derivedFrom':    'accent-foreground',
      'intent': 'onAccent',
      'name': 'sidebar-accent-foreground'
    },
    {
      'derivedFrom':    'border',
      'intent': 'muted',
      'name': 'sidebar-border'
    },
    {
      'derivedFrom':    'ring',
      'intent': 'muted',
      'name': 'sidebar-ring'
    },
    // ── Tier depth: poison (red-orange, hueOffset 25) ────────────────────────
    {
      'chromaRange': [0.18, 0.30],
      'hueOffset':   25,
      'intent': 'critical',
      'name': 'tier-poison-strong',
      'required': true
    },
    {
      'derivedFrom':    'tier-poison-strong',
      'intent': 'critical',
      'lightnessRange': [0.50, 0.62],
      'name': 'tier-poison-base'
    },
    {
      'chromaRange':    [0.08, 0.14],
      'derivedFrom':    'tier-poison-strong',
      'intent': 'critical',
      'lightnessRange': [0.38, 0.50],
      'name': 'tier-poison-muted'
    },
    {
      'chromaRange':    [0.02, 0.06],
      'derivedFrom':    'tier-poison-strong',
      'intent': 'critical',
      'lightnessRange': [0.20, 0.32],
      'name': 'tier-poison-faint'
    },
    // ── Tier depth: scale (green, hueOffset 145) ─────────────────────────────
    {
      'chromaRange': [0.16, 0.26],
      'hueOffset':   145,
      'intent': 'positive',
      'name': 'tier-scale-strong',
      'required': true
    },
    {
      'derivedFrom':    'tier-scale-strong',
      'intent': 'positive',
      'lightnessRange': [0.50, 0.62],
      'name': 'tier-scale-base'
    },
    {
      'chromaRange':    [0.08, 0.14],
      'derivedFrom':    'tier-scale-strong',
      'intent': 'positive',
      'lightnessRange': [0.38, 0.50],
      'name': 'tier-scale-muted'
    },
    {
      'chromaRange':    [0.02, 0.06],
      'derivedFrom':    'tier-scale-strong',
      'intent': 'positive',
      'lightnessRange': [0.20, 0.32],
      'name': 'tier-scale-faint'
    },
    // ── Tier depth: uncertain (amber/yellow, hueOffset 60) ───────────────────
    {
      'chromaRange': [0.12, 0.22],
      'hueOffset':   60,
      'intent': 'muted',
      'name': 'tier-uncertain-strong',
      'required': true
    },
    {
      'derivedFrom':    'tier-uncertain-strong',
      'intent': 'muted',
      'lightnessRange': [0.50, 0.62],
      'name': 'tier-uncertain-base'
    },
    {
      'chromaRange':    [0.06, 0.12],
      'derivedFrom':    'tier-uncertain-strong',
      'intent': 'muted',
      'lightnessRange': [0.38, 0.50],
      'name': 'tier-uncertain-muted'
    },
    {
      'chromaRange':    [0.02, 0.05],
      'derivedFrom':    'tier-uncertain-strong',
      'intent': 'muted',
      'lightnessRange': [0.20, 0.32],
      'name': 'tier-uncertain-faint'
    },
    // ── Tier depth: watchlist (purple, hueOffset 270) ────────────────────────
    {
      'chromaRange': [0.10, 0.20],
      'hueOffset':   270,
      'intent': 'muted',
      'name': 'tier-watchlist-strong',
      'required': true
    },
    {
      'derivedFrom':    'tier-watchlist-strong',
      'intent': 'muted',
      'lightnessRange': [0.50, 0.62],
      'name': 'tier-watchlist-base'
    },
    {
      'chromaRange':    [0.06, 0.12],
      'derivedFrom':    'tier-watchlist-strong',
      'intent': 'muted',
      'lightnessRange': [0.38, 0.50],
      'name': 'tier-watchlist-muted'
    },
    {
      'chromaRange':    [0.02, 0.05],
      'derivedFrom':    'tier-watchlist-strong',
      'intent': 'muted',
      'lightnessRange': [0.20, 0.32],
      'name': 'tier-watchlist-faint'
    },
    // ── Chart categorical (5 roles, evenly spaced hue) ───────────────────────
    {
      'chromaRange': [0.14, 0.24],
      'intent': 'accent',
      'name': 'chart-1',
      'required': true
    },
    {
      'derivedFrom': 'chart-1',
      'hueOffset':   72,
      'intent': 'accent',
      'name': 'chart-2'
    },
    {
      'derivedFrom': 'chart-1',
      'hueOffset':   144,
      'intent': 'accent',
      'name': 'chart-3'
    },
    {
      'derivedFrom': 'chart-1',
      'hueOffset':   216,
      'intent': 'accent',
      'name': 'chart-4'
    },
    {
      'derivedFrom': 'chart-1',
      'hueOffset':   288,
      'intent': 'accent',
      'name': 'chart-5'
    },
    // ── Map + heat ramps ─────────────────────────────────────────────────────
    {
      'chromaRange':    [0.02, 0.08],
      'derivedFrom':    'background',
      'hueOffset':      220,
      'intent': 'background',
      'lightnessRange': [0.06, 0.12],
      'name': 'map-ocean'
    },
    {
      'chromaRange':    [0.01, 0.04],
      'derivedFrom':    'background',
      'intent': 'background',
      'lightnessRange': [0.10, 0.16],
      'name': 'map-land'
    },
    {
      'derivedFrom':    'border',
      'intent': 'muted',
      'lightnessRange': [0.22, 0.32],
      'name': 'map-land-line'
    },
    {
      'chromaRange':    [0.14, 0.24],
      'derivedFrom':    'primary',
      'hueOffset':      185,
      'intent': 'accent',
      'lightnessRange': [0.65, 0.80],
      'name': 'map-drilldown-scope'
    },
    {
      'chromaRange':    [0.12, 0.22],
      'derivedFrom':    'primary',
      'hueOffset':      195,
      'intent': 'accent',
      'lightnessRange': [0.60, 0.76],
      'name': 'map-trips'
    },
    {
      'chromaRange':    [0.06, 0.12],
      'derivedFrom':    'tier-scale-strong',
      'intent': 'positive',
      'lightnessRange': [0.28, 0.38],
      'name': 'heat-scale-0'
    },
    {
      'chromaRange':    [0.12, 0.20],
      'derivedFrom':    'tier-scale-strong',
      'intent': 'positive',
      'lightnessRange': [0.48, 0.58],
      'name': 'heat-scale-1'
    },
    {
      'chromaRange':    [0.16, 0.26],
      'derivedFrom':    'tier-scale-strong',
      'intent': 'positive',
      'lightnessRange': [0.70, 0.85],
      'name': 'heat-scale-2'
    },
    {
      'chromaRange':    [0.08, 0.16],
      'derivedFrom':    'tier-poison-strong',
      'intent': 'critical',
      'lightnessRange': [0.28, 0.38],
      'name': 'heat-poison-0'
    },
    {
      'chromaRange':    [0.14, 0.24],
      'derivedFrom':    'tier-poison-strong',
      'intent': 'critical',
      'lightnessRange': [0.48, 0.58],
      'name': 'heat-poison-1'
    },
    {
      'chromaRange':    [0.18, 0.30],
      'derivedFrom':    'tier-poison-strong',
      'intent': 'critical',
      'lightnessRange': [0.70, 0.85],
      'name': 'heat-poison-2'
    }
  ]
};
