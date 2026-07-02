/**
 * PocketsPanel — flagged-pockets list + evidence pane.
 *
 * @module
 */

import React from 'react';

import type { Protocol } from '../worker/protocol.js';

import { DrillDownConfig } from '../../drilldown/schema/DrillDownConfig.js';
import { useAppState } from '../react/useAppState.js';
import { useDispatch } from '../react/useDispatch.js';
import { Badge } from '../ui/badge.js';
import { TierVocab } from '../vocab/TierVocab.js';
import { EvidenceView } from './EvidenceView.js';

type TierCountsType = Record<Protocol.LeadTierType, number>;

class TierCounts {
  static compute(pockets: Map<string, Protocol.GeoSegmentMetricsType>): TierCountsType {
    const counts: TierCountsType = { 'poison': 0, 'scale': 0, 'uncertain': 0, 'watchlist': 0 };
    for (const pocket of pockets.values()) {
      counts[pocket.tier] += 1;
    }
    return counts;
  }
}

type PocketRowPropsType = {
  'isSelected': boolean;
  'pocket': Protocol.GeoSegmentMetricsType;
};

function tierBadgeClass(tier: Protocol.LeadTierType): string {
  const map: Record<Protocol.LeadTierType, string> = {
    'poison':    'bg-[var(--tier-poison)]/20 text-[var(--tier-poison)] border-transparent',
    'scale':     'bg-[var(--tier-scale)]/20 text-[var(--tier-scale)] border-transparent',
    'uncertain': 'bg-[var(--tier-uncertain)]/20 text-[var(--tier-uncertain)] border-transparent',
    'watchlist': 'bg-[var(--tier-watchlist)]/20 text-[var(--tier-watchlist)] border-transparent'
  };
  return map[tier];
}

function PocketRow({ isSelected, pocket }: PocketRowPropsType): React.JSX.Element {
  const dispatch = useDispatch();
  const tierEntry = TierVocab.get(pocket.tier);
  return (
    <li
      role="option"
      aria-selected={isSelected}
      className={[
        'px-3 py-2 cursor-pointer hover:bg-[var(--surface-raised)] flex flex-col gap-0.5',
        isSelected ? 'bg-[var(--surface-raised)] border-l-2 border-[var(--primary)]' : ''
      ].join(' ')}
      onClick={() => {
        dispatch({ 'pocketId': pocket.pocketId, 'queryId': `ev-${Date.now()}`, 'type': 'SELECT_POCKET' });
        dispatch({ 'drilldownConfig': DrillDownConfig.DEFAULT, 'pocketId': pocket.pocketId, 'queryId': `dd-${Date.now()}`, 'type': 'RUN_DRILLDOWN' });
        dispatch({ 'tab': 'drilldown', 'type': 'SET_BOTTOM_TAB' });
      }}
    >
      <span className="font-mono text-[11px] text-[var(--foreground-muted)]">{pocket.h3Cell}</span>
      <span className="text-[11px] text-[var(--foreground-muted)]">{pocket.source ?? 'all'} · {pocket.daypart ?? 'all day'}</span>
      <div className="flex items-center justify-between">
        <Badge className={tierBadgeClass(pocket.tier)}>{tierEntry.label}</Badge>
        <div className="flex flex-col items-end gap-0">
          <span className="text-[11px] font-mono text-right text-[var(--foreground)]">{pocket.count.toLocaleString()} leads</span>
          <span className="text-[10px] font-mono text-right text-[var(--foreground-muted)]">score {(pocket.score * 100).toFixed(0)}%</span>
        </div>
      </div>
    </li>
  );
}

export function PocketsPanel(): React.JSX.Element {
  const state = useAppState();
  const sortedPockets = Array.from(state.pockets.values()).sort((a, b) => {return b.score - a.score;});
  const tierCounts = TierCounts.compute(state.pockets);
  return (
    <section aria-label="Pockets">
      <div className="flex flex-wrap gap-x-3 gap-y-2 px-3 py-2 border-b border-[var(--border-subtle)]">
        {TierVocab.all().map(({ action, label, tier }) => {return (
          <div key={tier} className="flex flex-col items-start gap-0.5">
            <Badge className={tierBadgeClass(tier)}>
              {label} · {tierCounts[tier]}
            </Badge>
            <span className="text-[9px] text-[var(--foreground-muted)] leading-tight">{action}</span>
          </div>
        );})}
      </div>
      <ul role="listbox" aria-label="Flagged pockets" className="divide-y divide-[var(--border-subtle)] overflow-y-auto">
        {sortedPockets.map(pocket => {return (
          <PocketRow
            key={pocket.pocketId}
            pocket={pocket}
            isSelected={pocket.pocketId === state.selectedPocketId}
          />
        );})}
      </ul>
      <div className="border-t border-[var(--border)] pt-2">
        <EvidenceView />
      </div>
    </section>
  );
}
