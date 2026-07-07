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
 * Terrain/bathymetry relief: `positron` declares a `ne2_shaded` raster source
 * (OpenFreeMap's own hosted copy of Natural Earth II shaded relief) but never
 * wires a layer to it — {@link ensureReliefLayer} adds one after
 * `background`, anchored to the first loaded non-background style layer.
 * `background` itself is fully transparent (`paintBackground` — the shared
 * stage container behind the canvas owns the actual land color as CSS, see
 * that function's doc), so the raster is what's actually visible for land:
 * {@link paintRelief} hue-rotates `ne2_shaded`'s
 * own colors onto the live palette's resolved land hue (measured baseline
 * documented at {@link RELIEF_BASELINE_HUE_DEG}) rather than desaturating it
 * to neutral gray, so the shading reads as darker/lighter *shades of the
 * palette's own land color*, not an unrelated gray texture laid over it.
 * `water`'s fill sits above the same raster and is intentionally translucent
 * ({@link paintOcean}) so it shows through as depth-like variation within the
 * ocean color — real, sampled-from-the-source shading (confirmed by
 * inspecting actual open-ocean tiles far from any coastline: measurable,
 * non-flat per-pixel variation), consistent with Natural Earth's own
 * documentation that this raster includes stylized bathymetric tinting. It
 * is NOT measured depth data (no GEBCO/ETOPO-grade bathymetry source was
 * found that's as readily available/public-domain as `ne2_shaded` — if true
 * depth contours are wanted later, that's a separate, larger sourcing
 * decision, not something to fake here.
 *
 * This was evaluated against switching to Protomaps PMTiles +
 * `@protomaps/basemaps` (worldmonitor.app's approach) and rejected for this
 * app: Protomaps' planet-scale PMTiles needs self-hosting (worldmonitor
 * serves theirs from their own Cloudflare R2 bucket) or a keyed hosted API,
 * neither of which this keyless, GitHub-Pages-deployed app currently has
 * infrastructure for, and `@protomaps/basemaps`' theme builder targets
 * Protomaps' own vector schema, not OpenFreeMap's — it can't be pointed at
 * the tiles this app already uses. OpenFreeMap's own `positron` source
 * already carries the detail the "toy map" complaint was about (real admin
 * boundaries, a real label hierarchy, and now iridis-tinted relief/bathymetry
 * texture); the fix was surfacing and recoloring it, not sourcing new tiles.
 *
 * 3D globe parity: `LeadoLayerFactory.basemap()` (the `_GlobeView` backdrop)
 * shares the same color source (`MapPaletteRoles.land/ocean`), so land/ocean
 * hues match this file's 2D output, AND shares this file's hue-rotation
 * formula (`MapPaletteRoles.hueRotateDegTo`, factored out of this file so
 * both call the same one) for tinting its own basemap texture toward the
 * live palette's land hue — see `LeadoLayerFactory.basemap`'s doc and
 * `EarthHueRotateExtension` for how a deck.gl `LayerExtension` reproduces
 * `raster-hue-rotate`'s HSL rotation for `BitmapLayer`, which has no native
 * equivalent paint property. `ne2_shaded`'s specific raster *asset* still
 * does not transfer to 3D — it's a set of pre-rendered Web Mercator tiles,
 * and deck.gl's `_GlobeView` has no correct way to project a Mercator image
 * onto a sphere at world-zoom — so the 3D globe uses a different asset (a
 * whole-world equirectangular composite, which globe projection *can*
 * texture correctly) tinted by the same shared formula, not a reuse of this
 * file's Mercator-tiled raster.
 *
 * @module
 */

import type { PaletteArtifactType } from '../theme/paletteTypes.js';

import { MapPaletteRoles } from './MapPaletteRoles.js';

type RoleType = 'background' | 'boundary' | 'land' | 'ocean' | 'relief' | 'text';
type BasemapStyleLayerType = {
  readonly 'id': string;
};
type BasemapStyleType = {
  readonly 'layers': readonly BasemapStyleLayerType[];
};
type ReliefLayerType = {
  readonly 'id': typeof RELIEF_LAYER_ID;
  readonly 'paint': {
    readonly 'raster-brightness-max': typeof RELIEF_BRIGHTNESS_MAX;
    readonly 'raster-brightness-min': typeof RELIEF_BRIGHTNESS_MIN;
    readonly 'raster-opacity': typeof RELIEF_OPACITY;
    readonly 'raster-saturation': typeof RELIEF_SATURATION;
  };
  readonly 'source': typeof RELIEF_SOURCE_ID;
  readonly 'type': 'raster';
};
export type BasemapStyleMapType = {
  readonly 'addLayer': (layer: ReliefLayerType, beforeId?: string) => void;
  readonly 'getLayer': (layerId: string) => unknown;
  readonly 'getSource': (sourceId: string) => unknown;
  readonly 'getStyle': () => BasemapStyleType | undefined;
  readonly 'setLayerZoomRange': (layerId: string, minZoom: number, maxZoom: number) => void;
  readonly 'setLayoutProperty': (layerId: string, propertyName: string, value: unknown) => void;
  readonly 'setPaintProperty': (layerId: string, propertyName: string, value: unknown) => void;
};
type PaintFn = (map: BasemapStyleMapType, layerId: string, palette: PaletteArtifactType['rgba'] | null) => void;

// OpenFreeMap's own source id/URL for Natural Earth II shaded relief —
// declared in every `positron` style fetch but unused by any of its 55
// layers (verified against the live style JSON). Public-domain data, already
// hosted by OpenFreeMap alongside the vector tiles this app already depends
// on, so wiring a layer to it costs nothing new: no dependency, no hosting,
// no license question.
const RELIEF_SOURCE_ID = 'ne2_shaded';
const RELIEF_LAYER_ID = 'relief_shaded';

// Low enough that the raster reads as texture modulating the land/ocean
// palette colors underneath and above it, not as its own visible layer —
// see the module doc's paint-order explanation. Raised slightly from the
// first pass (0.35) now that the raster is hue-rotated onto the palette
// instead of desaturated to neutral gray — it no longer needs as much
// suppression to avoid reading as an unrelated gray wash.
const RELIEF_OPACITY = 0.45;

// Water's own fill sits above the relief layer — see module doc. Fully
// opaque would hide the raster's ocean-floor shading entirely; this low a
// translucency keeps the ocean reading as one flat color.
const OCEAN_FILL_OPACITY = 0.9;

// Partial, not full (-1), desaturation: fully gray-scaling the raster (the
// first pass) throws away the chroma `RELIEF_HUE_ROTATE_DEG` needs to rotate
// — a fully achromatic pixel has no hue for `raster-hue-rotate` to shift, so
// it stayed neutral gray regardless of the palette. Leaving ~45% of the
// source's own saturation keeps enough chroma for the rotation to actually
// land on the palette's hue, while still muting `ne2_shaded`'s own natural
// greens/tans enough that they don't visibly fight the data-viz layers.
const RELIEF_SATURATION = -0.55;

// Compresses the raster's own brightness range before it's composited.
// Sampling real `ne2_shaded` tiles (Rockies z5, Himalaya z6 — see below)
// showed it's a very high-key image (avg lightness ~0.76, peaks near-white)
// with the real relief detail sitting in the shadows — pulling the ceiling down
// and the floor up keeps the near-white plains from bleaching out the hue
// tint entirely while keeping the mountain shadows from going fully black.
const RELIEF_BRIGHTNESS_MIN = 0.08;
const RELIEF_BRIGHTNESS_MAX = 0.92;

// `ne2_shaded`'s own characteristic hue, measured empirically: sampled two
// real tiles (z5 over the Rockies, z6 over the Himalaya — both genuine
// high-relief terrain, not near-white plains where hue is unstable/noisy)
// at every 4th pixel, converted to HSL, and took the circular mean of hue
// over pixels with real saturation (>0.05) and non-extreme lightness
// (0.1-0.95) to exclude the near-white noise. Both tiles landed within 2.5°
// of each other (~57°, ~59°) — a warm khaki/tan, consistent with Natural
// Earth's own "shaded relief" colorway. `raster-hue-rotate` rotates every
// pixel's hue by the same fixed amount, so this baseline is what makes
// {@link reliefHueRotateDeg} an actual rotation TO the palette's land hue,
// not a guess.
const RELIEF_BASELINE_HUE_DEG = 57;

/** How far to rotate `ne2_shaded`'s own hue so it lands on the live palette's resolved land hue — the shared `MapPaletteRoles.hueRotateDegTo` formula, see its doc. */
function reliefHueRotateDeg(palette: PaletteArtifactType['rgba'] | null): number {
  const result = MapPaletteRoles.hueRotateDegTo(MapPaletteRoles.land(palette), RELIEF_BASELINE_HUE_DEG);
  return result;
}

/** Adds the relief raster layer once after `background` when the loaded style has the `ne2_shaded` source and the relief layer is not already present. */
function ensureReliefLayer(map: BasemapStyleMapType): void {
  if (map.getLayer(RELIEF_LAYER_ID) !== undefined) { return; }
  if (map.getSource(RELIEF_SOURCE_ID) === undefined) { return; }
  const style = map.getStyle();
  const anchor = style?.layers.find((layer) => {
    return layer.id !== 'background' && layer.id !== RELIEF_LAYER_ID;
  })?.id ?? undefined;
  map.addLayer(
    {
      'id': RELIEF_LAYER_ID,
      'paint': {
        'raster-brightness-max': RELIEF_BRIGHTNESS_MAX,
        'raster-brightness-min': RELIEF_BRIGHTNESS_MIN,
        'raster-opacity': RELIEF_OPACITY,
        'raster-saturation': RELIEF_SATURATION
      },
      'source': RELIEF_SOURCE_ID,
      'type': 'raster'
    },
    anchor
  );
}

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
  'landcover_glacier': 'land',
  'landcover_ice_shelf': 'land',
  'landcover_wood': 'land',
  'landuse_residential': 'land',
  'park': 'land',
  'relief_shaded': 'relief',
  'water': 'ocean',
  'water_name_line_label': 'text',
  'water_name_point_label': 'text',
  'waterway_line_label': 'text'
};

// Transparent rather than JS-painted: the shared stage container behind the
// map canvas (`MapLibreCanvas.tsx`'s `CONTAINER_STYLE`) owns `--map-land`
// directly via CSS, and shows through here. One direct CSS binding instead
// of a color computed in JS and threaded through palette resolution/stamping
// into a WebGL paint call removes the entire class of desync bug that path
// was prone to (stale cssVars, palette nulling on mode switch, etc.).
function paintBackground(map: BasemapStyleMapType, layerId: string): void {
  map.setPaintProperty(layerId, 'background-opacity', 0);
}

// positron's own `boundary_2` (country) fades from 40% opacity at zoom 0 to
// 100% only by zoom 4, and every tier's `line-width` doesn't reach 1px until
// zoom 3+ — at this app's ~1.2 opening zoom (LeadoMap's INITIAL_VIEW_STATE),
// borders are present in the data but read as barely-there hairlines. Forcing
// a flat width/full opacity here (recoloring already overrides line-color)
// makes them read as real topology at every zoom instead of only once
// zoomed in. Country borders render heavier than state/disputed to keep the
// same admin-level hierarchy the upstream style implies via width alone.
const BOUNDARY_LINE_WIDTH: Record<string, number> = {
  'boundary_2': 1.6,
  'boundary_3': 1,
  'boundary_disputed': 1.3
};

function paintBoundary(map: BasemapStyleMapType, layerId: string, palette: PaletteArtifactType['rgba'] | null): void {
  map.setPaintProperty(layerId, 'line-color', MapPaletteRoles.landLineCss(palette));
  map.setPaintProperty(layerId, 'line-opacity', 1);
  const width = BOUNDARY_LINE_WIDTH[layerId];
  if (width !== undefined) {
    map.setPaintProperty(layerId, 'line-width', width);
  }
}

// landcover_ice_shelf/landcover_glacier are the only 'land'-role layers that
// blanket ~100% of a landmass (Greenland, Antarctica — confirmed against
// real OpenFreeMap tile geometry) rather than sparse patches like
// landcover_wood/park/landuse_residential. Left at upstream's own near-opaque
// fill-opacity (ice_shelf 0.7 flat, glacier interpolated 1→0.5 by zoom 8),
// that full-coverage fill paints directly over `relief_shaded` — which
// ensureReliefLayer inserts just above `background`, i.e. below every other
// fill layer including these two — fully hiding the relief texture under
// exactly the two landmasses this style classifies as glacier/ice-shelf.
// Translucent here for the same reason paintOcean's OCEAN_FILL_OPACITY is:
// let relief read through as texture instead of being painted over.
const ICE_FILL_OPACITY = 0.55;
const ICE_LAYER_IDS = new Set(['landcover_glacier', 'landcover_ice_shelf']);

function paintLand(map: BasemapStyleMapType, layerId: string, palette: PaletteArtifactType['rgba'] | null): void {
  map.setPaintProperty(layerId, 'fill-color', MapPaletteRoles.landCss(palette));
  if (ICE_LAYER_IDS.has(layerId)) {
    map.setPaintProperty(layerId, 'fill-opacity', ICE_FILL_OPACITY);
  }
}

// Translucent rather than opaque so `relief_shaded`'s bathymetry-adjacent
// shading (painted below `water` — see module doc) shows through as depth
// texture within the ocean color, instead of the raster being fully hidden.
function paintOcean(map: BasemapStyleMapType, layerId: string, palette: PaletteArtifactType['rgba'] | null): void {
  map.setPaintProperty(layerId, 'fill-color', MapPaletteRoles.oceanCss(palette));
  map.setPaintProperty(layerId, 'fill-opacity', OCEAN_FILL_OPACITY);
}

// Rotates `ne2_shaded`'s own hue onto the live palette's land color (see
// {@link reliefHueRotateDeg}) so the relief shading reads as darker/lighter
// shades of the resolved land hue, not a neutral gray texture sitting on top
// of it — the one property here that's genuinely palette-driven, repainted
// on every `SET_THEME` exactly like `paintLand`/`paintOcean`. Tinted toward
// land specifically rather than ocean: this is one raster layer shared by
// both regions (`water`'s own translucent fill sits above it — see
// {@link paintOcean}), and land is the dominant context since none of the
// layers above it there dilute it the way `water`'s fill dilutes the ocean
// side.
function paintRelief(map: BasemapStyleMapType, layerId: string, palette: PaletteArtifactType['rgba'] | null): void {
  map.setPaintProperty(layerId, 'raster-opacity', RELIEF_OPACITY);
  map.setPaintProperty(layerId, 'raster-saturation', RELIEF_SATURATION);
  map.setPaintProperty(layerId, 'raster-brightness-min', RELIEF_BRIGHTNESS_MIN);
  map.setPaintProperty(layerId, 'raster-brightness-max', RELIEF_BRIGHTNESS_MAX);
  map.setPaintProperty(layerId, 'raster-hue-rotate', reliefHueRotateDeg(palette));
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

function paintText(map: BasemapStyleMapType, layerId: string, palette: PaletteArtifactType['rgba'] | null): void {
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
  'relief': paintRelief,
  'text': paintText
};

export class BasemapStyleTheme {
  /**
   * Hides every basemap layer the app doesn't use, then recolors the rest
   * from `palette`. Idempotent — safe to call on the style's initial `load`
   * and again on every later palette change (F-U-9: the basemap repaints on
   * `SET_THEME` exactly like the rest of the UI).
   */
  static applyToMap(map: BasemapStyleMapType, palette: PaletteArtifactType['rgba'] | null): void {
    ensureReliefLayer(map);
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
