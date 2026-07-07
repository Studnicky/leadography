import type { SharedDataFilterCombinedType } from '../lib/SharedDataFilterCombinedType.js';
import type { Protocol } from '../worker/protocol.js';

import { DrillDownConfig } from '../../drilldown/schema/DrillDownConfig.js';
import { DrilldownDateWindow } from '../drilldown/DrilldownDateWindow.js';

const TIER_ORDER: readonly Protocol.LeadTierType[] = ['poison', 'scale', 'uncertain', 'watchlist'];

class ScopeArray {
  static set(values: ReadonlySet<string> | null): string[] | null {
    if (values === null) { return null; }
    return [...values].sort();
  }
}

function tierSelectionToArray(tier: SharedDataFilterCombinedType['tier']): Protocol.LeadTierType[] | null {
  const selected = TIER_ORDER.filter((value) => { return tier[value]; });
  return selected.length === TIER_ORDER.length ? null : selected;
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

export class MapDrilldownScope {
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

  static dateWindowFromConfig(config: DrillDownConfig.Type): {
    readonly 'end': number | null;
    readonly 'property': string | null;
    readonly 'start': number | null;
  } {
    return DrilldownDateWindow.fromConfig(config);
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

  static fromFilterState(filter: SharedDataFilterCombinedType): Protocol.DrilldownFilterScopeType {
    return {
      ...ScopeFields.filter(filter),
      'kind': 'filters'
    };
  }

  static pocket(
    pocketId: string,
    options: { readonly 'projection'?: Protocol.DrilldownProjectionScopeType | null } = {}
  ): Protocol.DrilldownPocketScopeType {
    return {
      'kind': 'pocket',
      'pocketId': pocketId,
      'projection': options.projection ?? null
    };
  }

  static sharedFilter(scope: Protocol.DrilldownScopeType | null): Pick<SharedDataFilterCombinedType, 'country' | 'device' | 'geo' | 'source'> {
    const combined = MapDrilldownScope.filterState(scope);
    return {
      'country': combined.country,
      'device': combined.device,
      'geo': combined.geo,
      'source': combined.source
    };
  }

  static signature(scope: Protocol.DrilldownScopeType): string {
    return JSON.stringify(scope);
  }
}
