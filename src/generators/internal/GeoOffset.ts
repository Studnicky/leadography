/**
 * GeoOffset — deterministic intra-geohash-4-cell lead coordinate offset.
 *
 * Models the real-world divergence between:
 *   click coordinate — from ad-network IP geolocation (city centroid)
 *   lead coordinate  — from CRM / form-submitted address (street-level)
 *
 * The offset is drawn from the caller's seeded RNG (two `float` calls) and
 * is guaranteed to remain within the same geohash-4 cell as the source
 * centroid (~20–40 km), so pocket assignment in the ingest pipeline is
 * stable regardless of the offset direction.
 *
 * @module
 */

import type { Rng } from './Rng.js';

// ── Constants ─────────────────────────────────────────────────────────────────

/** Geohash precision used for pocket assignment. */
const GH4_PRECISION = 4;

/** Bits encoded per geohash character (Niemeyer base-32). */
const BITS_PER_CHAR = 5;

/**
 * Maximum raw offset in degrees. ~0.02° ≈ 2.2 km lat / 1.8 km lng at 30°N —
 * a realistic intra-metro CRM vs IP geo divergence.
 */
const MAX_OFFSET_DEG = 0.02;

/**
 * Minimum visible offset in degrees — must exceed the TripsLayer COORD_EPSILON
 * threshold (0.001°) so the click→lead animation is not filtered as degenerate.
 */
const MIN_VISIBLE_DEG = 0.0015;

/**
 * Guard band inside the cell boundary. Prevents the rounded result from
 * landing exactly on a boundary and encoding into the adjacent cell.
 */
const CELL_GUARD_DEG = 0.0001;

// ── Private helpers ───────────────────────────────────────────────────────────

type CellBoundsType = {
  readonly 'latHigh': number;
  readonly 'latLow': number;
  readonly 'lngHigh': number;
  readonly 'lngLow': number;
};

/**
 * Simulate the Niemeyer (2008) geohash encoding to derive the exact cell
 * boundaries for a given (lat, lng) at the requested precision.
 */
function cellBounds(lat: number, lng: number, precision: number): CellBoundsType {
  let latLow = -90;
  let latHigh = 90;
  let lngLow = -180;
  let lngHigh = 180;
  let isLng = true;
  let bitCount = 0;
  let charCount = 0;

  while (charCount < precision) {
    if (isLng) {
      const mid = (lngLow + lngHigh) / 2;
      if (lng >= mid) { lngLow = mid; } else { lngHigh = mid; }
    } else {
      const mid = (latLow + latHigh) / 2;
      if (lat >= mid) { latLow = mid; } else { latHigh = mid; }
    }
    isLng = !isLng;
    bitCount += 1;
    if (bitCount === BITS_PER_CHAR) { bitCount = 0; charCount += 1; }
  }

  return { 'latHigh': latHigh, 'latLow': latLow, 'lngHigh': lngHigh, 'lngLow': lngLow };
}

/**
 * Clamp a coordinate to [low + guard, high - guard] and then guarantee
 * a minimum signed displacement from the origin.
 */
function clampWithMinOffset(
  origin: number,
  raw: number,
  low: number,
  high: number
): number {
  const clamped = Math.max(low + CELL_GUARD_DEG, Math.min(high - CELL_GUARD_DEG, raw));
  if (Math.abs(clamped - origin) >= MIN_VISIBLE_DEG) {
    return clamped;
  }
  // Displacement is below the minimum visible threshold; nudge toward the
  // interior, choosing direction from the raw displacement sign.
  const sign = raw - origin >= 0 ? 1 : -1;
  return Math.max(low + CELL_GUARD_DEG, Math.min(high - CELL_GUARD_DEG, origin + sign * MIN_VISIBLE_DEG));
}

// ── Public namespace ──────────────────────────────────────────────────────────

export namespace GeoOffset {

  /**
   * Generate a lead coordinate from a click city centroid plus a small
   * deterministic offset, guaranteed to stay within the same geohash-4 cell.
   *
   * Consumes exactly two `float` calls from `rng`. Use the per-record person
   * RNG (seeded from personIdx) so the main scenario RNG stream — which drives
   * Deal Value, lifecycle stage, etc. — is unaffected.
   *
   * @param lat  - Click city centroid latitude.
   * @param lng  - Click city centroid longitude.
   * @param rng  - Seeded RNG; two `float` calls consumed.
   * @returns Offset coordinate stable within the geohash-4 cell.
   */
  export const lead = (
    lat: number,
    lng: number,
    rng: Rng.ApiType
  ): { readonly 'lat': number; readonly 'lng': number } => {
    const bounds = cellBounds(lat, lng, GH4_PRECISION);
    const { latHigh, latLow, lngHigh, lngLow } = bounds;

    const dLat = rng.float({ 'max': MAX_OFFSET_DEG, 'min': -MAX_OFFSET_DEG });
    const dLng = rng.float({ 'max': MAX_OFFSET_DEG, 'min': -MAX_OFFSET_DEG });

    const leadLat = clampWithMinOffset(lat, lat + dLat, latLow, latHigh);
    const leadLng = clampWithMinOffset(lng, lng + dLng, lngLow, lngHigh);

    return { 'lat': leadLat, 'lng': leadLng };
  };

}
