/**
 * SharedDataFilter — pure filter applying the drilldown-derived filter
 * state's tier + shared (source/country/device/geo) selections to any row
 * type via caller-supplied field accessors, since different row types name
 * or derive these fields differently (e.g. `GeoSegmentMetricsType.source`
 * directly vs. an `Anomaly.Type` needing a pocket-map join first). The
 * caller resolves accessors; `apply` only applies the filter.
 *
 * Fail-open: a dimension with no accessor in `fieldMap` doesn't apply to this
 * row type at all, and an accessor returning `null` also passes rather than
 * being hidden by an inapplicable filter.
 *
 * `facetOptions`/`resolve` add real cascading/faceted behavior on top of
 * `apply`: each dimension's valid values are computed from rows matching
 * every OTHER dimension's current selection (not the whole dataset), and
 * `resolve` turns one proposed single-dimension change into the full next
 * filter state — auto-narrowing every other unresolved dimension down to
 * what's actually still present, and, if the raw change alone would produce
 * zero rows, finding the single other active dimension whose minimal
 * widening makes the combination non-empty again, rather than rejecting the
 * click or clearing every filter.
 *
 * @module
 */
import type { SharedDataFilterCombinedType } from './SharedDataFilterCombinedType.js';
import type { SharedDataFilterDimensionType } from './SharedDataFilterDimensionType.js';
import type { SharedDataFilterFieldMapType } from './SharedDataFilterFieldMapType.js';

function passesAllowList(value: string | null, allowList: ReadonlySet<string> | null): boolean {
  if (allowList === null || value === null) { return true; }
  return allowList.has(value);
}

function apply<T>(
  rows: readonly T[],
  filter: SharedDataFilterCombinedType,
  fieldMap: SharedDataFilterFieldMapType<T>
): T[] {
  const result = rows.filter((row) => {
    const tierOf = fieldMap.tier;
    if (tierOf !== undefined) {
      const tier = tierOf(row);
      if (tier !== null && !(filter.tier[tier] ?? true)) { return false; }
    }
    const sourceOf = fieldMap.source;
    if (sourceOf !== undefined && !passesAllowList(sourceOf(row), filter.source)) { return false; }
    const countryOf = fieldMap.country;
    if (countryOf !== undefined && !passesAllowList(countryOf(row), filter.country)) { return false; }
    const deviceOf = fieldMap.device;
    if (deviceOf !== undefined && !passesAllowList(deviceOf(row), filter.device)) { return false; }
    const geoOf = fieldMap.geo;
    if (geoOf !== undefined && !passesAllowList(geoOf(row), filter.geo)) { return false; }
    return true;
  });
  return result;
}

const DIMENSION_ORDER: readonly SharedDataFilterDimensionType[] = ['tier', 'country', 'device', 'source', 'geo'];

function tierKeysOf(tier: SharedDataFilterCombinedType['tier']): (keyof SharedDataFilterCombinedType['tier'])[] {
  const result = Object.keys(tier) as (keyof SharedDataFilterCombinedType['tier'])[];
  return result;
}

function tierEnabledSet(tier: SharedDataFilterCombinedType['tier']): ReadonlySet<string> {
  const result = new Set<string>();
  for (const key of tierKeysOf(tier)) { if (tier[key]) { result.add(key); } }
  return result;
}

function tierRecordFrom(
  keys: readonly (keyof SharedDataFilterCombinedType['tier'])[],
  enabled: ReadonlySet<string>
): SharedDataFilterCombinedType['tier'] {
  const result = {} as SharedDataFilterCombinedType['tier'];
  for (const key of keys) { result[key] = enabled.has(key); }
  return result;
}

/** Reads a dimension's current selection as a uniform `Set<string>` — tier's
 * `Record<tier, boolean>` collapses to its enabled-tier set, open dimensions
 * fall back to the empty set when unrestricted (`null`) since callers only
 * ever ask for this on a dimension they've already confirmed is active. */
