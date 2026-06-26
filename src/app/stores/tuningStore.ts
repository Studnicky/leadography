/**
 * tuningStore — operator-adjustable scoring thresholds and dimension weights
 * (S6 / FIU-9). Retuning re-scores from retained aggregates without
 * re-ingesting. Never minimized — calibration knobs are required (CLAUDE.md).
 *
 * @module
 */

import { create } from 'zustand';

import type { Protocol } from '../worker/protocol.js';

type TuningStateType = {
  'reset': () => void;
  'setThresholds': (thresholds: Protocol.TierThresholdsType) => void;

  'setWeights': (weights: Protocol.DimensionWeightsType) => void;
  'thresholds': Protocol.TierThresholdsType;
  'weights': Protocol.DimensionWeightsType;
};

const DEFAULT_THRESHOLDS: Protocol.TierThresholdsType = {
  'poisonFloor': 0.3,
  'scaleFloor': 0.75,
  'watchFloor': 0.5
};

const DEFAULT_WEIGHTS: Protocol.DimensionWeightsType = {
  'device': 0.1,
  'geo': 0.3,
  'offer': 0.2,
  'page': 0.15,
  'source': 0.2,
  'time': 0.05
};

export const useTuningStore = create<TuningStateType>()((set) => {return {
  'reset': () => {
    set({ 'thresholds': DEFAULT_THRESHOLDS, 'weights': DEFAULT_WEIGHTS });
  },
  'setThresholds': (thresholds) => {
    set({ 'thresholds': thresholds });
  },

  'setWeights': (weights) => {
    set({ 'weights': weights });
  },

  'thresholds': DEFAULT_THRESHOLDS,

  'weights': DEFAULT_WEIGHTS
};});
