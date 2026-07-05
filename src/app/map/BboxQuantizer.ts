/**
 * BboxQuantizer — snaps a viewport bounding box to a coarse-to-fine degree
 * grid keyed off zoom, so nearby viewports at the same zoom tier collapse
 * onto the identical quantized bbox for query/cache-key purposes.
 *
 * Mirrors worldmonitor.app's `quantizeBbox()`/`getBboxGridStep()` pattern: a
 * coarser grid step at low zoom (the viewport spans a huge area, so a wide
 * cache bucket is fine) and a finer step at high zoom (small viewport, needs
 * a tight bucket so a pan doesn't miss newly-visible data). The quantized box
 * always fully contains the raw viewport — snapping only ever grows the box
 * outward, never shrinks it, so no in-viewport data is excluded by the snap.
 *
 * @module
 */

/** Zoom breakpoints below which a coarser degree grid step applies — mirrors `PocketGrouping.PRECISION_BREAKS`'s ordered-table idiom. */
const GRID_STEP_BREAKS: readonly { readonly 'maxZoom': number; readonly 'step': number }[] = [
  { 'maxZoom': 3, 'step': 10 },
  { 'maxZoom': 6, 'step': 5 },
  { 'maxZoom': 10, 'step': 1 }
];

/** Grid step used once `zoom` is at or beyond every breakpoint's `maxZoom`. */
const FINEST_GRID_STEP = 0.5;

export class BboxQuantizer {
  /** Grid step in degrees for a given zoom — coarser at low zoom, finer at high zoom, so nearby viewports at the same tier collapse onto the same quantized bbox. */
  static gridStep(zoom: number): number {
    for (const brk of GRID_STEP_BREAKS) {
      if (zoom < brk.maxZoom) { return brk.step; }
    }
    return FINEST_GRID_STEP;
  }

  /** Snap a viewport bounding box outward to the nearest `gridStep(zoom)` degree grid — the quantized box always fully contains the original, so no data at the true viewport edge is ever excluded by the snap. */
  static quantize(
    bbox: { 'maxLat': number; 'maxLng': number; 'minLat': number; 'minLng': number },
    zoom: number
  ): { 'maxLat': number; 'maxLng': number; 'minLat': number; 'minLng': number } {
    const step = BboxQuantizer.gridStep(zoom);
    return {
      'maxLat': Math.ceil(bbox.maxLat / step) * step,
      'maxLng': Math.ceil(bbox.maxLng / step) * step,
      'minLat': Math.floor(bbox.minLat / step) * step,
      'minLng': Math.floor(bbox.minLng / step) * step
    };
  }
}
