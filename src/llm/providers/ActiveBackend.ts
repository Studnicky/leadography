/**
 * ActiveBackend — persists the user's chosen provider in localStorage.
 *
 * Storage key: `leadography-llm-backend`
 *
 * The special value `"none"` means the user has explicitly disabled LLM
 * access. `null` means no explicit choice — auto-pick the best backend.
 *
 * @module
 */

import type { ProviderIdType } from './ProviderId.js';

import { ApiKeyStore } from './ApiKeyStore.js';

const STORAGE_KEY = 'leadography-llm-backend';

export class ActiveBackend {
  static load(): ProviderIdType | 'none' | null {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw === null) { return null; }
      if (raw === 'none') { return 'none'; }
      if (ApiKeyStore.isProviderId(raw)) { return raw; }
      return null;
    } catch {
      return null;
    }
  }

  static save(id: ProviderIdType | 'none'): void {
    localStorage.setItem(STORAGE_KEY, id);
  }
}
