/**
 * StorageKeys — central registry of all localStorage keys used by the app.
 *
 * Add new keys here so the full key surface is visible in one place.
 * Worker state (IndexedDB) lives in WorkerPersistence.KEYS — it is cleared
 * separately via the CLEAR FSM event → WorkerPersistence.clear() and is not
 * registered here.
 *
 * @module
 */

export const StorageKeys = {
  /** Which tab ('tiers' | 'types') is active in the open graph legend panel. */
  'GRAPH_LEGEND_ACTIVE_TAB': 'leadography-graph-legend-active-tab',
  /** Whether the graph legend panel is expanded (true) or collapsed to its toggle. */
  'GRAPH_LEGEND_OPEN': 'leadography-graph-legend-open',
  /** Per-provider API keys map. */
  'LLM_API_KEYS': 'leadography-llm-keys',
  /** User-chosen LLM provider, or "none" to disable. */
  'LLM_BACKEND': 'leadography-llm-backend',
  /** Per-provider preferred model name map. */
  'LLM_PREFERRED_MODELS': 'leadography-llm-preferred-models',
  /** Which tab ('tiers' | 'encodings') is active in the open map legend panel. */
  'MAP_LEGEND_ACTIVE_TAB': 'leadography-map-legend-active-tab',
  /** Whether the map legend panel is expanded (true) or collapsed to its toggle. */
  'MAP_LEGEND_OPEN': 'leadography-map-legend-open',
  /** MYRM durable recall: bounded conversation, app events, reasoning, and memory window. */
  'MYRM_MEMORY': 'leadography-myrm-memory',
  /** Myrm-driven onboarding state: { complete: boolean, step: number }. */
  'ONBOARDING': 'leadography-onboarding',
  /** User's chosen theme: { mode, schema, seed }, for cross-reload persistence. */
  'THEME': 'leadography-theme'
} as const;
