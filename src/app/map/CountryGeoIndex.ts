/**
 * CountryGeoIndex — alpha-2 ↔ feature index for country SELECTION/PICKING,
 * built once at module load from `WorldCountries.features` (the full,
 * unfiltered country collection — not `landPolygons`, the fill-safe subset
 * the basemap uses). Russia/Fiji/Antarctica's antimeridian-crossing rings
 * are split into valid pieces via `AntimeridianSplit` (see its own module
 * doc for why picking needs a real split rather than `landPolygons`'s
 * exclude-and-outline-only treatment), so all three are selectable here —
 * a genuinely different requirement from FILL rendering, which still
 * excludes them via `landPolygons` to avoid deck.gl's antimeridian
 * fill-wrap artifact. `selectable` is this split FeatureCollection; this is
 * the bridge between a clicked/rendered GeoJSON feature and the ISO 3166-1
 * alpha-2 code `SharedDataFilterType.country` and
 * `Protocol.GeoSegmentMetricsType.country` both key by.
 *
 * @module
 */

import type { Feature, FeatureCollection, Geometry } from 'geojson';

import { AntimeridianSplit } from './AntimeridianSplit.js';
import { CountryIsoNumericMap } from './CountryIsoNumericMap.js';
import { WorldCountries } from './worldCountries.js';

/** The alpha-2 code for a `selectable` feature, or null if its numeric id has no entry in `CountryIsoNumericMap` (disputed/unrecognized territory). */
function alpha2Of(feature: Feature<Geometry>): string | null {
  if (feature.id === undefined) { return null; }
  return CountryIsoNumericMap[String(feature.id)] ?? null;
}

const selectableFeatures: Feature<Geometry>[] = [];
for (const f of WorldCountries.features?.features ?? []) {
  if (alpha2Of(f) === null) { continue; }
  selectableFeatures.push(...AntimeridianSplit.splitFeature(f));
}

const selectable: FeatureCollection<Geometry> = { 'features': selectableFeatures, 'type': 'FeatureCollection' };

const featureByAlpha2 = new Map<string, Feature<Geometry>>();
for (const f of selectableFeatures) {
  const a2 = alpha2Of(f);
  if (a2 !== null) { featureByAlpha2.set(a2, f); }
}

export const CountryGeoIndex = {
  /** The alpha-2 code for a `selectable` feature, or null (see module doc). */
  'alpha2Of': alpha2Of,
  /** The `selectable` feature for an alpha-2 code, or null if not indexed (unrecognized territory). */
  'featureFor': (alpha2: string): Feature<Geometry> | null => { return featureByAlpha2.get(alpha2) ?? null; },
  /** Every country feature clickable/selectable — antimeridian-split where needed (see module doc), unlike `WorldCountries.landPolygons` which excludes Russia/Fiji/Antarctica entirely. */
  'selectable': selectable
} as const;
