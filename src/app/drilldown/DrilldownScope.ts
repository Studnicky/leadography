/**
 * DrilldownScope - canonical builders for worker drilldown scopes.
 *
 * @module
 */

import type { SharedDataFilterCombinedType } from '../lib/SharedDataFilterCombinedType.js';
import type { SharedDataFilterDimensionType } from '../lib/SharedDataFilterDimensionType.js';
import type { SharedDataFilterFieldMapType } from '../lib/SharedDataFilterFieldMapType.js';
import type { Protocol } from '../worker/protocol.js';

import { DrillDown } from '../../drilldown/modules/DrillDown.js';
import { DrillDownConfig } from '../../drilldown/schema/DrillDownConfig.js';
import { isDateRange } from '../../drilldown/typeguards/index.js';
import { CountryName } from '../vocab/CountryName.js';

const TIER_ORDER: readonly Protocol.LeadTierType[] = ['poison', 'scale', 'uncertain', 'watchlist'];
const FILTER_DIMENSION_ORDER: readonly SharedDataFilterDimensionType[] = ['tier', 'country', 'device', 'source', 'geo'];
const DRILLDOWN = new DrillDown();

class ScopeArray {
  static set(values: ReadonlySet<string> | null): string[] | null {
    if (values === null) { return null; }
    return [...values].sort();
  }
}

function tierSelectionToArray(tier: SharedDataFilterCombinedType['tier']): Protocol.LeadTierType[] | null {
  const selected = TIER_ORDER.filter((value) => { const result = tier[value];
    return result; });
  return selected.length === TIER_ORDER.length ? null : selected;
}

function isOpen(scope: Protocol.DrilldownFilterScopeType): boolean {
  return scope.country === null
    && scope.device === null
    && scope.geo === null
    && scope.source === null
    && scope.tier === null;
}

function countActive(scope: Protocol.DrilldownFilterScopeType): number {
  const result = [
    scope.country,
    scope.device,
    scope.geo,
    scope.source,
    scope.tier
  ].filter((values) => { return values !== null; }).length;
  return result;
}

function valuesLabel(label: string, values: readonly string[] | null): string | null {
  if (values === null) { return null; }
  if (values.length === 0) { return `${label} none`; }
  if (values.length <= 2) { return `${label} ${values.join(', ')}`; }
  return `${label} ${values.slice(0, 2).join(', ')} +${(values.length - 2).toString()}`;
}

function visitDateRange(node: Protocol.DrilldownGroupNodeType | null, bounds: { 'end': number | null; 'start': number | null }): void {
  if (node === null) {
    return;
  }
  const richValue = node.richValue;
  if (richValue !== null && richValue !== undefined && isDateRange(richValue)) {
    const startMs = new Date(richValue.after).getTime();
    const endMs = new Date(richValue.before).getTime() - 1;
    if (Number.isFinite(startMs)) {
      bounds.start = bounds.start === null ? startMs : Math.min(bounds.start, startMs);
    }
    if (Number.isFinite(endMs)) {
      bounds.end = bounds.end === null ? endMs : Math.max(bounds.end, endMs);
    }
  }
  for (const child of node.grouped ?? []) {
    visitDateRange(child, bounds);
  }
}

function passesAllowList(value: string | null, allowList: ReadonlySet<string> | null): boolean {
  if (allowList === null || value === null) { return true; }
  return allowList.has(value);
}

class Filter {
  static apply<T>(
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
}

function tierKeysOf(tier: SharedDataFilterCombinedType['tier']): (keyof SharedDataFilterCombinedType['tier'])[] {
  const result = Object.keys(tier) as (keyof SharedDataFilterCombinedType['tier'])[];
  return result;
}

function tierEnabledSet(tier: SharedDataFilterCombinedType['tier']): ReadonlySet<string> {
  const result = new Set<string>();
  for (const key of tierKeysOf(tier)) {
    if (tier[key]) {
      result.add(key);
    }
  }
  return result;
}

function tierRecordFrom(
  keys: readonly (keyof SharedDataFilterCombinedType['tier'])[],
  enabled: ReadonlySet<string>
): SharedDataFilterCombinedType['tier'] {
  const result = {} as SharedDataFilterCombinedType['tier'];
  for (const key of keys) {
    result[key] = enabled.has(key);
  }
  return result;
}

class FacetState {
  static to(filter: SharedDataFilterCombinedType): Partial<Record<SharedDataFilterDimensionType, ReadonlySet<string> | null>> {
    return {
      'country': filter.country,
      'device': filter.device,
      'geo': filter.geo,
      'source': filter.source,
      'tier': tierEnabledSet(filter.tier).size === tierKeysOf(filter.tier).length ? null : tierEnabledSet(filter.tier)
    };
  }

