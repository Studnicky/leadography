/**
 * PoleWrap — pure math for the 2D map's continuous vertical pan.
 *
 * Web Mercator's y-axis is not periodic the way longitude is: longitude
 * wraps every 360° (MapLibre's own `renderWorldCopies` already gives the map
 * infinite horizontal scroll), but latitude has a genuine pole singularity —
 * the projection's scale diverges as latitude approaches ±90°, so MapLibre
 * (like every Mercator renderer) clamps the camera to a fixed ceiling/floor
 * (`LAT_LIMIT`, the same bound MapLibre itself uses internally). A literal
 * seamless vertical wrap through the pole is not renderable in a flat
 * Mercator projection — that is a hard constraint of the projection, not an
 * implementation gap.
 *
 * The next-best, honestly-continuous technique implemented here: once the
 * camera pins at `LAT_LIMIT`, `flip()` teleports it to the opposite meridian
 * (`lng + 180`) at the same distance back from the ceiling — the same
 * operation as walking over the North Pole and continuing on the far side.
 * Panning further in the same screen direction immediately after the flip
 * moves the camera away from the (new) pole instead of sticking, so the map
 * never hard-stops at the top/bottom edge. The one honest limitation: the
 * flip itself is a discrete meridian jump, not a continuously interpolated
 * wrap — Mercator's pole singularity makes a literal continuous crossing
 * impossible, so this is the smoothest achievable behavior, not a seamless
 * one.
 *
 * @module
 */

/** MapLibre/Web Mercator's own renderable latitude ceiling. */
const LAT_LIMIT = 85.051129;

/** How far inside the ceiling a flip lands — small enough to feel continuous, large enough that the very next pan step moves away from (not back into) the boundary. */
const DEFAULT_NUDGE_DEG = 0.05;

export class PoleWrap {
  /** The renderable Mercator latitude ceiling (`+`) / floor (`-`). */
  static readonly LAT_LIMIT = LAT_LIMIT;

  /** True when `lat` has reached (within `epsilonDeg`) the renderable ceiling/floor and a further pan in the same direction would otherwise stick. */
  static isPinned(lat: number, epsilonDeg = 0.01): boolean {
    return Math.abs(lat) >= LAT_LIMIT - epsilonDeg;
  }

  /**
   * The camera position to jump to when a pan pins at the pole: latitude
   * mirrors back to `nudgeDeg` inside the ceiling on the SAME side (so the
   * camera doesn't jump to the opposite hemisphere), longitude rotates 180°
   * onto the opposite meridian (so continued panning reveals new terrain
   * instead of retracing the same meridian).
   */
  static flip(lat: number, lng: number, nudgeDeg = DEFAULT_NUDGE_DEG): { 'lat': number; 'lng': number } {
    const sign = lat >= 0 ? 1 : -1;
    return {
      'lat': sign * (LAT_LIMIT - nudgeDeg),
      'lng': PoleWrap.normalizeLng(lng + 180)
    };
  }

  /** Renormalize a longitude into `[-180, 180)`. */
  static normalizeLng(lng: number): number {
    let result = lng % 360;
    if (result < -180) { result += 360; }
    if (result >= 180) { result -= 360; }
    return result;
  }
}
