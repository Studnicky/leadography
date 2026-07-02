/**
 * ThemePreference — persists the user's chosen theme in localStorage.
 *
 * Storage key: `leadography-theme` (see StorageKeys.THEME)
 *
 * `null` means no explicit choice has been persisted yet, letting a consumer
 * distinguish "nothing persisted" from "persisted value equals the default".
 *
 * @module
 */

import type { StoreListenerType } from './StoreListenerType.js';
import type { ThemePreferenceType } from './ThemePreferenceType.js';

import { PersistedStore } from './PersistedStore.js';
import { StorageKeys } from './StorageKeys.js';

const _store = new PersistedStore<ThemePreferenceType>(StorageKeys.THEME);

export class ThemePreference {
  static load(): ThemePreferenceType | null {
    const result = _store.get();
    return result;
  }

  static save(preference: ThemePreferenceType): void {
    _store.set(preference);
  }

  static clear(): void {
    _store.clear();
  }

  static subscribe(listener: StoreListenerType<ThemePreferenceType>): () => void {
    const result = _store.subscribe(listener);
    return result;
  }
}
