/**
 * PreferredModels — persists the user's preferred model name per LLM
 * provider in localStorage.
 *
 * Storage key: `leadography-llm-preferred-models` (see StorageKeys.LLM_PREFERRED_MODELS)
 * Shape: `Partial<Record<ProviderIdType, string>>`
 *
 * @module
 */

import type { StoreListenerType } from '../../storage/StoreListenerType.js';
import type { ProviderIdType } from './ProviderId.js';

import { PersistedStore } from '../../storage/PersistedStore.js';
import { StorageKeys } from '../../storage/StorageKeys.js';
import { ApiKeyStore } from './ApiKeyStore.js';

const _store = new PersistedStore<Partial<Record<ProviderIdType, string>>>(StorageKeys.LLM_PREFERRED_MODELS);

export class PreferredModels {
  static load(): Partial<Record<ProviderIdType, string>> {
    const result = _store.get() ?? {};
    return result;
  }

  static get(id: ProviderIdType): string {
    const result = PreferredModels.load()[id] ?? '';
    return result;
  }

  static set(id: ProviderIdType, model: string): void {
    const current = PreferredModels.load();
    const next: Partial<Record<ProviderIdType, string>> = {};
    for (const [k, v] of Object.entries(current)) {
      if (ApiKeyStore.isProviderId(k) && k !== id) { next[k] = v; }
    }
    if (model.length > 0) { next[id] = model; }
    _store.set(next);
  }

  static clear(): void {
    _store.clear();
  }

  static subscribe(listener: StoreListenerType<Partial<Record<ProviderIdType, string>>>): () => void {
    const result = _store.subscribe(listener);
    return result;
  }
}
