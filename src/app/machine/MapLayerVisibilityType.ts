/**
 * MapLayerVisibilityType — legend "Encodings" tab toggle state (F-M-legend-2).
 *
 * Covers the map's optional, independently-renderable overlay layers: campaign
 * association arcs, the tier density heatmap, and the active drilldown-scope
 * overlay. Trips visibility is tracked separately by the pre-existing
 * `tripsVisible` field (shared with `TripsToggle`) rather than folded in here,
 * since toggling trips on also triggers a `REQUEST_TRIPS` worker fetch the
 * first time — a distinct lifecycle the other three don't have. Node size and
 * inferred-geo faintness are per-datum properties of the always-present
 * pocket-nodes layer, not independent layers, so they carry no visibility
 * toggle at all.
 *
 * @module
 */

export type MapEncodingLayerType = 'arcs' | 'drilldownScope' | 'heatmap';

export type MapLayerVisibilityType = Record<MapEncodingLayerType, boolean>;
