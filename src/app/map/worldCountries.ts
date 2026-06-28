/**
 * worldCountries — the bundled world-atlas country polygons as a GeoJSON
 * FeatureCollection, for the deck.gl basemap layer (dark land on a dark globe).
 * Computed once at module load; no network fetch (GitHub Pages friendly).
 *
 * @module
 */

import type { FeatureCollection, Geometry } from 'geojson';

import { feature } from 'topojson-client';
import topology from 'world-atlas/countries-110m.json';

const countriesObject = topology.objects['countries'];

export const WORLD_COUNTRIES: FeatureCollection<Geometry> | null =
  countriesObject?.type === 'GeometryCollection'
    ? feature(topology, countriesObject)
    : null;
