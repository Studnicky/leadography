/**
 * PocketsPanel — flagged-pockets list + evidence pane.
 *
 * @module
 */

import React, { useMemo } from 'react';

import type { Protocol } from '../worker/protocol.js';

import { DrillDownConfig } from '../../drilldown/schema/DrillDownConfig.js';
import { shallowEqual } from '../react/shallowEqual.js';
import { useAppSelector } from '../react/useAppSelector.js';
import { useDispatch } from '../react/useDispatch.js';
import { Badge } from '../ui/badge.js';
import { Spinner } from '../ui/Spinner.js';
import { TermHint } from '../vocab/TermHint.js';
import { TierVocab } from '../vocab/TierVocab.js';
import { BottomPanelLayout } from './BottomPanelLayout.js';
import { EvidenceView } from './EvidenceView.js';
import { IngestLoadState } from './IngestLoadState.js';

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
      <span className="type-value">{pocket.h3Cell}</span>
      <span className="type-label">{pocket.source ?? 'all'} · {pocket.daypart ?? 'all day'}</span>
      <div className="flex items-center justify-between">
        <Badge className={tierBadgeClass(pocket.tier)}>{tierEntry.label}</Badge>
        <div className="flex flex-col items-end gap-0">
          <span className="type-value text-right">{pocket.count.toLocaleString()} leads</span>
          <span className="type-value text-right">score {(pocket.score * 100).toFixed(0)}%</span>
        </div>
      </div>
    </li>
  );
}

export function PocketsPanel(): React.JSX.Element {
  const { phase, pockets, selectedPocketId } = useAppSelector(
    (s) => {return { 'phase': s.stage.phase, 'pockets': s.pockets, 'selectedPocketId': s.selectedPocketId };},
    shallowEqual
  );
  const sortedPockets = useMemo(
    () => {
      const result = Array.from(pockets.values()).sort((a, b) => {return b.score - a.score;});
      return result;
    },
    [pockets]
  );
  const tierCounts = useMemo(() => {
    const result = TierCounts.compute(pockets);
    return result;
  }, [pockets]);

  if (pockets.size === 0) {
    const isLoading = IngestLoadState.isLoading(phase);
    return (
      <BottomPanelLayout
        utility={<span className="type-label">{isLoading ? 'Scoring pockets…' : 'No pockets yet.'}</span>}
        table={
          <div className="flex items-center justify-center h-full text-[var(--foreground-muted)] text-[13px]">
            {isLoading ? <Spinner label="Loading pockets…" /> : <p>No pockets flagged yet.</p>}
          </div>
        }
      />
    );
  }

  return (
    <BottomPanelLayout
      chart={<EvidenceView />}
      utility={
        <div className="flex flex-col gap-2">
          <h3 className="type-section">
            <TermHint term="pocket">Pockets</TermHint> by <TermHint term="tier">Tier</TermHint>
          </h3>
          {TierVocab.all().map(({ action, label, tier }) => {return (
            <div key={tier} className="flex flex-col items-start gap-0.5">
              <Badge className={tierBadgeClass(tier)}>
                {label} · {tierCounts[tier]}
              </Badge>
              <span className="type-hint leading-tight">{action}</span>
            </div>
          );})}
        </div>
      }
      table={
        <ul role="listbox" aria-label="Flagged pockets" className="divide-y divide-[var(--border-subtle)]">
          {sortedPockets.map(pocket => {return (
            <PocketRow
              key={pocket.pocketId}
              pocket={pocket}
              isSelected={pocket.pocketId === selectedPocketId}
            />
          );})}
        </ul>
      }
    />
  );
}
