/**
 * ActiveBackend — persists the user's chosen provider in localStorage.
 *
 * Storage key: `leadography-llm-backend`
 *
 * @module
 */

import type { ProviderIdType } from './ProviderId.js';

import { ApiKeyStore } from './ApiKeyStore.js';

const STORAGE_KEY = 'leadography-llm-backend';

export class ActiveBackend {
  static load(): ProviderIdType | null {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw === null) {return null;}
      if (ApiKeyStore.isProviderId(raw)) {return raw;}
      return null;
    } catch {
      return null;
    }
  }

  static save(id: ProviderIdType): void {
    localStorage.setItem(STORAGE_KEY, id);
  }
}
