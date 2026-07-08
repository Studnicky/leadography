import type { DrillDownConfig } from '../../drilldown/schema/DrillDownConfig.js';
import type { AppEventType } from '../machine/AppEvent.js';
import type { Protocol } from '../worker/protocol.js';

import { DrilldownScope } from '../drilldown/DrilldownScope.js';
import { GeoFilter } from './GeoFilter.js';

type ActionArgsType = {
  readonly 'drilldownConfig': DrillDownConfig.Type;
  readonly 'drilldownScope': Protocol.DrilldownScopeType | null;
  readonly 'groupBy': readonly string[];
};

export class MapStatRailActions {
  static mappedLeads(args: ActionArgsType): readonly AppEventType[] {
    return MapStatRailActions.#withScope(args, {
      'mutate': (current) => {
        return { ...current, 'geo': new Set([GeoFilter.GEO_RESOLVED]) };
      },
      'queryIdPrefix': 'dd-stat-mapped'
    });
  }

  static profitableLeads(args: ActionArgsType): readonly AppEventType[] {
    return MapStatRailActions.#withTier(args, 'scale');
  }

  static poisonLeads(args: ActionArgsType): readonly AppEventType[] {
    return MapStatRailActions.#withTier(args, 'poison');
  }

  static unresolvedPockets(args: ActionArgsType): readonly AppEventType[] {
    return MapStatRailActions.#withScope(args, {
      'mutate': (current) => {
        return { ...current, 'geo': new Set([GeoFilter.GEO_UNRESOLVED]) };
      },
      'queryIdPrefix': 'dd-stat-unresolved'
    });
  }

  static #withTier(args: ActionArgsType, tier: Protocol.LeadTierType): readonly AppEventType[] {
    return MapStatRailActions.#withScope(args, {
      'mutate': (current) => {
        return {
          ...current,
          'tier': {
            'poison': tier === 'poison',
            'scale': tier === 'scale',
            'uncertain': tier === 'uncertain',
            'watchlist': tier === 'watchlist'
          }
        };
      },
      'queryIdPrefix': `dd-stat-tier-${tier}`
    });
  }

  static #withScope(
    args: ActionArgsType,
    input: {
      readonly 'mutate': (current: ReturnType<typeof DrilldownScope.filterState>) => ReturnType<typeof DrilldownScope.filterState>;
      readonly 'queryIdPrefix': string;
    }
  ): readonly AppEventType[] {
    const current = DrilldownScope.filterState(args.drilldownScope);
    return [
      {
        'drilldownConfig': DrilldownScope.configForGrouping(args.groupBy, args.drilldownConfig),
        'queryId': `${input.queryIdPrefix}-${Date.now()}`,
        'scope': DrilldownScope.fromFilterState(input.mutate(current)),
        'type': 'RUN_DRILLDOWN'
      },
      { 'tab': 'pockets', 'type': 'SET_BOTTOM_TAB' }
    ];
  }
}
