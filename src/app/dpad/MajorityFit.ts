/**
 * MajorityFit — the pure geometry behind the 3D globe's majority-fit
 * heuristic. Deliberately deck.gl-free (unlike `DeckGlobeController.ts`,
 * which imports real deck.gl runtime symbols and — like every deck.gl
 * import in this project — cannot load under plain Node, only under
 * Vite/a browser) so this math gets direct, dependency-free unit-test
 * coverage.
 *
 * `compute()` fits to the MAJORITY of the data, not its full extent, via a
 * two-pass robust estimate:
 *
 *   1. An initial count-weighted centroid (weighted arithmetic mean) and the
 *      radius from it covering `COVERAGE` (80%) of the weighted mass.
 *   2. A single refinement pass: re-center on the count-weighted centroid of
 *      ONLY the points inside that first radius (the majority subset),
 *      excluding the outlier 20%'s pull entirely, then recompute the
 *      covering radius from that refined center.
 *
 * A plain weighted mean alone is not outlier-robust — a single far-flung
 * pocket still drags the centroid by roughly `1/N` of its distance even
 * though the RADIUS calculation already excludes it, which in turn inflates
 * every other point's distance from that dragged center. The refinement
 * pass removes that residual pull, so a handful of outlier pockets on the
 * far side of the globe no longer force the majority view to zoom out (or
 * recenter) to accommodate them.
 *
 * @module
 */

type MajorityFitPointType = { 'count': number; 'lat': number; 'lng': number };

type MajorityFitResultType = { 'lat': number; 'lng': number; 'radiusDeg': number };

// Fraction of the weighted pocket mass the fit radius must cover.
const COVERAGE = 0.8;
// Floor on the majority radius so a single pocket (or an extremely tight
// cluster) doesn't blow up a caller's `log2(180 / radius)` toward infinity.
const MIN_RADIUS_DEG = 0.5;

/** Great-circle geometry helpers, module-private to MajorityFit. */
class GreatCircle {
  static toRad(deg: number): number {
    return deg * Math.PI / 180;
  }

  /** Central angle between two lat/lng points, in degrees. */
  static angleDeg(lat1: number, lng1: number, lat2: number, lng2: number): number {
    const dLat = GreatCircle.toRad(lat2 - lat1);
    const dLng = GreatCircle.toRad(lng2 - lng1);
    const a = Math.sin(dLat / 2) ** 2 +
      Math.cos(GreatCircle.toRad(lat1)) * Math.cos(GreatCircle.toRad(lat2)) * Math.sin(dLng / 2) ** 2;
    return 2 * Math.asin(Math.sqrt(Math.min(1, a))) * 180 / Math.PI;
  }
}

/** A count-weighted centroid, module-private to MajorityFit. */
type CentroidType = { 'lat': number; 'lng': number };

function normalizeLng(lng: number): number {
  let result = lng % 360;
  if (result < -180) { result += 360; }
  if (result >= 180) { result -= 360; }
  return result;
}

function weightedCentroid(points: readonly MajorityFitPointType[]): CentroidType {
  const totalWeight = points.reduce((s, p) => {return s + Math.max(1, p.count);}, 0);
  const lat = points.reduce((s, p) => {return s + p.lat * Math.max(1, p.count);}, 0) / totalWeight;
  let sumSin = 0;
  let sumCos = 0;
  for (const point of points) {
    const weight = Math.max(1, point.count);
    const rad = point.lng * Math.PI / 180;
    sumSin += Math.sin(rad) * weight;
    sumCos += Math.cos(rad) * weight;
  }
  if (Math.abs(sumSin) < 1e-9 && Math.abs(sumCos) < 1e-9) {
    const lng = points.reduce((s, p) => {return s + p.lng * Math.max(1, p.count);}, 0) / totalWeight;
    return { 'lat': lat, 'lng': normalizeLng(lng) };
  }
  const lng = Math.atan2(sumSin, sumCos) * 180 / Math.PI;
  return { 'lat': lat, 'lng': normalizeLng(lng) };
}

/** The smallest radius (degrees) from `center` covering `coverage` of `points`' total weighted mass. */
function coveringRadiusDeg(points: readonly MajorityFitPointType[], center: CentroidType, coverage: number): number {
  const distances = points
    .map((p) => {return { 'dist': GreatCircle.angleDeg(center.lat, center.lng, p.lat, p.lng), 'weight': Math.max(1, p.count) };})
    .sort((a, b) => {return a.dist - b.dist;});
  const totalWeight = distances.reduce((s, d) => {return s + d.weight;}, 0);
  const targetWeight = totalWeight * coverage;
  let acc = 0;
  let radiusDeg = MIN_RADIUS_DEG;
  for (const d of distances) {
    acc += d.weight;
    radiusDeg = d.dist;
    if (acc >= targetWeight) {break;}
  }
  return Math.max(radiusDeg, MIN_RADIUS_DEG);
}

export class MajorityFit {
  /** Fraction of the weighted pocket mass the fit radius covers (80%). */
  static readonly COVERAGE = COVERAGE;
  /** Floor on the returned radius, in degrees. */
  static readonly MIN_RADIUS_DEG = MIN_RADIUS_DEG;

  /**
   * The robust, count-weighted majority centroid and radius for `points`,
   * or `null` for an empty input (the caller supplies its own empty-data
   * fallback). See the module doc for the two-pass refinement.
   */
  static compute(points: readonly MajorityFitPointType[]): MajorityFitResultType | null {
    if (points.length === 0) {
      return null;
    }
    const provisional = weightedCentroid(points);
    const provisionalRadius = coveringRadiusDeg(points, provisional, COVERAGE);

    const majorityMembers = points.filter((p) => {
      return GreatCircle.angleDeg(provisional.lat, provisional.lng, p.lat, p.lng) <= provisionalRadius;
    });
    const refined = weightedCentroid(majorityMembers.length > 0 ? majorityMembers : points);
    const radiusDeg = coveringRadiusDeg(points, refined, COVERAGE);

    return { 'lat': refined.lat, 'lng': refined.lng, 'radiusDeg': radiusDeg };
  }
}
