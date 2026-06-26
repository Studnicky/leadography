/**
 * viewStore — viewport, active filters (dimension slice), local-time window,
 * selected pocket. Serializable for shareable view state (FIU-11).
 *
 * Single source of truth for cross-panel synchronization (FRONTEND §7):
 * filter changes → map re-projects → pockets list re-ranks → pocket selection
 * → evidence pane + drilldown load.
 *
 * @module
 */

import { create } from 'zustand';

/** Local-time daypart window (pocket-local hours — FIU-6). */
type LocalTimeWindowType = {
  'endHour': number;   // 0–23 inclusive
  'startHour': number; // 0–23 inclusive
};

/**
 * Active dimension filters. Null means "all values accepted".
 * Serializable — store as plain object for shareable presets.
 */
type DimensionFiltersType = {
  'device': null | string;
  'offer': null | string;
  'page': null | string;
  'source': null | string;
};

/** The map viewport (matches maplibre-gl CameraOptions subset). */
type MapViewportType = {
  'bearing': number;
  'center': [number, number]; // [lng, lat]
  'pitch': number;
  'zoom': number;
};

type ViewStateType = {
  'filters': DimensionFiltersType;
  'localTimeWindow': LocalTimeWindowType | null;
  'reset': () => void;
  'selectedPocketId': null | string;

  'setFilters': (filters: Partial<DimensionFiltersType>) => void;
  'setLocalTimeWindow': (window: LocalTimeWindowType | null) => void;
  'setSelectedPocket': (pocketId: null | string) => void;
  'setViewport': (viewport: Partial<MapViewportType>) => void;
  'viewport': MapViewportType;
};

const DEFAULT_FILTERS: DimensionFiltersType = {
  'device': null,
  'offer': null,
  'page': null,
  'source': null
};

const DEFAULT_VIEWPORT: MapViewportType = {
  'bearing': 0,
  'center': [-98.35, 39.5],
  'pitch': 0,
  'zoom': 3
};

export const useViewStore = create<ViewStateType>()((set) => {return {
  'filters': DEFAULT_FILTERS,
  'localTimeWindow': null,
  'reset': () => {
    set({ 'filters': DEFAULT_FILTERS, 'localTimeWindow': null, 'selectedPocketId': null, 'viewport': DEFAULT_VIEWPORT });
  },
  'selectedPocketId': null,

  'setFilters': (partial) => {
    set((state) => {return { 'filters': { ...state.filters, ...partial } };});
  },

  'setLocalTimeWindow': (window) => {
    set({ 'localTimeWindow': window });
  },

  'setSelectedPocket': (pocketId) => {
    set({ 'selectedPocketId': pocketId });
  },

  'setViewport': (partial) => {
    set((state) => {return { 'viewport': { ...state.viewport, ...partial } };});
  },

  'viewport': DEFAULT_VIEWPORT
};});