  static from(state: Partial<Record<SharedDataFilterDimensionType, ReadonlySet<string> | null>>): SharedDataFilterCombinedType {
    const tierKeys = TIER_ORDER;
    const tierSelection = state.tier ?? new Set(tierKeys);
    return {
      'country': state.country ?? null,
      'device': state.device ?? null,
      'geo': state.geo ?? null,
      'source': state.source ?? null,
      'tier': tierRecordFrom(tierKeys, tierSelection)
    };
  }
}

class FacetAccessors {
  static to<T>(fieldMap: SharedDataFilterFieldMapType<T>): Partial<Record<SharedDataFilterDimensionType, (row: T) => string | null>> {
    const result = fieldMap;
    return result;
  }
}

function uniqueSorted(values: Iterable<string>): string[] {
  const result = [...new Set([...values].filter((value) => { return value !== ''; }))].sort();
  return result;
}

class ScopeFields {
  static filter(filter: SharedDataFilterCombinedType): Omit<Protocol.DrilldownFilterScopeType, 'kind'> {
    return {
      'country': ScopeArray.set(filter.country),
      'device': ScopeArray.set(filter.device),
      'geo': ScopeArray.set(filter.geo),
      'projection': null,
      'source': ScopeArray.set(filter.source),
      'tier': tierSelectionToArray(filter.tier)
    };
  }
}

type PocketScopeOptionsType = {
  readonly 'filter'?: SharedDataFilterCombinedType;
  readonly 'projection'?: Protocol.DrilldownProjectionScopeType | null;
};

type SinglePocketScopeOptionsType = {
  readonly 'projection'?: Protocol.DrilldownProjectionScopeType | null;
};

export class DrilldownScope {
  static all(): Protocol.DrilldownScopeType {
    return {
      'country': null,
      'device': null,
      'geo': null,
      'kind': 'filters',
      'projection': null,
      'source': null,
      'tier': null
    };
  }

  static configForGrouping(groupBy: readonly string[]): DrillDownConfig.Type;
  static configForGrouping(groupBy: readonly string[], base: DrillDownConfig.Type): DrillDownConfig.Type;
  static configForGrouping(groupBy: readonly string[], base: DrillDownConfig.Type = DrillDownConfig.DEFAULT): DrillDownConfig.Type {
    if (groupBy.length === 0) {
      if (base === DrillDownConfig.DEFAULT) {
        return DrillDownConfig.DEFAULT;
      }
      const { 'maxDepth': _maxDepth, 'propertyPriority': _ignored, ...rest } = base;
      return rest;
    }
    const { 'propertyPriority': _ignored, ...rest } = base;
    return {
      ...rest,
      'maxDepth': groupBy.length,
      'propertyPriority': [...groupBy]
    };
  }

  static country(country: string): Protocol.DrilldownScopeType {
    return {
      'country': [country.toUpperCase()],
      'device': null,
      'geo': null,
      'kind': 'filters',
      'projection': null,
      'source': null,
      'tier': null
    };
  }

  static dateWindow(tree: Protocol.DrilldownGroupNodeType | null): { 'end': number | null; 'start': number | null } {
    const bounds = { 'end': null, 'start': null };
    visitDateRange(tree, bounds);
    return bounds;
  }

  static filterState(scope: Protocol.DrilldownScopeType | null): SharedDataFilterCombinedType {
    if (scope === null || scope.kind === 'pocket') {
      return {
        'country': null,
        'device': null,
        'geo': null,
        'source': null,
        'tier': {
          'poison': true,
          'scale': true,
          'uncertain': true,
          'watchlist': true
        }
      };
    }
    return {
      'country': scope.country === null ? null : new Set(scope.country),
      'device': scope.device === null ? null : new Set(scope.device),
      'geo': scope.geo === null ? null : new Set(scope.geo),
      'source': scope.source === null ? null : new Set(scope.source),
      'tier': {
        'poison': scope.tier === null || scope.tier.includes('poison'),
        'scale': scope.tier === null || scope.tier.includes('scale'),
        'uncertain': scope.tier === null || scope.tier.includes('uncertain'),
        'watchlist': scope.tier === null || scope.tier.includes('watchlist')
      }
    };
  }

