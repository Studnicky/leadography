/**
 * insightStore — named insight preset catalog and last query result (S7).
 *
 * Fed by `insight:catalog` and `insight:result` messages from the worker.
 * The panel reads `catalog` to render preset buttons and `lastResult` to
 * render the returned table. `pendingPreset` / `pendingQueryId` correlate
 * the async reply with the originating click.
 *
 * @module
 */

import { create } from 'zustand';

import type { Protocol } from '../worker/protocol.js';

type InsightResultType = {
  'columns': string[];
  'preset': string;
  'rows': Protocol.InsightRowType[];
};

type InsightStateType = {
  'catalog': Protocol.PresetSummaryType[];
  'clear': () => void;
  'lastResult': InsightResultType | null;
  'pendingPreset': null | string;
  'pendingQueryId': null | string;
  'setCatalog': (presets: Protocol.PresetSummaryType[]) => void;
  'setPending': (preset: null | string, queryId: null | string) => void;
  'setResult': (preset: string, columns: string[], rows: Protocol.InsightRowType[]) => void;
};

export const useInsightStore = create<InsightStateType>()((set) => {
  return {
    'catalog': [],
    'clear': () => {
      set({ 'catalog': [], 'lastResult': null, 'pendingPreset': null, 'pendingQueryId': null });
    },
    'lastResult': null,
    'pendingPreset': null,
    'pendingQueryId': null,
    'setCatalog': (presets) => {
      set({ 'catalog': presets });
    },
    'setPending': (preset, queryId) => {
      set({ 'pendingPreset': preset, 'pendingQueryId': queryId });
    },
    'setResult': (preset, columns, rows) => {
      set({ 'lastResult': { 'columns': columns, 'preset': preset, 'rows': rows }, 'pendingPreset': null, 'pendingQueryId': null });
    }
  };
});
