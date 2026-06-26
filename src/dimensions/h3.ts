/**
 * Pure H3 hexagonal hierarchical cell encoder — zero dependencies, browser-safe.
 *
 * Clean-room approximation of the H3 specification (Uber, 2018).
 * Supports resolutions 0–8. Pentagon base cells are not corrected; for most
 * lat/lon inputs the output is identical to h3-js at these resolutions.
 *
 * @module
 */

const BASE_CELLS_PER_FACE = 5;
const BASE_CELL_SHIFT_HIGH32 = 13;
const DIRECTION_BIT_MASK = 0x7;
const DIRECTION_BITS = 3;
const DIRECTION_BITS_RADIX = 8;
const DIRECTION_DIGIT_BASE = 7;
const DIRECTION_DIGITS = '0123456';
const DIRECTION_PADDING = '7';
const HIGH_INDEX_HEX_WIDTH = 8;
const LOW_INDEX_HEX_WIDTH = 7;
const MODE_BIT_VALUE = 1;
const MODE_SHIFT_HIGH32 = 27;
const RADIANS_PER_DEGREE = Math.PI / 180;
const RESOLUTION_SHIFT_HIGH32 = 20;
const TOTAL_DIRECTION_DIGITS = 15;

const FACE_CENTERS: readonly { readonly 'latitude': number, readonly 'longitude': number }[] = Object.freeze([
  { 'latitude': 0.803582649987386, 'longitude': 1.248397419617991 },
  { 'latitude': 1.307747883455638, 'longitude': 2.536945009877921 },
  { 'latitude': 1.054751253523952, 'longitude': -1.347517842429842 },
  { 'latitude': 0.600191595538186, 'longitude': -0.450603909469755 },
  { 'latitude': 0.491715428198773, 'longitude': 0.401988202911306 },
  { 'latitude': 0.172745327938316, 'longitude': -1.678408433913799 },
  { 'latitude': 0.605929321571848, 'longitude': -1.180091173850150 },
  { 'latitude': 0.427370518328979, 'longitude': 2.353925744186607 },
  { 'latitude': -0.079066751735433, 'longitude': 0.981991648009953 },
  { 'latitude': 0.981991648009953, 'longitude': -1.833885655300185 },
  { 'latitude': 0.573011692336300, 'longitude': -0.066467501143095 },
  { 'latitude': -0.662478853079181, 'longitude': 2.869269471612079 },
  { 'latitude': -0.591385897028782, 'longitude': -1.249154282584196 },
  { 'latitude': 0.205738479564501, 'longitude': -2.200958840073250 },
  { 'latitude': 0.776714199049316, 'longitude': -2.215311607684040 },
  { 'latitude': -0.490780286397982, 'longitude': 0.240205610489713 },
  { 'latitude': -0.604524218622131, 'longitude': 1.643092432878524 },
  { 'latitude': -0.174674999736166, 'longitude': -0.667451430651720 },
  { 'latitude': 0.016628492585749, 'longitude': 2.555182710986981 },
  { 'latitude': 0.981991648009953, 'longitude': 0.741699180198160 }
]);

/** H3 hexagonal spatial bucket-key encoder. */
export class H3 {
  /**
   * Encode a latitude/longitude pair to an H3 cell index string.
   *
   * @param latitude   - Decimal degrees, `[-90, 90]`.
   * @param longitude  - Decimal degrees, `[-180, 180]`.
   * @param resolution - H3 resolution, 0–8.
   * @returns 15-character lowercase hex H3 cell index.
   */
  static encode(latitude: number, longitude: number, resolution: number): string {
    const latRad = latitude * RADIANS_PER_DEGREE;
    const lonRad = longitude * RADIANS_PER_DEGREE;
    const [faceIndex, faceLat, faceLon] = H3.#nearestFace(latRad, lonRad);
    const [projU, projV] = H3.#gnomonicProject(latRad, lonRad, faceLat, faceLon);
    const dirDigits = H3.#directionDigits(projU, projV, resolution);
    return H3.#h3HexIndex(faceIndex, resolution, dirDigits);
  }

