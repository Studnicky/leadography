/**
 * drilldownStore — drilldown payload for the selected pocket (S5).
 *
 * Populated by `query:result` messages where query type is 'drilldown' (RT-3).
 * Read by DrilldownPanel to render the campaign → creative → page → offer table.
 * Never queried in a render loop (MAP-4).
 *
 * @module
 */

import { create } from 'zustand';

import type { Protocol } from '../worker/protocol.js';

type DrilldownStateType = {
  'byPocketId': Map<string, Protocol.DrilldownPayloadType>;
  'clear': () => void;
  'receiveResult': (payload: Protocol.DrilldownPayloadType | null) => void;
};

export const useDrilldownStore = create<DrilldownStateType>()((set) => {
  return {
    'byPocketId': new Map(),

    'clear': () => {
      set({ 'byPocketId': new Map() });
    },

    'receiveResult': (payload) => {
      if (payload === null) {
        return;
      }
      set((state) => {
        const next = new Map(state.byPocketId);
        next.set(payload.pocketId, payload);
        return { 'byPocketId': next };
      });
    }
  };
});
