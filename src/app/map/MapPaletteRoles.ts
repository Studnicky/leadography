/**
 * MapPaletteRoles — the map-specific palette roles (ocean/land/land-line)
 * with their fallback colors, shared by the deck-rendered 3D globe basemap
 * (`LeadoLayerFactory`) and the MapLibre 2D basemap recolor (`BasemapStyleTheme`)
 * so both surfaces read as the same theme instead of drifting apart.
 *
 * F-U-6: fallbacks matched to the brightened map-ocean/map-land/map-land-line
 * lightnessRanges in leadographyRoleSchema.ts — the pre-palette-resolution
 * placeholder reads as the same "not near-black" basemap in both renderers.
 *
 * @module
 */

import type { Color } from '@deck.gl/core';

import type { PaletteArtifactType } from '../theme/paletteTypes.js';

type RgbaType = PaletteArtifactType['rgba'];

const FALLBACK: Record<
  'background' | 'density' | 'drilldownScope' | 'foreground' | 'foregroundMuted' | 'geohashCoarse' | 'geohashFine' | 'geohashLabel' | 'land' | 'landLine' | 'ocean' | 'trips',
  Color
> = {
  'background': [18, 22, 28, 255],
  'density': [140, 160, 180, 210],
  'drilldownScope': [0, 220, 255, 200],
  'foreground': [230, 234, 240, 255],
  'foregroundMuted': [160, 168, 180, 220],
  'geohashCoarse': [230, 170, 40, 210],
  'geohashFine': [190, 120, 230, 190],
  // Near-black — matches geohash-lod-label's schema role, legible against
  // both the amber (map-geohash-coarse) and purple (map-geohash-fine) badge
  // fallback fills above, guaranteed at resolution time by the two
  // map-geohash-coarse/map-geohash-fine contrastPairs in leadographyRoleSchema.ts.
  'geohashLabel': [10, 10, 10, 255],
  'land': [64, 74, 88, 255],
  'landLine': [104, 116, 134, 180],
  'ocean': [32, 50, 76, 255],
  'trips': [0, 200, 255, 200]
};

export class MapPaletteRoles {
  static background(palette: RgbaType | null): Color { return palette?.['background'] ?? FALLBACK.background; }
  static ocean(palette: RgbaType | null): Color { return palette?.['map-ocean'] ?? FALLBACK.ocean; }
  static density(palette: RgbaType | null): Color { return palette?.['map-density'] ?? FALLBACK.density; }
  static land(palette: RgbaType | null): Color { return palette?.['map-land'] ?? FALLBACK.land; }
  static landLine(palette: RgbaType | null): Color { return palette?.['map-land-line'] ?? FALLBACK.landLine; }
  static trips(palette: RgbaType | null): Color { return palette?.['map-trips'] ?? FALLBACK.trips; }
  static drilldownScope(palette: RgbaType | null): Color { return palette?.['map-drilldown-scope'] ?? FALLBACK.drilldownScope; }
  static geohashCoarse(palette: RgbaType | null): Color { return palette?.['map-geohash-coarse'] ?? FALLBACK.geohashCoarse; }
  static geohashFine(palette: RgbaType | null): Color { return palette?.['map-geohash-fine'] ?? FALLBACK.geohashFine; }
  static geohashLabel(palette: RgbaType | null): Color { return palette?.['geohash-lod-label'] ?? FALLBACK.geohashLabel; }
  static foreground(palette: RgbaType | null): Color { return palette?.['foreground'] ?? FALLBACK.foreground; }
  static foregroundMuted(palette: RgbaType | null): Color { return palette?.['foreground-muted'] ?? FALLBACK.foregroundMuted; }

  static backgroundCss(palette: RgbaType | null): string { const result = MapPaletteRoles.toCss(MapPaletteRoles.background(palette));
    return result; }
  static oceanCss(palette: RgbaType | null): string { const result = MapPaletteRoles.toCss(MapPaletteRoles.ocean(palette));
    return result; }
  static landCss(palette: RgbaType | null): string { const result = MapPaletteRoles.toCss(MapPaletteRoles.land(palette));
    return result; }
  static landLineCss(palette: RgbaType | null): string { const result = MapPaletteRoles.toCss(MapPaletteRoles.landLine(palette));
    return result; }
  static foregroundCss(palette: RgbaType | null): string { const result = MapPaletteRoles.toCss(MapPaletteRoles.foreground(palette));
    return result; }
  static foregroundMutedCss(palette: RgbaType | null): string { const result = MapPaletteRoles.toCss(MapPaletteRoles.foregroundMuted(palette));
    return result; }

  /** `rgba(r, g, b, a)` CSS string from a deck.gl Color tuple (alpha 0-255 → 0-1). */
  private static toCss(c: Color): string {
    const a = (c[3] ?? 255) / 255;
    return `rgba(${c[0]}, ${c[1]}, ${c[2]}, ${a})`;
  }

  /**
   * Hue angle (0-360°) of a deck.gl `Color` tuple, standard RGB→HSL. The
   * shared primitive both `BasemapStyleTheme`'s 2D relief tinting and
   * `LeadoLayerFactory`'s 3D texture tinting build their hue-rotation on —
   * see {@link hueRotateDegTo}.
   */
  static hueDegreesOf(color: Color): number {
    const rf = (color[0] ?? 0) / 255;
    const gf = (color[1] ?? 0) / 255;
    const bf = (color[2] ?? 0) / 255;
    const max = Math.max(rf, gf, bf);
    const min = Math.min(rf, gf, bf);
    const delta = max - min;
    if (delta === 0) { return 0; }
    let h: number;
    if (max === rf) { h = ((gf - bf) / delta) % 6; }
    else if (max === gf) { h = (bf - rf) / delta + 2; }
    else { h = (rf - gf) / delta + 4; }
    h *= 60;
    return h < 0 ? h + 360 : h;
  }

  /**
   * Degrees to rotate a texture/raster whose own characteristic hue is
   * `baselineHueDeg` (empirically measured from that specific asset — see
   * `RELIEF_BASELINE_HUE_DEG` in `BasemapStyleTheme.ts` and
   * `EARTH_TEXTURE_BASELINE_HUE_DEG` in `LeadoLayerFactory.ts` for how each
   * was measured) so it lands on `target`'s hue instead. The one formula
   * both 2D (feeds MapLibre's `raster-hue-rotate` paint property) and 3D
   * (feeds `EarthHueRotateExtension`'s shader uniform) call — same math,
   * same `MapPaletteRoles`-resolved color in, only the rendering mechanism
   * that consumes the resulting degree value differs per medium.
   */
  static hueRotateDegTo(target: Color, baselineHueDeg: number): number {
    const targetHueDeg = MapPaletteRoles.hueDegreesOf(target);
    return ((targetHueDeg - baselineHueDeg) % 360 + 360) % 360;
  }
}