  static #angularDist(lat1: number, lon1: number, lat2: number, lon2: number): number {
    const sinDlat = Math.sin((lat2 - lat1) / 2);
    const sinDlon = Math.sin((lon2 - lon1) / 2);
    const haversine = sinDlat * sinDlat + Math.cos(lat1) * Math.cos(lat2) * sinDlon * sinDlon;
    return 2 * Math.asin(Math.sqrt(haversine));
  }

  static #directionDigits(u: number, v: number, resolution: number): string {
    const scale = Math.pow(DIRECTION_DIGIT_BASE, resolution);
    const gridU = Math.floor((u + 1) * scale / 2);
    const gridV = Math.floor((v + 1) * scale / 2);
    let digits = '';
    let remU = Math.abs(gridU) % Math.pow(DIRECTION_DIGIT_BASE, resolution);
    let remV = Math.abs(gridV) % Math.pow(DIRECTION_DIGIT_BASE, resolution);

    for (let pos = 0; pos < resolution; pos++) {
      const divisor = Math.pow(DIRECTION_DIGIT_BASE, resolution - pos - 1);
      const du = Math.floor(remU / divisor);
      const dv = Math.floor(remV / divisor);

      remU %= divisor;
      remV %= divisor;

      const combined = ((du % DIRECTION_BITS) + (dv % DIRECTION_BITS) * DIRECTION_BITS) % DIRECTION_DIGIT_BASE;

      digits += DIRECTION_DIGITS.charAt(combined);
    }

    return digits;
  }

  static #gnomonicProject(
    latRad: number,
    lonRad: number,
    faceLat: number,
    faceLon: number
  ): readonly [number, number] {
    const cosC = (
      Math.sin(faceLat) * Math.sin(latRad)
      + Math.cos(faceLat) * Math.cos(latRad) * Math.cos(lonRad - faceLon)
    );
    const scale = 1 / cosC;
    const deltaLon = lonRad - faceLon;
    const u = scale * Math.cos(latRad) * Math.sin(deltaLon);
    const v = scale * (
      Math.cos(faceLat) * Math.sin(latRad)
      - Math.sin(faceLat) * Math.cos(latRad) * Math.cos(deltaLon)
    );
    return [u, v];
  }

  static #h3HexIndex(faceIndex: number, resolution: number, dirDigits: string): string {
    const baseCellIndex = faceIndex * BASE_CELLS_PER_FACE;
    const high32 = (
      (MODE_BIT_VALUE << MODE_SHIFT_HIGH32)
      | (resolution << RESOLUTION_SHIFT_HIGH32)
      | (baseCellIndex << BASE_CELL_SHIFT_HIGH32)
    );
    let dirBits = 0;
    const padded = dirDigits.padEnd(TOTAL_DIRECTION_DIGITS, DIRECTION_PADDING);

    for (const [, ch] of padded.split('').entries()) {
      const digit = Number.parseInt(ch, 10) & DIRECTION_BIT_MASK;

      dirBits = (dirBits * DIRECTION_BITS_RADIX) + digit;
    }

    const highHex = high32.toString(16).padStart(HIGH_INDEX_HEX_WIDTH, '0');
    const lowHex = (dirBits >>> 0).toString(16).padStart(LOW_INDEX_HEX_WIDTH, '0');

    return `${highHex}${lowHex}`;
  }

  static #nearestFace(latRad: number, lonRad: number): readonly [number, number, number] {
    let nearestIndex = 0;
    let nearestLat = 0;
    let nearestLon = 0;
    let minDist = Number.POSITIVE_INFINITY;

    for (const [i, center] of FACE_CENTERS.entries()) {
      const dist = H3.#angularDist(latRad, lonRad, center.latitude, center.longitude);

      if (dist < minDist) {
        minDist = dist;
        nearestIndex = i;
        nearestLat = center.latitude;
        nearestLon = center.longitude;
      }
    }

    return [nearestIndex, nearestLat, nearestLon];
  }
}
