/**
 * rejectStore — captured bad / ambiguous rows for the inspector (S3).
 * Fed by `reject:row` messages from the worker (RT-3).
 *
 * @module
 */

import { create } from 'zustand';

import type { Protocol } from '../worker/protocol.js';

type RejectStateType = {
  'addRow': (row: Protocol.RejectedRowType) => void;
  'clear': () => void;

  'rows': Protocol.RejectedRowType[];
  'totalCount': number;
};

export const useRejectStore = create<RejectStateType>()((set) => {return {
  'addRow': (row) => {
    set((state) => {return { 'rows': [...state.rows, row], 'totalCount': state.totalCount + 1 };});
  },
  'clear': () => {
    set({ 'rows': [], 'totalCount': 0 });
  },

  'rows': [],

  'totalCount': 0
};});
