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

function PocketRow({ isSelected, pocket }: PocketRowPropsType): React.JSX.Element {
  const dispatch = useDispatch();
  return (
    <li
      role="option"
      aria-selected={isSelected}
      onClick={() => {
        dispatch({ 'pocketId': pocket.pocketId, 'queryId': `ev-${Date.now()}`, 'type': 'SELECT_POCKET' });
        dispatch({ 'drilldownConfig': DrillDownConfig.DEFAULT, 'pocketId': pocket.pocketId, 'queryId': `dd-${Date.now()}`, 'type': 'RUN_DRILLDOWN' });
      }}
    >
      <span>{pocket.h3Cell}</span>
      <span>{pocket.source ?? 'all'} · {pocket.daypart ?? 'all day'}</span>
      <span>{pocket.tier}</span>
      <span>{pocket.count.toLocaleString()} leads</span>
    </li>
  );
}

export function PocketsPanel(): React.JSX.Element {
  const state = useAppState();
  const sortedPockets = Array.from(state.pockets.values()).sort((a, b) => {return b.score - a.score;});
  const tierCounts = TierCounts.compute(state.pockets);
  return (
    <section aria-label="Pockets">
      <div>
        <span>P {tierCounts.poison}</span>
        <span>S {tierCounts.scale}</span>
        <span>U {tierCounts.uncertain}</span>
        <span>W {tierCounts.watchlist}</span>
      </div>
      <ul role="listbox" aria-label="Flagged pockets">
        {sortedPockets.map(pocket => {return (
          <PocketRow
            key={pocket.pocketId}
            pocket={pocket}
            isSelected={pocket.pocketId === state.selectedPocketId}
          />
        );})}
      </ul>
      <EvidenceView />
    </section>
  );
}
