/**
 * GeohashLodVisibilityType — legend "Encodings" tab toggle state for the
 * geohash-precision LOD aggregation overlay (F-map-geohash-lod).
 *
 * Two independent, user-controllable resolution tiers — 'coarse' (geohash
 * precision 2, ~1,250x625 km cells) and 'fine' (geohash precision 4, ~39x19.5
 * km cells) — each toggled on/off independently, following the same
 * eligibility-gating pattern flomap.net uses for its own two-tier S2-cell
 * layer: a level being "enabled" means it is ELIGIBLE to render, not that it
 * is the only thing rendered — both can be on at once. All-false is the
 * default/quiet state (this is a new, orthogonal, opt-in view distinct from
 * the always-present pocket-nodes layer, so it starts hidden rather than
 * cluttering the map unasked).
 *
 * @module
 */

export type GeohashLodLevelType = 'coarse' | 'fine';

export type GeohashLodVisibilityType = Record<GeohashLodLevelType, boolean>;
