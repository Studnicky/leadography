/**
 * AntimeridianSplit — splits a Polygon/MultiPolygon feature whose ring(s)
 * cross the ±180° meridian unsplit into one or more features with valid,
 * non-crossing geometry, for the country SELECTION/PICKING index (not fill
 * rendering — `worldCountries.ts`'s own doc explains why the basemap fill
 * instead excludes these features entirely: deck.gl's picking pass
 * triangulates the same geometry a fill pass would, so a pickable hit-area
 * over an unsplit ring reproduces the exact same fill-wrap bug the basemap
 * already fixed by exclusion — splitting is the real fix picking needs).
 *
 * Approach: "unwrap" each ring's longitudes into a continuous sequence (no
 * >180° jump between consecutive vertices), then cut it at the one odd
 * multiple of 180° its unwrapped span crosses (real country rings cross at
 * most once — never a full extra 360° lap) via a standard single-plane
 * (Sutherland–Hodgman) polygon clip. A ring that doesn't cross at all is
 * returned unchanged; a ring this algorithm can't safely split — its
 * unwrapped path doesn't close back to its own start, or spans a full 360°
 * — is DROPPED rather than force-split. World-atlas's Antarctica
 * MultiPolygon includes exactly one synthetic pole-wrap construct shaped
 * like this (a ring following the -89.999° parallel and a second following
 * real coastline, both closing only via a shared seam at the antimeridian),
 * distinct from its ~107 other perfectly normal coastline pieces — dropping
 * that one polygon excludes only its own small click-area, not the rest of
 * the continent. A degenerate ring is worse than a missing one: forcing a
 * split would risk self-intersecting hit geometry that could steal clicks
 * from unrelated parts of the map.
 *
 * @module
 */

import type { Feature, Geometry, MultiPolygon, Polygon, Position } from 'geojson';

const CLOSURE_EPSILON = 1e-6;

type BboxType = { 'maxLat': number; 'maxLng': number; 'minLat': number; 'minLng': number };

export class AntimeridianSplit {
  /**
   * Splits a Feature's Polygon/MultiPolygon geometry into one or more
   * Features with the same `id`/`properties` — see module doc. Non-polygon
   * geometries pass through unchanged (never split, never dropped).
   */
  static splitFeature(f: Feature<Geometry>): Feature<Geometry>[] {
    if (f.geometry.type === 'Polygon') {
      const pieces = AntimeridianSplit.splitPolygonRings(f.geometry.coordinates);
      return pieces.map((rings): Feature<Polygon> => {
        return { 'geometry': { 'coordinates': rings, 'type': 'Polygon' }, 'id': f.id, 'properties': f.properties, 'type': 'Feature' };
      });
    }
    if (f.geometry.type === 'MultiPolygon') {
      const allPieces: Position[][][] = [];
      for (const polygon of f.geometry.coordinates) {
        allPieces.push(...AntimeridianSplit.splitPolygonRings(polygon));
      }
      if (allPieces.length === 0) { return []; }
      const merged: Feature<MultiPolygon> = { 'geometry': { 'coordinates': allPieces, 'type': 'MultiPolygon' }, 'id': f.id, 'properties': f.properties, 'type': 'Feature' };
      return [merged];
    }
    return [f];
  }

  /**
   * Splits one Polygon's rings (outer + holes) into one or more valid
   * Polygons — the outer ring may split into two; each hole that doesn't
   * itself cross the antimeridian is assigned to whichever resulting outer
   * piece's bounding box contains it, discarded if none does or if it also
   * crosses (rare — none of the three antimeridian-unsafe countries in this
   * bundled topology have holes on their crossing rings; a real occurrence
   * degrades to dropping just that hole rather than the whole polygon).
   * Returns `[]` for a polygon whose outer ring is degenerate.
   */
  private static splitPolygonRings(rings: readonly Position[][]): Position[][][] {
    const outer = rings[0];
    if (outer === undefined) { return []; }
    const outerPieces = AntimeridianSplit.splitRing(outer);
    if (outerPieces === null) { return []; }
    if (outerPieces.length === 1) { return [rings.slice()]; }
    const results: Position[][][] = outerPieces.map((piece) => { return [piece]; });
    for (const hole of rings.slice(1)) {
      const holeSplit = AntimeridianSplit.splitRing(hole);
      if (holeSplit === null || holeSplit.length > 1) { continue; }
      const holeRing = holeSplit[0];
      const holeFirst = holeRing?.[0];
      if (holeRing === undefined || holeFirst === undefined) { continue; }
      const targetIndex = outerPieces.findIndex((piece) => {
        const result = AntimeridianSplit.pointInBbox(holeFirst, AntimeridianSplit.bboxOf(piece));
        return result;
      });
      if (targetIndex !== -1) { results[targetIndex]?.push(holeRing); }
    }
    return results;
  }

