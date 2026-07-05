/**
 * PersistedStore — typed localStorage accessor with lifecycle events.
 *
 * Each instance owns one key. Values are JSON-serialised with a 24-hour expiry
 * envelope. localStorage access is wrapped in try/catch so the class is safe in
 * environments where storage is unavailable (private browsing, SSR, workers).
 *
 * Lifecycle:
 *   - `subscribe(listener)` — registers a listener; returns an unsubscribe fn.
 *   - Listeners receive a `StoreEventType<T>` on every `set` and `clear`.
 *
 * Static utilities:
 *   - `PersistedStore.clearAll()` — removes every app localStorage key in
 *     StorageKeys. Worker state (IndexedDB) is cleared separately via the
 *     CLEAR FSM event → WorkerPersistence.clear(); do not duplicate that here.
 *
 * @module
 */

import type { StoreEventType } from './StoreEventType.js';
import type { StoreListenerType } from './StoreListenerType.js';

import { StorageKeys } from './StorageKeys.js';

const BROWSER_STORAGE_TTL_MS = 24 * 60 * 60 * 1000;

type PersistedEnvelopeType = {
  readonly 'expiresAt': number;
  readonly 'value': unknown;
};

const removeStorageKey = (key: string): void => {
  try {
    localStorage.removeItem(key);
  } catch {
    // localStorage unavailable — nothing to clear
  }
};

function isPersistedEnvelope(value: unknown): value is PersistedEnvelopeType {
  return typeof value === 'object'
    && value !== null
    && 'expiresAt' in value
    && typeof value.expiresAt === 'number'
    && 'value' in value;
}

export class PersistedStore<T> {
  readonly #key: string;
  readonly #listeners: Set<StoreListenerType<T>> = new Set();

  constructor(key: string) {
    this.#key = key;
  }

  get(): T | null {
    try {
      const raw = localStorage.getItem(this.#key);
      if (raw === null) { return null; }
      const parsed = JSON.parse(raw) as unknown;
      if (!isPersistedEnvelope(parsed)) {
        localStorage.removeItem(this.#key);
        return null;
      }
      if (!Number.isFinite(parsed.expiresAt) || parsed.expiresAt <= Date.now()) {
        localStorage.removeItem(this.#key);
        return null;
      }
      return parsed.value as T;
    } catch {
      removeStorageKey(this.#key);
      return null;
    }
  }

  set(value: T): void {
    try {
      const envelope: PersistedEnvelopeType = {
        'expiresAt': Date.now() + BROWSER_STORAGE_TTL_MS,
        'value': value
      };
      localStorage.setItem(this.#key, JSON.stringify(envelope));
    } catch {
      return;
    }
    this.#notify({ 'type': 'set', 'value': value });
  }

  clear(): void {
    try {
      localStorage.removeItem(this.#key);
    } catch {
      return;
    }
    this.#notify({ 'type': 'clear' });
  }

  subscribe(listener: StoreListenerType<T>): () => void {
    this.#listeners.add(listener);
    return () => { this.#listeners.delete(listener); };
  }

  #notify(event: StoreEventType<T>): void {
    for (const listener of this.#listeners) {
      listener(event);
    }
  }

  /**
   * Removes all app localStorage keys defined in StorageKeys.
   *
   * Worker state (IndexedDB) must be cleared separately: dispatch the CLEAR
   * FSM event which calls WorkerPersistence.clear() on the IndexedDB store.
   */
  static clearAll(): void {
    for (const key of Object.values(StorageKeys)) {
      removeStorageKey(key);
    }
  }
}