function selectionSet(filter: SharedDataFilterCombinedType, dimension: SharedDataFilterDimensionType): ReadonlySet<string> {
  if (dimension === 'tier') { return tierEnabledSet(filter.tier); }
  return filter[dimension] ?? new Set();
}

/** A dimension is "active" when it currently restricts something — tier when
 * not every tier is enabled, an open dimension when its allow-list isn't `null`. */
function isActive(filter: SharedDataFilterCombinedType, dimension: SharedDataFilterDimensionType): boolean {
  if (dimension === 'tier') { return tierEnabledSet(filter.tier).size < tierKeysOf(filter.tier).length; }
  return filter[dimension] !== null;
}

type DimensionSetterType = (filter: SharedDataFilterCombinedType, values: ReadonlySet<string>) => SharedDataFilterCombinedType;

const DIMENSION_SETTER: Record<SharedDataFilterDimensionType, DimensionSetterType> = {
  'country': (filter, values) => { return { ...filter, 'country': values }; },
  'device': (filter, values) => { return { ...filter, 'device': values }; },
  'geo': (filter, values) => { return { ...filter, 'geo': values }; },
  'source': (filter, values) => { return { ...filter, 'source': values }; },
  'tier': (filter, values) => { return { ...filter, 'tier': tierRecordFrom(tierKeysOf(filter.tier), values) }; }
};

function withDimension(
  filter: SharedDataFilterCombinedType,
  dimension: SharedDataFilterDimensionType,
  values: ReadonlySet<string>
): SharedDataFilterCombinedType {
  const result = DIMENSION_SETTER[dimension](filter, values);
  return result;
}

const DIMENSION_CLEARER: Record<SharedDataFilterDimensionType, (filter: SharedDataFilterCombinedType) => SharedDataFilterCombinedType> = {
  'country': (filter) => { return { ...filter, 'country': null }; },
  'device': (filter) => { return { ...filter, 'device': null }; },
  'geo': (filter) => { return { ...filter, 'geo': null }; },
  'source': (filter) => { return { ...filter, 'source': null }; },
  'tier': (filter) => {
    const keys = tierKeysOf(filter.tier);
    return { ...filter, 'tier': tierRecordFrom(keys, new Set(keys)) };
  }
};

/** `filter` with one dimension's own restriction lifted — used to compute
 * that dimension's valid values against every OTHER dimension's selection. */
function withoutDimension(filter: SharedDataFilterCombinedType, dimension: SharedDataFilterDimensionType): SharedDataFilterCombinedType {
  const result = DIMENSION_CLEARER[dimension](filter);
  return result;
}

function fullyUnrestricted(filter: SharedDataFilterCombinedType): SharedDataFilterCombinedType {
  const keys = tierKeysOf(filter.tier);
  return {
    'country': null,
    'device': null,
    'geo': null,
    'source': null,
    'tier': tierRecordFrom(keys, new Set(keys))
  };
}

/** The distinct values `dimension` takes on among rows that already pass
 * every OTHER dimension's current restriction in `filter` — the faceted
 * option list for that dimension (F-cascading-filter). Empty when the row
 * type has no accessor for `dimension` (nothing to compute). */
function facetOptions<T>(
  rows: readonly T[],
  filter: SharedDataFilterCombinedType,
  fieldMap: SharedDataFilterFieldMapType<T>,
  dimension: SharedDataFilterDimensionType
): ReadonlySet<string> {
  const accessor = dimension === 'tier' ? fieldMap.tier : fieldMap[dimension];
  if (accessor === undefined) { return new Set(); }
  const candidates = apply(rows, withoutDimension(filter, dimension), fieldMap);
  const result = new Set<string>();
  for (const row of candidates) {
    const value = accessor(row);
    if (value !== null) { result.add(value); }
  }
  return result;
}

function isEmptyResult<T>(rows: readonly T[], filter: SharedDataFilterCombinedType, fieldMap: SharedDataFilterFieldMapType<T>): boolean {
  return apply(rows, filter, fieldMap).length === 0;
}

