/**
 * ThemePreference — persists the user's chosen theme in localStorage.
 *
 * Storage key: `leadography-theme` (see StorageKeys.THEME)
 *
 * `null` means no explicit choice has been persisted yet, letting a consumer
 * distinguish "nothing persisted" from "persisted value equals the default".
 *
 * `load` migrates whatever shape is actually in storage — the current
 * `{mode, schema, seeds}` shape, the legacy single-`seed` shape, or a seeds
 * array shorter than `ColorSeed.MIN_SEEDS` — into a valid ThemePreferenceType,
 * topping up from `ColorSeed.DEFAULT_SEEDS` and keeping the caller's own
 * seed(s) first. Reads via a raw `PersistedStore<unknown>` (not the typed
 * shape) precisely so this migration can inspect what is really on disk
 * instead of trusting a compile-time type against unversioned JSON.
 *
 * @module
 */

import type { StoreListenerType } from './StoreListenerType.js';
import type { ThemePreferenceType } from './ThemePreferenceType.js';

import { ColorSeed } from '../app/theme/ColorSeed.js';
import { PersistedStore } from './PersistedStore.js';
import { StorageKeys } from './StorageKeys.js';

const _store = new PersistedStore<unknown>(StorageKeys.THEME);

function _isRecord(value: unknown): value is Record<string, unknown> {
  const result = typeof value === 'object' && value !== null;
  return result;
}

function _isSeedsArray(value: unknown): value is string[] {
  const result = Array.isArray(value) && value.every((entry) => { return typeof entry === 'string' && ColorSeed.isValidHex(entry); });
  return result;
}

/** Normalizes whatever is actually in storage into a valid ThemePreferenceType, or null when it isn't a theme preference at all. */
function _normalize(raw: unknown): ThemePreferenceType | null {
  if (!_isRecord(raw)) { return null; }
  const mode = raw['mode'];
  if (mode !== 'dark' && mode !== 'light') { return null; }
  const schemaRaw = raw['schema'];
  const schema = typeof schemaRaw === 'string' ? schemaRaw : 'leadography';

  const seedsRaw = raw['seeds'];
  const legacySeed = raw['seed'];
  let seeds: readonly string[];
  if (_isSeedsArray(seedsRaw)) {
    seeds = seedsRaw;
  } else if (typeof legacySeed === 'string' && ColorSeed.isValidHex(legacySeed)) {
    seeds = [legacySeed];
  } else {
    seeds = [];
  }

  return { 'mode': mode, 'schema': schema, 'seeds': [...ColorSeed.topUp(seeds)] };
}

export class ThemePreference {
  static load(): ThemePreferenceType | null {
    const result = _normalize(_store.get());
    return result;
  }

  static save(preference: ThemePreferenceType): void {
    _store.set(preference);
  }

  static clear(): void {
    _store.clear();
  }

  static subscribe(listener: StoreListenerType<ThemePreferenceType>): () => void {
    const result = _store.subscribe((event) => {
      if (event.type === 'clear') {
        listener(event);
        return;
      }
      const normalized = _normalize(event.value);
      if (normalized !== null) { listener({ 'type': 'set', 'value': normalized }); }
    });
    return result;
  }
}
