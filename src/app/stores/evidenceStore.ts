/**
 * evidenceStore — lazily-loaded evidence / provenance / drilldown for the
 * selected pocket. Cold path: populated by `query:result` messages (RT-3).
 * Never queried in a render loop (GRAPH-STORE §1 / MAP-4).
 *
 * @module
 */

import { create } from 'zustand';

import type { Protocol } from '../worker/protocol.js';

type EvidenceLoadStateType =
  | { 'message': string; 'status': 'error' }
  | { 'status': 'idle' }
  | { 'evidence': Protocol.EvidencePayloadType; 'status': 'loaded' }
  | { 'queryId': string; 'status': 'loading' };

type EvidenceStateType = {
  'byPocketId': Map<string, Protocol.EvidencePayloadType>;
  'clear': () => void;

  'loadState': EvidenceLoadStateType;
  'receiveError': (queryId: string, message: string) => void;
  'receiveResult': (queryId: string, payload: Protocol.EvidencePayloadType | null) => void;
  'requestEvidence': (pocketId: string, queryId: string) => void;
};

export const useEvidenceStore = create<EvidenceStateType>()((set) => {return {
  'byPocketId': new Map(),
  'clear': () => {
    set({ 'byPocketId': new Map(), 'loadState': { 'status': 'idle' } });
  },

  'loadState': { 'status': 'idle' },

  'receiveError': (_queryId, message) => {
    set({ 'loadState': { 'message': message, 'status': 'error' } });
  },

  'receiveResult': (_queryId, payload) => {
    if (payload === null) {
      set({ 'loadState': { 'status': 'idle' } });
      return;
    }
    set((state) => {
      const next = new Map(state.byPocketId);
      next.set(payload.pocketId, payload);
      return {
        'byPocketId': next,
        'loadState': { 'evidence': payload, 'status': 'loaded' }
      };
    });
  },

  'requestEvidence': (_pocketId, queryId) => {
    set({ 'loadState': { 'queryId': queryId, 'status': 'loading' } });
  }
};});