/** Finds the minimal single-dimension relaxation (F-cascading-filter rule 3):
 * if `proposed` (the user's raw pick already merged into `changedDimension`)
 * yields zero rows, tries widening each OTHER currently-active dimension —
 * in `DIMENSION_ORDER` — to exactly its current selection plus whatever
 * values co-occur with the rest of `proposed`, and takes the first one that
 * resolves to a non-empty result. Untouched dimensions are never widened;
 * if no single dimension can resolve it, `proposed` is returned unchanged. */
function relax<T>(
  rows: readonly T[],
  fieldMap: SharedDataFilterFieldMapType<T>,
  proposed: SharedDataFilterCombinedType,
  changedDimension: SharedDataFilterDimensionType
): { readonly 'filter': SharedDataFilterCombinedType; readonly 'widened': SharedDataFilterDimensionType | null } {
  if (!isEmptyResult(rows, proposed, fieldMap)) { return { 'filter': proposed, 'widened': null }; }

  for (const dimension of DIMENSION_ORDER) {
    if (dimension === changedDimension || !isActive(proposed, dimension)) { continue; }
    const candidateValues = facetOptions(rows, withoutDimension(proposed, dimension), fieldMap, dimension);
    if (candidateValues.size === 0) { continue; }
    const widenedValues = new Set([...selectionSet(proposed, dimension), ...candidateValues]);
    const test = withDimension(proposed, dimension, widenedValues);
    if (!isEmptyResult(rows, test, fieldMap)) { return { 'filter': test, 'widened': dimension }; }
  }

  return { 'filter': proposed, 'widened': null };
}

/** Auto-narrows every dimension in `skip`'s complement (F-cascading-filter
 * rule 2): recomputes each dimension's valid values against the rest of the
 * (possibly just-relaxed) filter and collapses that dimension's own
 * selection down to them whenever they're a proper subset of what's
 * currently selected (or, for an unrestricted dimension, a proper subset of
 * every value the dimension takes on across the whole dataset). Never
 * widens — only `relax` grows a selection. */
function autoNarrow<T>(
  rows: readonly T[],
  fieldMap: SharedDataFilterFieldMapType<T>,
  filter: SharedDataFilterCombinedType,
  skip: ReadonlySet<SharedDataFilterDimensionType>
): SharedDataFilterCombinedType {
  let current = filter;
  for (const dimension of DIMENSION_ORDER) {
    if (skip.has(dimension)) { continue; }
    const validValues = facetOptions(rows, withoutDimension(current, dimension), fieldMap, dimension);
    if (validValues.size === 0) { continue; }

    if (!isActive(current, dimension)) {
      const universe = facetOptions(rows, fullyUnrestricted(current), fieldMap, dimension);
      if (validValues.size < universe.size) { current = withDimension(current, dimension, validValues); }
      continue;
    }

    const currentSelection = selectionSet(current, dimension);
    const intersection = new Set([...currentSelection].filter((value) => { const result = validValues.has(value);
      return result; }));
    if (intersection.size < currentSelection.size) { current = withDimension(current, dimension, intersection); }
  }
  return current;
}

/** Resolves one proposed single-dimension filter change into the full next
 * combined filter state: relax (rule 3) then auto-narrow every other
 * dimension (rule 2). `proposed` is the user's raw pick already merged into
 * `changedDimension`, with every other dimension held at its prior value. */
function resolve<T>(
  rows: readonly T[],
  fieldMap: SharedDataFilterFieldMapType<T>,
  proposed: SharedDataFilterCombinedType,
  changedDimension: SharedDataFilterDimensionType
): SharedDataFilterCombinedType {
  const { 'filter': relaxed, widened } = relax(rows, fieldMap, proposed, changedDimension);
  const skip = new Set<SharedDataFilterDimensionType>([changedDimension]);
  if (widened !== null) { skip.add(widened); }
  return autoNarrow(rows, fieldMap, relaxed, skip);
}

export const SharedDataFilter = { 'apply': apply, 'facetOptions': facetOptions, 'resolve': resolve } as const;
