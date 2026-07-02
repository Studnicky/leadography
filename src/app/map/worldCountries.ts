/**
 * WorldCountries — the bundled world-atlas country geometry, in the three
 * shapes the deck.gl 3D globe basemap (`LeadoLayerFactory.basemap`) needs, for
 * a no-network (GitHub Pages friendly) globe backdrop. Computed once at
 * module load.
 *
 * The 2D map no longer renders these — it uses a MapLibre vector-tile
 * basemap instead (see `MapLibreCanvas.tsx`), whose tiles are already cut at
 * the antimeridian.
 *
 * `features` is the full country FeatureCollection, kept for reference.
 * `mesh` is a country-outline `MultiLineString` of shared borders, drawn for
 * every country regardless of geometry safety — a stroked line has no
 * interior to triangulate, so it never reproduces the antimeridian-wrap
 * artifact below. `landPolygons` is the subset of `features` safe to render
 * FILLED: several countries in the bundled 110m topology (Russia, Fiji,
 * Antarctica) have rings that cross the antimeridian without being split
 * there, and deck.gl's planar triangulator bridges such a ring's westernmost
 * and easternmost points into one polygon spanning the entire map width.
 * Those features are excluded from `landPolygons` — they still render via
 * `mesh`'s outline, just without a fill — so the basemap fills the vast
 * majority of the world's landmass while never resurrecting the artifact.
 *
 * @module
 */

import type { Feature, FeatureCollection, Geometry, MultiLineString, Position } from 'geojson';

import { feature, mesh } from 'topojson-client';
import topology from 'world-atlas/countries-110m.json';

const countriesObject = topology.objects['countries'];

/** True when a linear ring's longitude jumps more than 180° between consecutive vertices — the signature of an unsplit antimeridian crossing. */
function ringCrossesAntimeridian(ring: Position[]): boolean {
  for (let i = 1; i < ring.length; i += 1) {
    const prev = ring[i - 1];
    const curr = ring[i];
    if (prev === undefined || curr === undefined) { continue; }
    const prevLng = prev[0];
    const currLng = curr[0];
    if (prevLng === undefined || currLng === undefined) { continue; }
    if (Math.abs(currLng - prevLng) > 180) { return true; }
  }
  return false;
}

/** True when the geometry is a Polygon/MultiPolygon safe to fill — none of its rings cross the antimeridian unsplit. */
function geometryIsFillSafe(geometry: Geometry): boolean {
  if (geometry.type === 'Polygon') {
    return !geometry.coordinates.some(ringCrossesAntimeridian);
  }
  if (geometry.type === 'MultiPolygon') {
    return !geometry.coordinates.some((polygon) => { const result = polygon.some(ringCrossesAntimeridian);
      return result; });
  }
  return false;
}

const countryFeatures: FeatureCollection<Geometry> | null = countriesObject?.type === 'GeometryCollection'
  ? feature(topology, countriesObject)
  : null;

const countryMesh: Feature<MultiLineString> | null = countriesObject?.type === 'GeometryCollection'
  ? { 'geometry': mesh(topology, countriesObject), 'properties': {}, 'type': 'Feature' }
  : null;

const landPolygons: FeatureCollection<Geometry> | null = countryFeatures === null
  ? null
  : { 'features': countryFeatures.features.filter((f) => { const result = geometryIsFillSafe(f.geometry);
    return result; }), 'type': 'FeatureCollection' };

export const WorldCountries: {
  'features': FeatureCollection<Geometry> | null;
  'landPolygons': FeatureCollection<Geometry> | null;
  'mesh': Feature<MultiLineString> | null;
} = { 'features': countryFeatures, 'landPolygons': landPolygons, 'mesh': countryMesh };
