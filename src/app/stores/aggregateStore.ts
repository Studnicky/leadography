/**
 * aggregateStore — pocket/cell aggregates driving the map, counters, and
 * pockets list. The hot path: patched incrementally by `aggregate:delta`
 * messages as rows are accepted; the map reads this on every animation frame.
 *
 * Updates are applied on an animation frame to keep the map at 60 fps (RT-3).
 *
 * @module
 */

import { create } from 'zustand';

import type { Protocol } from '../worker/protocol.js';

type TierCountsType = Record<Protocol.LeadTierType, number>;

type AggregateStateType = {
  'applyDelta': (pockets: Protocol.GeoSegmentMetricsType[]) => void;
  'clear': () => void;

  'pockets': Map<string, Protocol.GeoSegmentMetricsType>;
  'tierCounts': TierCountsType;
};

function recountTiers(pockets: Map<string, Protocol.GeoSegmentMetricsType>): TierCountsType {
  const counts: TierCountsType = { 'poison': 0, 'scale': 0, 'uncertain': 0, 'watchlist': 0 };
  for (const pocket of pockets.values()) {
    counts[pocket.tier] += 1;
  }
  return counts;
}

export const useAggregateStore = create<AggregateStateType>()((set) => {return {
  'applyDelta': (incomingPockets) => {
    set((state) => {
      const next = new Map(state.pockets);
      for (const pocket of incomingPockets) {
        next.set(pocket.pocketId, pocket);
      }
      return { 'pockets': next, 'tierCounts': recountTiers(next) };
    });
  },
  'clear': () => {
    set({
      'pockets': new Map(),
      'tierCounts': { 'poison': 0, 'scale': 0, 'uncertain': 0, 'watchlist': 0 }
    });
  },

  'pockets': new Map(),

  'tierCounts': { 'poison': 0, 'scale': 0, 'uncertain': 0, 'watchlist': 0 }
};});
