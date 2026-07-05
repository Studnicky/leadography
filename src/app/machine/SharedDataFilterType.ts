/**
 * SharedDataFilterType — cross-panel open-cardinality allow-list filter
 * derived from drilldown scope. Each dimension is either `null` (no filter
 * applied — show everything) or the set of the only values to show.
 *
 * Unlike the tier selection, which is a small fixed 4-value enum modeled as
 * `Record<LeadTierType, boolean>`, source/country/device/geo are unbounded —
 * an allow-list `ReadonlySet<string> | null` scales to real data instead of
 * requiring one boolean key per distinct value ever seen. `geo`'s values are
 * in practice always exactly `GeoFilter`'s `GEO_RESOLVED`/`GEO_UNRESOLVED`
 * (the same two-way plottable/unresolvable split the map already uses), but
 * it's still modeled as the same open `ReadonlySet<string>` shape as its
 * siblings rather than a special-cased boolean.
 *
 * @module
 */
export type SharedDataFilterType = {
  'country': ReadonlySet<string> | null;
  'device': ReadonlySet<string> | null;
  'geo': ReadonlySet<string> | null;
  'source': ReadonlySet<string> | null;
};
