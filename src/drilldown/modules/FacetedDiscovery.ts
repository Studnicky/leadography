import type {
  FacetAccessorMapType,
  FacetFilterStateType
} from '../types/index.js';

function passesAllowList(value: string | null, allowList: ReadonlySet<string> | null | undefined): boolean {
  if (allowList === null || allowList === undefined || value === null) { return true; }
  return allowList.has(value);
}

function copyWith<TDimension extends string>(
  filter: FacetFilterStateType<TDimension>,
  dimension: TDimension,
  values: ReadonlySet<string> | null
): FacetFilterStateType<TDimension> {
  const result = { ...filter };
  result[dimension] = values;
  return result;
}

function selectionSet<TDimension extends string>(
  filter: FacetFilterStateType<TDimension>,
  dimension: TDimension
): ReadonlySet<string> {
  return filter[dimension] ?? new Set();
}

function isActive<TDimension extends string>(filter: FacetFilterStateType<TDimension>, dimension: TDimension): boolean {
  return filter[dimension] !== null && filter[dimension] !== undefined;
}

/**
 * Generic faceted discovery for DrillDown consumers.
 *
 * Given a typed row collection, a stable dimension order, and per-dimension
 * accessors, this computes cascading facet options and resolves proposed
 * selections so downstream renderers share the same drilldown filter state.
 */
export class FacetedDiscovery {
  static apply<TRecord, TDimension extends string>(
    rows: readonly TRecord[],
    dimensions: readonly TDimension[],
    filter: FacetFilterStateType<TDimension>,
    accessors: FacetAccessorMapType<TRecord, TDimension>
  ): TRecord[] {
    const result = rows.filter((row) => {
      for (const dimension of dimensions) {
        const accessor = accessors[dimension];
        if (accessor === undefined) { continue; }
        if (!passesAllowList(accessor(row), filter[dimension])) { return false; }
      }
      return true;
    });
    return result;
  }

  static facetOptions<TRecord, TDimension extends string>(
    rows: readonly TRecord[],
    dimensions: readonly TDimension[],
    filter: FacetFilterStateType<TDimension>,
    accessors: FacetAccessorMapType<TRecord, TDimension>,
    dimension: TDimension
  ): ReadonlySet<string> {
    const accessor = accessors[dimension];
    if (accessor === undefined) { return new Set(); }
    const candidates = FacetedDiscovery.apply(rows, dimensions, copyWith(filter, dimension, null), accessors);
    const result = new Set<string>();
    for (const row of candidates) {
      const value = accessor(row);
      if (value !== null) { result.add(value); }
    }
    return result;
  }

  static resolveFilterState<TRecord, TDimension extends string>(
    rows: readonly TRecord[],
    dimensions: readonly TDimension[],
    accessors: FacetAccessorMapType<TRecord, TDimension>,
    proposed: FacetFilterStateType<TDimension>,
    changedDimension: TDimension
  ): FacetFilterStateType<TDimension> {
    const { 'filter': relaxed, widened } = FacetedDiscovery.relax(rows, dimensions, accessors, proposed, changedDimension);
    const skip = new Set<TDimension>([changedDimension]);
    if (widened !== null) { skip.add(widened); }
    return FacetedDiscovery.autoNarrow(rows, dimensions, accessors, relaxed, skip);
  }

  private static autoNarrow<TRecord, TDimension extends string>(
    rows: readonly TRecord[],
    dimensions: readonly TDimension[],
    accessors: FacetAccessorMapType<TRecord, TDimension>,
    filter: FacetFilterStateType<TDimension>,
    skip: ReadonlySet<TDimension>
  ): FacetFilterStateType<TDimension> {
    let current = filter;
    for (const dimension of dimensions) {
      if (skip.has(dimension)) { continue; }
      const validValues = FacetedDiscovery.facetOptions(rows, dimensions, current, accessors, dimension);
      if (validValues.size === 0) { continue; }

      if (!isActive(current, dimension)) {
        const universe = FacetedDiscovery.facetOptions(rows, dimensions, {}, accessors, dimension);
        if (validValues.size < universe.size) { current = copyWith(current, dimension, validValues); }
        continue;
      }

      const currentSelection = selectionSet(current, dimension);
      const intersection = new Set([...currentSelection].filter((value) => { const result = validValues.has(value);
        return result; }));
      if (intersection.size < currentSelection.size) { current = copyWith(current, dimension, intersection); }
    }
    return current;
  }

  private static isEmptyResult<TRecord, TDimension extends string>(
    rows: readonly TRecord[],
    dimensions: readonly TDimension[],
    accessors: FacetAccessorMapType<TRecord, TDimension>,
    filter: FacetFilterStateType<TDimension>
  ): boolean {
    return FacetedDiscovery.apply(rows, dimensions, filter, accessors).length === 0;
  }

  private static relax<TRecord, TDimension extends string>(
    rows: readonly TRecord[],
    dimensions: readonly TDimension[],
    accessors: FacetAccessorMapType<TRecord, TDimension>,
    proposed: FacetFilterStateType<TDimension>,
    changedDimension: TDimension
  ): { readonly 'filter': FacetFilterStateType<TDimension>; readonly 'widened': TDimension | null } {
    if (!FacetedDiscovery.isEmptyResult(rows, dimensions, accessors, proposed)) {
      return { 'filter': proposed, 'widened': null };
    }

    for (const dimension of dimensions) {
      if (dimension === changedDimension || !isActive(proposed, dimension)) { continue; }
      const candidateValues = FacetedDiscovery.facetOptions(rows, dimensions, copyWith(proposed, dimension, null), accessors, dimension);
      if (candidateValues.size === 0) { continue; }
      const widenedValues = new Set([...selectionSet(proposed, dimension), ...candidateValues]);
      const test = copyWith(proposed, dimension, widenedValues);
      if (!FacetedDiscovery.isEmptyResult(rows, dimensions, accessors, test)) {
        return { 'filter': test, 'widened': dimension };
      }
    }

    return { 'filter': proposed, 'widened': null };
  }
}
