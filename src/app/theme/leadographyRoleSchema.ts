import type { RoleSchemaInterfaceType } from './iridis/core/src/types/index.ts';

export const leadographyRoleSchema: RoleSchemaInterfaceType = {
  'contrastPairs': [
    // ── Chrome text pairs (F-U-6: AAA/7:1 everywhere, not just AA) ───────────
    { 'algorithm': 'wcag21', 'background': 'background',         'foreground': 'foreground',           'minRatio': 7.0 },
    { 'algorithm': 'wcag21', 'background': 'primary',            'foreground': 'primary-foreground',   'minRatio': 7.0 },
    { 'algorithm': 'wcag21', 'background': 'secondary',          'foreground': 'secondary-foreground', 'minRatio': 7.0 },
    { 'algorithm': 'wcag21', 'background': 'accent',             'foreground': 'accent-foreground',    'minRatio': 7.0 },
    { 'algorithm': 'wcag21', 'background': 'card',               'foreground': 'card-foreground',      'minRatio': 7.0 },
    { 'algorithm': 'wcag21', 'background': 'popover',            'foreground': 'popover-foreground',   'minRatio': 7.0 },
    { 'algorithm': 'wcag21', 'background': 'sidebar-background', 'foreground': 'sidebar-foreground',   'minRatio': 7.0 },
    // muted/faint text renders on any of the three chrome surfaces (main
    // background, card/popover-level surface, and the raised/elevated
    // surface) — declared background-first since it's always the more
    // extreme endpoint of the surface family in both framings, which keeps
    // EnforceContrast's sequential nudging safe by ordering the broadest
    // surface pair first.
    { 'algorithm': 'wcag21', 'background': 'background',     'foreground': 'muted-foreground', 'minRatio': 7.0 },
    { 'algorithm': 'wcag21', 'background': 'surface',        'foreground': 'muted-foreground', 'minRatio': 7.0 },
    { 'algorithm': 'wcag21', 'background': 'surface-raised', 'foreground': 'muted-foreground', 'minRatio': 7.0 },
    { 'algorithm': 'wcag21', 'background': 'background',     'foreground': 'foreground-faint', 'minRatio': 7.0 },
    { 'algorithm': 'wcag21', 'background': 'surface',        'foreground': 'foreground-faint', 'minRatio': 7.0 },
    { 'algorithm': 'wcag21', 'background': 'surface-raised', 'foreground': 'foreground-faint', 'minRatio': 7.0 },
    // ToastHost renders its full-strength message text directly on
    // `surface-raised` (every severity shares one uniform surface/text base,
    // with severity confined to a non-text left accent border) — this is
    // the pair the guarantee relies on.
    { 'algorithm': 'wcag21', 'background': 'surface-raised', 'foreground': 'foreground',        'minRatio': 7.0 },
    // `primary` also renders as inline/hover text (AnomalyPanel, TripsToggle,
    // BottomTabBar active tab), not just as a filled button background.
    { 'algorithm': 'wcag21', 'background': 'background', 'foreground': 'primary', 'minRatio': 7.0 },
    // ── Severity/tier text pairs (badges, alert rows, legend labels) ─────────
    { 'algorithm': 'wcag21', 'background': 'background', 'foreground': 'tier-poison',        'minRatio': 7.0 },
    { 'algorithm': 'wcag21', 'background': 'surface',    'foreground': 'tier-poison',        'minRatio': 7.0 },
    { 'algorithm': 'wcag21', 'background': 'background', 'foreground': 'tier-scale',         'minRatio': 7.0 },
    { 'algorithm': 'wcag21', 'background': 'surface',    'foreground': 'tier-scale',         'minRatio': 7.0 },
    { 'algorithm': 'wcag21', 'background': 'background', 'foreground': 'tier-uncertain',     'minRatio': 7.0 },
    { 'algorithm': 'wcag21', 'background': 'surface',    'foreground': 'tier-uncertain',     'minRatio': 7.0 },
    { 'algorithm': 'wcag21', 'background': 'background', 'foreground': 'tier-watchlist',     'minRatio': 7.0 },
    { 'algorithm': 'wcag21', 'background': 'surface',    'foreground': 'tier-watchlist',     'minRatio': 7.0 },
    { 'algorithm': 'wcag21', 'background': 'background', 'foreground': 'severity-critical', 'minRatio': 7.0 },
    { 'algorithm': 'wcag21', 'background': 'surface',    'foreground': 'severity-critical', 'minRatio': 7.0 },
    // Tailwind's `--color-destructive` theme token aliases `--severity-critical`
    // (src/app/styles/index.css) so every destructive button/badge surface is
    // this exact role, not the schema's separate `destructive` role (that one
    // only backs MyrmSprite's decorative iris gradient, never text) — the
    // pair is declared against the role that is actually the rendered
    // background, and ordered after severity-critical's own pairs above so
    // it nudges against severity-critical's final resolved value.
    { 'algorithm': 'wcag21', 'background': 'severity-critical', 'foreground': 'destructive-foreground', 'minRatio': 7.0 },
    // Geohash-LOD cell count labels render as TextLayer glyphs directly on
    // the map-geohash-coarse/map-geohash-fine badge fills (LeadoLayerFactory
    // .geohashLodOverlayLayers) — a dedicated label role (not the chrome `foreground`)
    // so nudging it to clear these two badge fills can never perturb the
    // app-wide text/background guarantee declared above. Both badge fills
    // sit at a deliberately mid lightness (accent chips, not near-black/
    // near-white surfaces) so no single flat text color can reach 7:1
    // against them — same physical constraint as the chart-mark pairs below,
    // so this pair uses the same UI-component floor (3:1), not the text floor.
    { 'algorithm': 'wcag21', 'background': 'map-geohash-coarse', 'foreground': 'geohash-lod-label', 'minRatio': 3.0 },
    { 'algorithm': 'wcag21', 'background': 'map-geohash-fine',   'foreground': 'geohash-lod-label', 'minRatio': 3.0 },
    { 'algorithm': 'wcag21', 'background': 'background', 'foreground': 'severity-high',      'minRatio': 7.0 },
    { 'algorithm': 'wcag21', 'background': 'surface',    'foreground': 'severity-high',      'minRatio': 7.0 },
    { 'algorithm': 'wcag21', 'background': 'background', 'foreground': 'severity-medium',   'minRatio': 7.0 },
    { 'algorithm': 'wcag21', 'background': 'surface',    'foreground': 'severity-medium',   'minRatio': 7.0 },
    // Chart marks are graphical fills, not text glyphs — kept at the
    // UI-component floor (3:1), not the text floor.
    { 'algorithm': 'wcag21', 'background': 'background', 'foreground': 'chart-1', 'minRatio': 3.0 },
    { 'algorithm': 'wcag21', 'background': 'background', 'foreground': 'chart-2', 'minRatio': 3.0 },
    { 'algorithm': 'wcag21', 'background': 'background', 'foreground': 'chart-3', 'minRatio': 3.0 },
    { 'algorithm': 'wcag21', 'background': 'background', 'foreground': 'chart-4', 'minRatio': 3.0 },
    { 'algorithm': 'wcag21', 'background': 'background', 'foreground': 'chart-5', 'minRatio': 3.0 }
  ],
  'description': 'Full role taxonomy for Leadography: shadcn chrome tokens, tier depth, chart categorical, and map/heat ramps.',
  'name': 'leadography',
  'roles': [
    // ── Chrome: shadcn token names ───────────────────────────────────────────
    {
      'chromaRange':    [0, 0.02],
      'intent': 'background',
      'lightnessRange': [0.15, 0.19],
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
      'lightnessRange': [0.19, 0.23],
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
      'lightnessRange': [0.20, 0.24],
      'name': 'popover'
    },
    {
      'derivedFrom':    'foreground',
      'intent': 'text',
      'lightnessRange': [0.88, 0.98],
      'name': 'popover-foreground'
    },
    {
      // F-U-6: brighter and less saturated than before. WCAG contrast has a
      // hard mathematical ceiling set by the BACKGROUND's own luminance — a
      // mid-lightness, highly saturated accent caps out well below 7:1 for
      // ANY foreground color (even pure black), regardless of how far
      // EnforceContrast nudges primary-foreground. Pushing primary toward
      // the bright end (and trimming peak chroma) keeps it a real accent
      // hue while guaranteeing near-black primary-foreground text can
      // actually reach AAA against it.
      'chromaRange':    [0.08, 0.14],
      'intent': 'accent',
      'lightnessRange': [0.72, 0.84],
      'name': 'primary',
      'required': true
    },
    {
      // Explicit near-neutral chroma (not inherited from primary's own
      // high-saturation chromaRange): a highly chromatic color pinned to a
      // very low (or, mirrored, very high) lightness hits sRGB gamut limits
      // that cap achievable contrast well below 7:1 no matter how far
      // EnforceContrast nudges L — onAccent text needs to be near-black/
      // near-white, not a saturated version of the accent hue.
      'chromaRange':    [0, 0.02],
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
      'lightnessRange': [0.23, 0.29],
      'name': 'muted',
      'required': true
    },
    {
      'derivedFrom':    'muted',
      'intent': 'muted',
      'lightnessRange': [0.70, 0.80],
      'name': 'muted-foreground'
    },
    {
      // F-U-6: same reasoning as primary's, mirrored — a mid-lightness
      // accent caps achievable contrast for near-white text well below
      // 7:1 regardless of nudging, so accent moves toward the dark end
      // (and trims peak chroma) to guarantee accent-foreground can
      // actually reach AAA against it.
      'chromaRange':    [0.08, 0.14],
      'intent': 'accent',
      'lightnessRange': [0.16, 0.26],
      'name': 'accent',
      'required': true
    },
    {
      // See primary-foreground's comment: near-neutral chroma so the L-only
      // contrast nudge isn't gamut-capped by accent's own high saturation.
      'chromaRange':    [0, 0.02],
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
      // Text rendered on `severity-critical` (the role Tailwind's
      // `--color-destructive` actually aliases — see the contrastPairs
      // comment above), not on `destructive` itself. Near-black chroma/
      // lightness so the L-only contrast nudge isn't gamut-capped, same
      // reasoning as primary-foreground/accent-foreground.
      'chromaRange':    [0, 0.02],
      'derivedFrom':    'severity-critical',
      'intent': 'onAccent',
      'lightnessRange': [0.04, 0.16],
      'name': 'destructive-foreground'
    },
    {
      'chromaRange':    [0, 0.02],
      'derivedFrom':    'muted',
      'intent': 'muted',
      'lightnessRange': [0.30, 0.36],
      'name': 'border'
    },
    {
      'chromaRange':    [0, 0.02],
      'derivedFrom':    'muted',
      'intent': 'muted',
      'lightnessRange': [0.30, 0.36],
      'name': 'input'
    },
    {
      'derivedFrom':    'primary',
      'intent': 'muted',
      'lightnessRange': [0.60, 0.76],
      'name': 'ring'
    },
    // ── Surface/text depth aliases ───────────────────────────────────────────
    // These names match the app's pre-existing static CSS custom properties
    // (src/app/styles/index.css's :root block) exactly, so the runtime
    // palette-derivation pipeline overrides the same tokens every component
    // already consumes, instead of writing to a parallel, unread set of names.
    {
      'derivedFrom':    'background',
      'intent': 'background',
      'lightnessRange': [0.20, 0.24],
      'name': 'surface'
    },
    {
      'derivedFrom':    'background',
      'intent': 'background',
      'lightnessRange': [0.24, 0.28],
      'name': 'surface-raised'
    },
    {
      'derivedFrom':    'border',
      'intent': 'muted',
      'lightnessRange': [0.26, 0.30],
      'name': 'border-subtle'
    },
    {
      'derivedFrom': 'muted-foreground',
      'intent': 'muted',
      'name': 'foreground-muted'
    },
    {
      'derivedFrom':    'foreground',
      'intent': 'text',
      'lightnessRange': [0.57, 0.67],
      'name': 'foreground-faint'
    },
    {
      'chromaRange':    [0.06, 0.16],
      'derivedFrom':    'primary',
      'intent': 'accent',
      'lightnessRange': [0.48, 0.58],
      'name': 'primary-dim'
    },
    // ── Sidebar chrome ───────────────────────────────────────────────────────
    {
      'derivedFrom':    'background',
      'intent': 'background',
      'lightnessRange': [0.14, 0.18],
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
      // F-U-6: explicit, lower chroma than -strong's own — full saturation
      // pinned at this lightness can gamut-cap achievable AAA text contrast
      // (same reasoning as primary-foreground/accent-foreground above).
      'chromaRange':    [0.05, 0.10],
      'derivedFrom':    'tier-poison-strong',
      'intent': 'critical',
      'lightnessRange': [0.63, 0.73],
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
    {
      'derivedFrom': 'tier-poison-base',
      'intent': 'critical',
      'name': 'tier-poison'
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
      // See tier-poison-base's comment.
      'chromaRange':    [0.05, 0.10],
      'derivedFrom':    'tier-scale-strong',
      'intent': 'positive',
      'lightnessRange': [0.63, 0.73],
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
    {
      'derivedFrom': 'tier-scale-base',
      'intent': 'positive',
      'name': 'tier-scale'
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
      // See tier-poison-base's comment.
      'chromaRange':    [0.05, 0.10],
      'derivedFrom':    'tier-uncertain-strong',
      'intent': 'muted',
      'lightnessRange': [0.63, 0.73],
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
    {
      'derivedFrom': 'tier-uncertain-base',
      'intent': 'muted',
      'name': 'tier-uncertain'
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
      // See tier-poison-base's comment.
      'chromaRange':    [0.05, 0.10],
      'derivedFrom':    'tier-watchlist-strong',
      'intent': 'muted',
      'lightnessRange': [0.63, 0.73],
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
    {
      'derivedFrom': 'tier-watchlist-base',
      'intent': 'muted',
      'name': 'tier-watchlist'
    },
    // ── Severity aliases (Data Gaps / anomaly badges) ────────────────────────
    // Mirror the app's pre-existing static --severity-* tokens 1:1 onto the
    // tier-family colors they were always numerically identical to.
    {
      'derivedFrom': 'tier-poison',
      'intent': 'critical',
      'name': 'severity-critical'
    },
    {
      'derivedFrom': 'tier-uncertain',
      'intent': 'muted',
      'name': 'severity-high'
    },
    {
      'derivedFrom': 'tier-watchlist',
      'intent': 'muted',
      'name': 'severity-medium'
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
    {
      'derivedFrom': 'chart-1',
      'hueOffset':   36,
      'intent': 'accent',
      'name': 'chart-6'
    },
    {
      'derivedFrom': 'chart-1',
      'hueOffset':   324,
      'intent': 'accent',
      'name': 'chart-7'
    },
    // ── Map + heat ramps ─────────────────────────────────────────────────────
    {
      'chromaRange':    [0.02, 0.06],
      'derivedFrom':    'background',
      'hueOffset':      235,
      'intent': 'background',
      'lightnessRange': [0.42, 0.52],
      'name': 'map-density'
    },
    {
      'chromaRange':    [0.08, 0.12],
      'derivedFrom':    'background',
      'hueOffset':      220,
      'intent': 'background',
      'lightnessRange': [0.28, 0.34],
      'name': 'map-ocean'
    },
    {
      'chromaRange':    [0.07, 0.11],
      'derivedFrom':    'background',
      'intent': 'background',
      'lightnessRange': [0.40, 0.48],
      'name': 'map-land'
    },
    {
      'derivedFrom':    'border',
      'intent': 'muted',
      'lightnessRange': [0.40, 0.46],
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
      'chromaRange':    [0.14, 0.22],
      'derivedFrom':    'primary',
      'hueOffset':      50,
      'intent': 'accent',
      'lightnessRange': [0.45, 0.58],
      'name': 'map-geohash-coarse'
    },
    {
      'chromaRange':    [0.08, 0.16],
      'derivedFrom':    'primary',
      'hueOffset':      300,
      'intent': 'accent',
      'lightnessRange': [0.62, 0.76],
      'name': 'map-geohash-fine'
    },
    {
      // Count-label text drawn on top of both geohash-LOD badge fills
      // (map-geohash-coarse and map-geohash-fine). Near-black chroma/
      // lightness so the L-only contrast nudge isn't gamut-capped, same
      // shape as destructive-foreground/primary-foreground — but paired at
      // the 3:1 UI-component floor (see contrastPairs above), since both
      // badge fills are mid-lightness accent chips no single flat text
      // color can clear 7:1 against.
      'chromaRange':    [0, 0.02],
      'derivedFrom':    'map-geohash-coarse',
      'intent': 'onAccent',
      'lightnessRange': [0.04, 0.16],
      'name': 'geohash-lod-label'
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