  static sharedFilter(scope: Protocol.DrilldownScopeType | null): Pick<SharedDataFilterCombinedType, 'country' | 'device' | 'geo' | 'source'> {
    const combined = DrilldownScope.filterState(scope);
    return {
      'country': combined.country,
      'device': combined.device,
      'geo': combined.geo,
      'source': combined.source
    };
  }

  static tierSelection(scope: Protocol.DrilldownScopeType | null): SharedDataFilterCombinedType['tier'] {
    const result = DrilldownScope.filterState(scope).tier;
    return result;
  }

  static apply<T>(
    rows: readonly T[],
    scope: Protocol.DrilldownScopeType | null,
    fieldMap: SharedDataFilterFieldMapType<T>,
    pocketIdOf?: (row: T) => string | null | undefined
  ): T[] {
    if (scope === null) {
      return [...rows];
    }
    if (scope.kind === 'pocket') {
      if (pocketIdOf === undefined) {
        return [...rows];
      }
      return rows.filter((row) => { return pocketIdOf(row) === scope.pocketId; });
    }
    if (scope.kind === 'pockets') {
      const scopedRows = pocketIdOf === undefined
        ? rows
        : rows.filter((row) => { const id = pocketIdOf(row);
          return id !== null && id !== undefined && scope.pocketIds.includes(id); });
      return Filter.apply(scopedRows, DrilldownScope.filterState(scope), fieldMap);
    }
    return Filter.apply(rows, DrilldownScope.filterState(scope), fieldMap);
  }

  static facetOptions<T>(
    rows: readonly T[],
    filterState: SharedDataFilterCombinedType,
    fieldMap: SharedDataFilterFieldMapType<T>,
    dimension: SharedDataFilterDimensionType
  ): ReadonlySet<string> {
    const result = DRILLDOWN.facetOptions(
      rows,
      FILTER_DIMENSION_ORDER,
      FacetState.to(filterState),
      FacetAccessors.to(fieldMap),
      dimension
    );
    return result;
  }

  static resolveFilterState<T>(
    rows: readonly T[],
    fieldMap: SharedDataFilterFieldMapType<T>,
    proposed: SharedDataFilterCombinedType,
    changedDimension: SharedDataFilterDimensionType
  ): SharedDataFilterCombinedType {
    const result = DRILLDOWN.resolveFilterState(
      rows,
      FILTER_DIMENSION_ORDER,
      FacetAccessors.to(fieldMap),
      FacetState.to(proposed),
      changedDimension
    );
    return FacetState.from(result);
  }

  static fromFilterState(filter: SharedDataFilterCombinedType): Protocol.DrilldownFilterScopeType {
    return {
      ...ScopeFields.filter(filter),
      'kind': 'filters'
    };
  }

  static pockets(
    pocketIds: Iterable<string>,
    options: PocketScopeOptionsType = {}
  ): Protocol.DrilldownPocketSetScopeType {
    return {
      ...ScopeFields.filter(options.filter ?? DrilldownScope.filterState(null)),
      'kind': 'pockets',
      'pocketIds': uniqueSorted(pocketIds),
      'projection': options.projection ?? null
    };
  }

  static pocket(
    pocketId: string,
    options: SinglePocketScopeOptionsType = {}
  ): Protocol.DrilldownPocketScopeType {
    return {
      'kind': 'pocket',
      'pocketId': pocketId,
      'projection': options.projection ?? null
    };
  }

  static isCountryOnly(scope: Protocol.DrilldownScopeType | null, country: string): boolean {
    if (scope?.kind !== 'filters') { return false; }
    return countActive(scope) === 1
      && scope.country !== null
      && scope.country.length === 1
      && scope.country[0] === country.toUpperCase();
  }

  static label(scope: Protocol.DrilldownScopeType): string {
    if (scope.kind === 'pocket') { return scope.pocketId; }
    if (scope.kind === 'pockets') { return `${scope.pocketIds.length.toLocaleString()} selected pockets`; }
    if (isOpen(scope)) { return 'All records'; }
    if (DrilldownScope.isCountryOnly(scope, scope.country?.[0] ?? '')) {
      return CountryName.label(scope.country?.[0] ?? '');
    }
    const parts = [
      valuesLabel('Country', scope.country),
      valuesLabel('Device', scope.device),
      valuesLabel('Geo', scope.geo),
      valuesLabel('Source', scope.source),
      valuesLabel('Tier', scope.tier)
    ].filter((part): part is string => { return part !== null; });
    return parts.length === 0 ? 'Filtered records' : `Filtered records: ${parts.join('; ')}`;
  }

  static signature(scope: Protocol.DrilldownScopeType): string {
    const result = JSON.stringify(scope);
    return result;
  }
}
