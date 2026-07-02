/**
 * TierFilter — pure filter for pocket lists by the map-view tier visibility
 * (F-M-2's legend tier click-to-filter).
 * @module
 */
import type { Protocol } from '../worker/protocol.js';

/**
 * Filter a pocket list by `tierFilter` (state.tierFilter — one boolean per
 * tier, all-true by default). Keeps pockets whose tier is enabled; drops the
 * rest. A pocket whose tier is somehow absent from `tierFilter` is kept
 * (fail open, matching the all-enabled default).
 */
function filter(
  pockets: readonly Protocol.GeoSegmentMetricsType[],
  tierFilter: Record<Protocol.LeadTierType, boolean>
): Protocol.GeoSegmentMetricsType[] {
  const result = pockets.filter((p) => { return tierFilter[p.tier] ?? true; });
  return result;
}

export const TierFilter = { 'filter': filter } as const;
