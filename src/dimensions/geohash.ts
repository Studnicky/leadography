/**
 * Pure Geohash encoder — zero dependencies, browser-safe.
 *
 * Implements the Niemeyer (2008) Geohash algorithm: interleaves bits of
 * latitude and longitude into a base-32 encoded string.
 * Precision 1–12 characters; precision 6 gives ±0.6 km accuracy.
 *
 * @module
 */

/** Base-32 character set for Geohash encoding (Niemeyer variant). */
const BASE32 = '0123456789bcdefghjkmnpqrstuvwxyz';

/** Number of bits accumulated before emitting one Geohash character. */
const BITS_PER_CHARACTER = 5;

/** Geohash spatial bucket-key encoder. */
export class Geohash {
  /**
   * Encode a latitude/longitude pair to a Geohash bucket key.
   *
   * @param latitude  - Decimal degrees, `[-90, 90]`.
   * @param longitude - Decimal degrees, `[-180, 180]`.
   * @param precision - Output length, 1–12 characters.
   * @returns Geohash string of the requested precision.
   */
  static encode(latitude: number, longitude: number, precision: number): string {
    let latLow = -90;
    let latHigh = 90;
    let lonLow = -180;
    let lonHigh = 180;
    let hash = '';
    let isLongitude = true;
    let bits = 0;
    let bitCount = 0;

    while (hash.length < precision) {
      if (isLongitude) {
        const mid = (lonLow + lonHigh) / 2;

        if (longitude >= mid) {
          bits = (bits << 1) | 1;
          lonLow = mid;
        }
        else {
          bits = bits << 1;
          lonHigh = mid;
        }
      }
      else {
        const mid = (latLow + latHigh) / 2;

        if (latitude >= mid) {
          bits = (bits << 1) | 1;
          latLow = mid;
        }
        else {
          bits = bits << 1;
          latHigh = mid;
        }
      }

      isLongitude = !isLongitude;
      bitCount++;

      if (bitCount === BITS_PER_CHARACTER) {
        hash += BASE32.charAt(bits);
        bits = 0;
        bitCount = 0;
      }
    }

    return hash;
  }

  /**
   * Return true iff `s` is a non-empty string whose every character belongs
   * to the Geohash base-32 alphabet.
   *
   * @param s - Candidate geohash string.
   */
  static isValid(s: string): boolean {
    return s.length > 0 && Array.from(s).every((c) => { const result = BASE32.includes(c); return result; });
  }
}
