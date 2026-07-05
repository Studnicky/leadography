/**
 * GeoFilter — geo-coordinate partition for map rendering.
 *
 * Splits a pocket array into pockets with resolvable geo ('derived',
 * 'inferred', 'provided') and pockets whose geo is unresolvable ('none').
 * The partition type-narrows the plottable set so call sites carry the
 * fidelity guarantee in the type rather than needing a runtime re-check.
 *
 * Intentionally deck.gl-free — safe to import under Node for unit tests.
 *
 * @module
 */

import type { Protocol } from '../worker/protocol.js';

/** A pocket with a resolvable geographic coordinate (geoType !== 'none'). */
type PlottablePocketType = Protocol.GeoSegmentMetricsType & {
  'geoType': Exclude<Protocol.GeoType, 'none'>;
};

type GeoResolutionType = typeof GeoFilter.GEO_RESOLVED | typeof GeoFilter.GEO_UNRESOLVED;

/**
 * Splits pockets into a plottable set (geoType !== 'none') and an
 * unresolvable set (geoType === 'none') in a single traversal.
 *
 * Pockets in the unresolvable set are NOT dropped from application state —
 * drilldown, lists, and insights operate on the full input. Only map layers
 * use the plottable partition so no fabricated sentinel coordinates appear on
 * the globe.
 */
export class GeoFilter {
  /**
   * The two-way geo-resolution split `partition` uses, as string literals —
   * shared with `SharedDataFilterFieldMapType`'s `geo` dimension so the
   * cross-panel filter and this class's own plottable/unresolvable split can
   * never drift out of sync with different literal strings.
   */
  static readonly GEO_RESOLVED = 'resolved';
  static readonly GEO_UNRESOLVED = 'unresolved';

  static partition(pockets: Protocol.GeoSegmentMetricsType[]): {
    'plottable': PlottablePocketType[];
    'unresolvable': Protocol.GeoSegmentMetricsType[];
  } {
    const plottable: PlottablePocketType[] = [];
    const unresolvable: Protocol.GeoSegmentMetricsType[] = [];
    for (const p of pockets) {
      if (GeoFilter.hasCoord(p)) {
        plottable.push(p);
      } else {
        unresolvable.push(p);
      }
    }
    return { 'plottable': plottable, 'unresolvable': unresolvable };
  }

  /** Per-pocket geo-resolution label — the same `hasCoord` split `partition` uses, exposed for the cross-panel filter's `geo` dimension (`SharedDataFilterFieldMapType`). */
  static resolutionOf(p: Protocol.GeoSegmentMetricsType): GeoResolutionType {
    return GeoFilter.hasCoord(p) ? GeoFilter.GEO_RESOLVED : GeoFilter.GEO_UNRESOLVED;
  }

  private static hasCoord(p: Protocol.GeoSegmentMetricsType): p is PlottablePocketType {
    return p.geoType !== 'none';
  }
}
