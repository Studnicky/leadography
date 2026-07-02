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
  'background' | 'drilldownScope' | 'foreground' | 'foregroundMuted' | 'land' | 'landLine' | 'ocean' | 'trips',
  Color
> = {
  'background': [18, 22, 28, 255],
  'drilldownScope': [0, 220, 255, 200],
  'foreground': [230, 234, 240, 255],
  'foregroundMuted': [160, 168, 180, 220],
  'land': [64, 74, 88, 255],
  'landLine': [104, 116, 134, 180],
  'ocean': [32, 50, 76, 255],
  'trips': [0, 200, 255, 200]
};

export class MapPaletteRoles {
  static background(palette: RgbaType | null): Color { return palette?.['background'] ?? FALLBACK.background; }
  static ocean(palette: RgbaType | null): Color { return palette?.['map-ocean'] ?? FALLBACK.ocean; }
  static land(palette: RgbaType | null): Color { return palette?.['map-land'] ?? FALLBACK.land; }
  static landLine(palette: RgbaType | null): Color { return palette?.['map-land-line'] ?? FALLBACK.landLine; }
  static trips(palette: RgbaType | null): Color { return palette?.['map-trips'] ?? FALLBACK.trips; }
  static drilldownScope(palette: RgbaType | null): Color { return palette?.['map-drilldown-scope'] ?? FALLBACK.drilldownScope; }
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
}