  /** Splits one ring into one (unchanged) or two (valid, non-crossing) rings, or null for a ring this algorithm refuses to split (see module doc). */
  private static splitRing(ring: readonly Position[]): Position[][] | null {
    const unwrapped = AntimeridianSplit.unwrapRing(ring);
    if (unwrapped.length === 0) { return null; }
    const cutLine = AntimeridianSplit.findCutLine(unwrapped);
    if (cutLine === null) {
      const lngs = unwrapped.map((p) => { return p[0] ?? 0; });
      const span = Math.max(...lngs) - Math.min(...lngs);
      return span >= 360 ? null : [ring.slice()];
    }
    if (!AntimeridianSplit.unwrappedRingCloses(unwrapped)) { return null; }
    const west = AntimeridianSplit.rewrapPiece(AntimeridianSplit.clipToHalfPlane(unwrapped, cutLine, true), cutLine);
    const east = AntimeridianSplit.rewrapPiece(AntimeridianSplit.clipToHalfPlane(unwrapped, cutLine, false), cutLine);
    if (west === null || east === null) { return null; }
    return [west, east];
  }

  /** `ring`'s longitudes rewritten into a continuous (non-wrapping) sequence — each vertex adjusted by whatever multiple of 360° keeps its delta from the previous (already-unwrapped) vertex within [-180, 180]. Latitudes are untouched. */
  private static unwrapRing(ring: readonly Position[]): Position[] {
    const first = ring[0];
    if (first === undefined) { return []; }
    const out: Position[] = [[first[0] ?? 0, first[1] ?? 0]];
    for (let i = 1; i < ring.length; i += 1) {
      const prevOut = out[i - 1];
      const point = ring[i];
      if (prevOut === undefined || point === undefined) { continue; }
      const prevLng = prevOut[0] ?? 0;
      let lng = point[0] ?? 0;
      while (lng - prevLng > 180) { lng -= 360; }
      while (lng - prevLng < -180) { lng += 360; }
      out.push([lng, point[1] ?? 0]);
    }
    return out;
  }

  /** True when the unwrapped ring closes back to its own start point — a genuine simple ring should, however far it's unwrapped. Failing this signals a degenerate input this algorithm refuses to split. */
  private static unwrappedRingCloses(unwrapped: readonly Position[]): boolean {
    const first = unwrapped[0];
    const last = unwrapped[unwrapped.length - 1];
    if (first === undefined || last === undefined) { return false; }
    const firstLng = first[0] ?? 0;
    const firstLat = first[1] ?? 0;
    const lastLng = last[0] ?? 0;
    const lastLat = last[1] ?? 0;
    return Math.abs(firstLng - lastLng) < CLOSURE_EPSILON && Math.abs(firstLat - lastLat) < CLOSURE_EPSILON;
  }

  /** The single odd multiple of 180° the unwrapped ring's longitude span crosses, or null if it crosses none (already safe) or more than one (unsupported — no real country ring spans a full extra 360° lap). */
  private static findCutLine(unwrapped: readonly Position[]): number | null {
    const lngs = unwrapped.map((p) => { return p[0] ?? 0; });
    const min = Math.min(...lngs);
    const max = Math.max(...lngs);
    const lines: number[] = [];
    for (let line = Math.floor(min / 360) * 360 + 180; line < max; line += 360) {
      if (line > min) { lines.push(line); }
    }
    return lines.length === 1 ? (lines[0] ?? null) : null;
  }

