/**
 * MapStatRail — compact map-adjacent counter row: mapped leads, profitable
 * (scale-tier) leads, poison-tier leads, and pockets with unresolved geo.
 * Each stat is a clickable link that updates the drilldown scope for the
 * clicked tier where one applies — and, for "unknown region", updates the
 * cross-panel `geo` shared filter dimension to `GeoFilter.GEO_UNRESOLVED`,
 * since geo resolution is orthogonal to tier.
 *
 * Sourced entirely from the existing `s.pockets` aggregate — no new pipeline
 * stage, mirrors the same tier/geo partitioning `PocketsPanel`'s tier badges
 * and `GeoFilter`'s plottable/unresolvable split already use.
 *
 * @module
 */

import type React from 'react';

import type { Protocol } from '../worker/protocol.js';

import { DrilldownScope } from '../drilldown/DrilldownScope.js';
import { useAppSelector } from '../react/useAppSelector.js';
import { useDispatch } from '../react/useDispatch.js';
import { Button } from '../ui/button.js';
import { GeoFilter } from './GeoFilter.js';
import { MapOverlayControl } from './MapOverlayControl.js';

// Same top offset as MapLegend's toggle — equal visual weight, opposite
// corner family (top-center, the map stage's only unoccupied top slot: MapLegend
// + the record-LOD chip own top-left, the mode-switcher/D-pad/Experiments
// launcher own top-right).
const STAT_RAIL_TOP_PX = 12;

type StatsType = {
  'mappedLeads': number;
  'poisonLeads': number;
  'profitableLeads': number;
  'unresolvedPockets': number;
};

class PocketStats {
  static compute(pockets: ReadonlyMap<string, Protocol.GeoSegmentMetricsType>): StatsType {
    const { plottable, unresolvable } = GeoFilter.partition(Array.from(pockets.values()));
    let mappedLeads = 0;
    let profitableLeads = 0;
    let poisonLeads = 0;
    for (const pocket of plottable) {
      mappedLeads += pocket.count;
      if (pocket.tier === 'scale') { profitableLeads += pocket.count; }
      if (pocket.tier === 'poison') { poisonLeads += pocket.count; }
    }
    return {
      'mappedLeads': mappedLeads,
      'poisonLeads': poisonLeads,
      'profitableLeads': profitableLeads,
      'unresolvedPockets': unresolvable.length
    };
  }
}

type StatItemPropsType = {
  readonly 'color'?: string;
  readonly 'label': string;
  readonly 'onClick': () => void;
  readonly 'title': string;
  readonly 'value': number;
};

function StatItem({ color, label, onClick, title, value }: StatItemPropsType): React.JSX.Element {
  return (
    <Button
      type='button'
      variant='link'
      onClick={onClick}
      title={title}
      className='h-auto p-0 flex items-baseline gap-1 whitespace-nowrap no-underline hover:no-underline'
    >
      <span className='text-xs font-semibold' style={color !== undefined ? { 'color': color } : undefined}>
        {value.toLocaleString()}
      </span>
      <span className='text-[10px] text-[var(--foreground-muted)]'>{label}</span>
    </Button>
  );
}

/** Compact map-adjacent counter row sourced from the live pocket aggregates. */
export function MapStatRail(): React.JSX.Element | null {
  const { drilldownConfig, drilldownScope, groupBy, pockets } = useAppSelector((s) => {
    return { 'drilldownConfig': s.drilldownConfig, 'drilldownScope': s.drilldownScope, 'groupBy': s.groupBy, 'pockets': s.pockets };
  });
  const dispatch = useDispatch();

  if (pockets.size === 0) {
    return null;
  }

  const stats = PocketStats.compute(pockets);

  const runFilterScope = (scope: Protocol.DrilldownScopeType, queryIdPrefix: string): void => {
    dispatch({
      'drilldownConfig': DrilldownScope.configForGrouping(groupBy, drilldownConfig),
      'queryId': `${queryIdPrefix}-${Date.now()}`,
      'scope': scope,
      'type': 'RUN_DRILLDOWN'
    });
  };

  const isolateTier = (tier: Protocol.LeadTierType): void => {
    const current = DrilldownScope.filterState(drilldownScope);
    runFilterScope(DrilldownScope.fromFilterState({
      ...current,
      'tier': {
        'poison': tier === 'poison',
        'scale': tier === 'scale',
        'uncertain': tier === 'uncertain',
        'watchlist': tier === 'watchlist'
      }
    }), `dd-stat-tier-${tier}`);
  };

  const isolateResolvedGeo = (): void => {
    const current = DrilldownScope.filterState(drilldownScope);
    runFilterScope(DrilldownScope.fromFilterState({
      ...current,
      'geo': new Set([GeoFilter.GEO_RESOLVED])
    }), 'dd-stat-mapped');
  };

  const isolateUnresolvedGeo = (): void => {
    const current = DrilldownScope.filterState(drilldownScope);
    runFilterScope(DrilldownScope.fromFilterState({
      ...current,
      'geo': new Set([GeoFilter.GEO_UNRESOLVED])
    }), 'dd-stat-unresolved');
  };

  const showAllPockets = (): void => {
    dispatch({ 'tab': 'pockets', 'type': 'SET_BOTTOM_TAB' });
  };

  return (
    <MapOverlayControl position='center' topPx={STAT_RAIL_TOP_PX}>
      <div className='flex items-center gap-3 px-1'>
        <StatItem
          label='mapped leads'
          value={stats.mappedLeads}
          title='View mapped pockets'
          onClick={() => { isolateResolvedGeo(); showAllPockets(); }}
        />
        <span className='text-[var(--border)]'>|</span>
        <StatItem
          color='var(--tier-scale)'
          label='profitable'
          value={stats.profitableLeads}
          title='View profitable (scale-tier) pockets'
          onClick={() => { isolateTier('scale'); showAllPockets(); }}
        />
        <span className='text-[var(--border)]'>|</span>
        <StatItem
          color='var(--tier-poison)'
          label='poison'
          value={stats.poisonLeads}
          title='View poison-tier pockets'
          onClick={() => { isolateTier('poison'); showAllPockets(); }}
        />
        <span className='text-[var(--border)]'>|</span>
        <StatItem
          label='unknown region'
          value={stats.unresolvedPockets}
          title='View pockets with unresolved geo'
          onClick={() => { isolateUnresolvedGeo(); showAllPockets(); }}
        />
      </div>
    </MapOverlayControl>
  );
}
