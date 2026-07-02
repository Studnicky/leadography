/**
 * BasemapStyleTheme — recolors the MapLibre 2D basemap style to the app's
 * resolved palette, and trims it to the roles the app actually needs.
 *
 * OpenFreeMap's `positron` style (keyless, vector-tile, correctly cut at the
 * antimeridian — the real fix for F-U-10's basemap-geometry artifacts) ships
 * ~55 layers for a general-purpose street map: roads, rail, buildings,
 * airports. A lead-traffic weather map only needs land/water/boundary/label
 * shapes for geographic orientation, so every layer not in {@link LAYER_ROLE}
 * is hidden rather than restyled — recoloring 30+ road/rail/building layers
 * to match a data-viz palette would still read as visual noise under the
 * heatmap/node/arc layers this basemap exists to support.
 *
 * @module
 */

import type { Map } from 'maplibre-gl';

import type { PaletteArtifactType } from '../theme/paletteTypes.js';

import { MapPaletteRoles } from './MapPaletteRoles.js';

type RoleType = 'background' | 'boundary' | 'land' | 'ocean' | 'text';
type PaintFn = (map: Map, layerId: string, palette: PaletteArtifactType['rgba'] | null) => void;

// Every OpenFreeMap `positron` layer id this app keeps visible, and which
// palette role recolors it. Anything absent from this map is hidden — see
// module doc.
const LAYER_ROLE: Record<string, RoleType> = {
  'background': 'background',
  'boundary_2': 'boundary',
  'boundary_3': 'boundary',
  'boundary_disputed': 'boundary',
  'label_city': 'text',
  'label_city_capital': 'text',
  'label_country_1': 'text',
  'label_country_2': 'text',
  'label_country_3': 'text',
  'label_other': 'text',
  'label_state': 'text',
  'label_town': 'text',
  'label_village': 'text',
  'landcover_glacier': 'ocean',
  'landcover_ice_shelf': 'ocean',
  'landcover_wood': 'land',
  'landuse_residential': 'land',
  'park': 'land',
  'water': 'ocean',
  'water_name_line_label': 'text',
  'water_name_point_label': 'text',
  'waterway_line_label': 'text'
};

function paintBackground(map: Map, layerId: string, palette: PaletteArtifactType['rgba'] | null): void {
  map.setPaintProperty(layerId, 'background-color', MapPaletteRoles.oceanCss(palette));
}

function paintBoundary(map: Map, layerId: string, palette: PaletteArtifactType['rgba'] | null): void {
  map.setPaintProperty(layerId, 'line-color', MapPaletteRoles.landLineCss(palette));
}

function paintLand(map: Map, layerId: string, palette: PaletteArtifactType['rgba'] | null): void {
  map.setPaintProperty(layerId, 'fill-color', MapPaletteRoles.landCss(palette));
}

function paintOcean(map: Map, layerId: string, palette: PaletteArtifactType['rgba'] | null): void {
  map.setPaintProperty(layerId, 'fill-color', MapPaletteRoles.oceanCss(palette));
}

// Zoom level each retained label layer starts appearing at — noticeably
// closer than positron's own upstream thresholds (near 0 for most of these),
// so the overview zoom this app opens on (~1.2, see LeadoMap's INITIAL_VIEW_STATE)
// shows no labels at all, and labels appear progressively as the user zooms
// in: countries first, then states/capitals, then cities, then towns/villages.
// Water-name layers mirror the land-label tier closest to their visual weight
// (named water bodies read like cities; rivers/waterways read like towns).
const LABEL_MIN_ZOOM: Record<string, number> = {
  'label_city': 6,
  'label_city_capital': 4,
  'label_country_1': 3,
  'label_country_2': 3,
  'label_country_3': 3,
  'label_other': 9,
  'label_state': 4,
  'label_town': 8,
  'label_village': 9,
  'water_name_line_label': 6,
  'water_name_point_label': 4,
  'waterway_line_label': 8
};

// MapLibre style layers cap out at zoom 24 — passing it as the max leaves
// labels visible at every zoom level above their LABEL_MIN_ZOOM floor.
const LABEL_MAX_ZOOM = 24;

function paintText(map: Map, layerId: string, palette: PaletteArtifactType['rgba'] | null): void {
  map.setPaintProperty(layerId, 'text-color', MapPaletteRoles.foregroundCss(palette));
  map.setPaintProperty(layerId, 'text-halo-color', MapPaletteRoles.backgroundCss(palette));
  const minZoom = LABEL_MIN_ZOOM[layerId];
  if (minZoom !== undefined) {
    map.setLayerZoomRange(layerId, minZoom, LABEL_MAX_ZOOM);
  }
}

// Dispatch map over the switch — see <λ TypeScript> standard.
const PAINT_BY_ROLE: Record<RoleType, PaintFn> = {
  'background': paintBackground,
  'boundary': paintBoundary,
  'land': paintLand,
  'ocean': paintOcean,
  'text': paintText
};

export class BasemapStyleTheme {
  /**
   * Hides every basemap layer the app doesn't use, then recolors the rest
   * from `palette`. Idempotent — safe to call on the style's initial `load`
   * and again on every later palette change (F-U-9: the basemap repaints on
   * `SET_THEME` exactly like the rest of the UI).
   */
  static applyToMap(map: Map, palette: PaletteArtifactType['rgba'] | null): void {
    const style = map.getStyle();
    if (style === undefined) { return; }
    for (const layer of style.layers) {
      const role = LAYER_ROLE[layer.id];
      if (role === undefined) {
        map.setLayoutProperty(layer.id, 'visibility', 'none');
        continue;
      }
      map.setLayoutProperty(layer.id, 'visibility', 'visible');
      PAINT_BY_ROLE[role](map, layer.id, palette);
    }
  }
}