  /** Sutherland–Hodgman clip of a closed, unwrapped ring against the single vertical half-plane `lng <= cutLine` (or `lng >= cutLine`, when `keepBelow` is false). */
  private static clipToHalfPlane(unwrapped: readonly Position[], cutLine: number, keepBelow: boolean): Position[] {
    const inside = (p: Position): boolean => { const lng = p[0] ?? 0; return keepBelow ? lng <= cutLine : lng >= cutLine; };
    const intersect = (a: Position, b: Position): Position => {
      const aLng = a[0] ?? 0;
      const bLng = b[0] ?? 0;
      const aLat = a[1] ?? 0;
      const bLat = b[1] ?? 0;
      const t = (cutLine - aLng) / (bLng - aLng);
      return [cutLine, aLat + t * (bLat - aLat)];
    };
    const out: Position[] = [];
    for (let i = 0; i < unwrapped.length; i += 1) {
      const curr = unwrapped[i];
      const prev = unwrapped[i === 0 ? unwrapped.length - 1 : i - 1];
      if (curr === undefined || prev === undefined) { continue; }
      const currIn = inside(curr);
      const prevIn = inside(prev);
      if (currIn !== prevIn) { out.push(intersect(prev, curr)); }
      if (currIn) { out.push(curr); }
    }
    return out;
  }

  /**
   * Shifts a clipped piece's own longitude range back into valid [-180, 180]
   * (its points, all within 180° of each other by construction, may currently
   * sit at an unwrapped offset like 540° or -360°) and ensures it's explicitly
   * closed. The unwrap reference is the piece's point FARTHEST from
   * `cutLine` — a point exactly on the line rounds ambiguously
   * (`Math.round(0.5)` rounds up, not down), picking the wrong 360° offset for
   * pieces whose only far-side points sit right at the boundary.
   */
  private static rewrapPiece(points: readonly Position[], cutLine: number): Position[] | null {
    if (points.length < 3) { return null; }
    let refLng = points[0]?.[0] ?? cutLine;
    for (const p of points) {
      const lng = p[0] ?? 0;
      if (Math.abs(lng - cutLine) > Math.abs(refLng - cutLine)) { refLng = lng; }
    }
    const offset = -360 * Math.round(refLng / 360);
    const shifted: Position[] = points.map((p) => { return [(p[0] ?? 0) + offset, p[1] ?? 0]; });
    for (const p of shifted) {
      const lng = p[0] ?? 0;
      if (lng < -180.0001 || lng > 180.0001) { return null; }
    }
    const first = shifted[0];
    const last = shifted[shifted.length - 1];
    if (first === undefined || last === undefined) { return null; }
    const firstLng = first[0] ?? 0;
    const firstLat = first[1] ?? 0;
    const lastLng = last[0] ?? 0;
    const lastLat = last[1] ?? 0;
    if (Math.abs(firstLng - lastLng) > CLOSURE_EPSILON || Math.abs(firstLat - lastLat) > CLOSURE_EPSILON) {
      shifted.push([firstLng, firstLat]);
    }
    return shifted;
  }

  private static bboxOf(ring: readonly Position[]): BboxType {
    let minLng = Infinity;
    let maxLng = -Infinity;
    let minLat = Infinity;
    let maxLat = -Infinity;
    for (const p of ring) {
      const lng = p[0] ?? 0;
      const lat = p[1] ?? 0;
      if (lng < minLng) { minLng = lng; }
      if (lng > maxLng) { maxLng = lng; }
      if (lat < minLat) { minLat = lat; }
      if (lat > maxLat) { maxLat = lat; }
    }
    return { 'maxLat': maxLat, 'maxLng': maxLng, 'minLat': minLat, 'minLng': minLng };
  }

  private static pointInBbox(p: Position, bbox: BboxType): boolean {
    const lng = p[0] ?? 0;
    const lat = p[1] ?? 0;
    return lng >= bbox.minLng && lng <= bbox.maxLng && lat >= bbox.minLat && lat <= bbox.maxLat;
  }
}
