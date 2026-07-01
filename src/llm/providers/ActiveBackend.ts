/**
 * ActiveBackend — persists the user's chosen provider in localStorage.
 *
 * Storage key: `leadography-llm-backend` (see StorageKeys.LLM_BACKEND)
 *
 * The special value `"none"` means the user has explicitly disabled LLM
 * access. `null` means no explicit choice — auto-pick the best backend.
 *
 * @module
 */

import type { StoreEvent, StoreListener } from '../../storage/PersistedStore.js';
import type { ProviderIdType } from './ProviderId.js';

import { PersistedStore } from '../../storage/PersistedStore.js';
import { StorageKeys } from '../../storage/StorageKeys.js';
import { ApiKeyStore } from './ApiKeyStore.js';

const _store = new PersistedStore<string>(StorageKeys.LLM_BACKEND);

export class ActiveBackend {
  static load(): ProviderIdType | 'none' | null {
    const raw = _store.get();
    if (raw === null) { return null; }
    if (raw === 'none') { return 'none'; }
    if (ApiKeyStore.isProviderId(raw)) { return raw; }
    return null;
  }

  static save(id: ProviderIdType | 'none'): void {
    _store.set(id);
  }

  static clear(): void {
    _store.clear();
  }

  static subscribe(listener: StoreListener<string>): () => void {
    const result = _store.subscribe(listener);
    return result;
  }
}

export type { StoreEvent, StoreListener };
