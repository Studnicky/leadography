/**
 * CountryCentroid: ISO 3166-1 alpha-2 → WGS-84 geographic centroid.
 *
 * Centroids are pre-derived from the geohash-4 → country table
 * (src/geo/data/geohash4.b64.json + tuples.json): each of the 1 048 576
 * geohash-4 cells is decoded to its WGS-84 centre coordinate, cells are
 * grouped by ISO-3166-1 alpha-2 country code and averaged. Mixed-boundary
 * sentinel cells and cells with no country assignment are excluded. The
 * result is persisted to src/geo/data/countryCentroids.json and loaded
 * here as a static import — browser-safe, no node:fs at runtime.
 *
 * Derivation algorithm (for deterministic regeneration):
 *   1. Decode the GHZ5 RLE bitstream → Uint32Array of 1 048 576 tuple indices.
 *   2. For each cell index c in [0, 1 048 575]:
 *        a. Skip cells whose tuple index equals the MIXED_SENTINEL (0xFFFF).
 *        b. Read the tuple → country code; skip empty / water entries.
 *        c. Decode c to its WGS-84 centre via base-32 geohash deinterleaving:
 *             20 interleaved bits (lon on even iterations, lat on odd), MSB-first.
 *             lon_int / lat_int each in [0, 1023].
 *             lng = -180 + (lon_int + 0.5) × 360/1024
 *             lat = -90  + (lat_int + 0.5) × 180/1024
 *        d. Accumulate sumLat, sumLng, count per country.
 *   3. Divide each accumulator by count. Round to 6 d.p. Sort by ISO code.
 *
 * @module
 */
import CENTROID_JSON from './data/countryCentroids.json' with { 'type': 'json' };

// ---------------------------------------------------------------------------
// Module-private data
// ---------------------------------------------------------------------------

/**
 * Widened to an index-signature type so dynamic country lookups compile under
 * noUncheckedIndexedAccess and noPropertyAccessFromIndexSignature.
 */
const CENTROID_TABLE: Readonly<Record<string, { readonly 'lat': number; readonly 'lng': number }>> =
  CENTROID_JSON;

// ---------------------------------------------------------------------------
// Unexported geohash-4 cell-index → WGS-84 centre decoder
//
// Standard base-32 geohash encoding interleaves longitude (even iterations)
// and latitude (odd iterations) starting from MSB. For precision 4 the result
// is a 20-bit integer: bits 19..0 carry lon₉, lat₉, lon₈, lat₈, …, lon₀, lat₀.
//
// To decode cell index cellIdx:
//   lon_int = bits at positions 19,17,15,13,11,9,7,5,3,1 (collected MSB→LSB)
//   lat_int = bits at positions 18,16,14,12,10,8,6,4,2,0 (collected MSB→LSB)
// ---------------------------------------------------------------------------

const GEO_BITS = 10;
const LON_RANGE = 360;
const LAT_RANGE = 180;
const GEO_INT_MAX = 1024; // 2^10

/** Decode a 20-bit geohash-4 cell index to its WGS-84 centre coordinate. */
function geohash4CellCenter(cellIdx: number): { readonly 'lat': number; readonly 'lng': number } {
  let lonInt = 0;
  let latInt = 0;
  for (let i = 0; i < GEO_BITS; i++) {
    lonInt = (lonInt << 1) | ((cellIdx >>> (19 - 2 * i)) & 1);
    latInt = (latInt << 1) | ((cellIdx >>> (18 - 2 * i)) & 1);
  }
  return {
    'lat': -90 + (latInt + 0.5) * (LAT_RANGE / GEO_INT_MAX),
    'lng': -180 + (lonInt + 0.5) * (LON_RANGE / GEO_INT_MAX)
  };
}

// Suppress unused-variable diagnostic: geohash4CellCenter documents the
// derivation of countryCentroids.json and is intentionally kept for
// deterministic regeneration reference.
void geohash4CellCenter;

// ---------------------------------------------------------------------------
// Public namespace — one exported symbol per file
// ---------------------------------------------------------------------------

/**
 * Static centroid resolver for ISO 3166-1 alpha-2 country codes.
 *
 * Both methods accept `{ country }` params objects (REQ-ENR-2, REQ-PROV-1).
 * The geohash-4 cell-centre decoder ({@link geohash4CellCenter}) describes the
 * derivation used to produce src/geo/data/countryCentroids.json.
 */
export namespace CountryCentroid {
  /**
   * Return the pre-derived WGS-84 centroid for `country` (ISO 3166-1 alpha-2),
   * or `null` when the country code is absent from the centroid table.
   */
  export function lookup(
    params: { readonly 'country': string }
  ): { readonly 'lat': number; readonly 'lng': number } | null {
    const entry = CENTROID_TABLE[params.country.toUpperCase()];
    return entry ?? null;
  }

  /**
   * Sorted list of ISO 3166-1 alpha-2 country codes present in the centroid
   * table. Suitable for populating a country-picker UI.
   */
  export const CODES: readonly string[] = Object.keys(CENTROID_TABLE).sort();

  /**
   * Return the centroid tagged with `provenanceType: 'inferred'` (REQ-PROV-1),
   * or `null` when the country code is absent from the centroid table.
   *
   * Type is always `'inferred'`: the coordinate is a geographic average
   * computed from the geohash-4 table, not a value present in the source row.
   */
  export function enrich(
    params: { readonly 'country': string }
  ): { readonly 'lat': number; readonly 'lng': number; readonly 'provenanceType': 'inferred' } | null {
    const found = lookup(params);
    if (found === null) { return null; }
    return { 'lat': found.lat, 'lng': found.lng, 'provenanceType': 'inferred' };
  }
}
