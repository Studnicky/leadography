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
  /** Per-provider API keys map. */
  'LLM_API_KEYS': 'leadography-llm-keys',
  /** User-chosen LLM provider, or "none" to disable. */
  'LLM_BACKEND': 'leadography-llm-backend',
  /** Per-provider preferred model name map. */
  'LLM_PREFERRED_MODELS': 'leadography-llm-preferred-models',
  /** Myrm-driven onboarding state: { complete: boolean, step: number }. */
  'ONBOARDING': 'leadography-onboarding',
  /** User's chosen theme: { mode, schema, seed }, for cross-reload persistence. */
  'THEME': 'leadography-theme'
} as const;
