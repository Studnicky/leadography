export class CoordinateGeometry {
  /** Clamps a latitude to `[-bound, bound]` — the bound is projection-specific (e.g. 90 for a raw viewport-bounds safety clamp, ~85 to keep a 3D globe camera off the pole-degenerate axis), so callers pass their own. */
  static clampLat(value: number, bound = 90): number {
    if (!Number.isFinite(value)) { return 0; }
    return Math.max(-bound, Math.min(bound, value));
  }

  /** Renormalizes a longitude into the canonical `[-180, 180)` range. */
  static normalizeLng(value: number): number {
    if (!Number.isFinite(value)) { return 0; }
    let result = value % 360;
    if (result < -180) { result += 360; }
    if (result >= 180) { result -= 360; }
    return result + 0;
  }
}
