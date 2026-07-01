/**
 * ApiKeyStore — persists per-provider API keys in localStorage.
 *
 * Storage key: `leadography-llm-keys` (see StorageKeys.LLM_API_KEYS)
 * Shape: `Partial<Record<ProviderIdType, string>>`
 *
 * @module
 */

import type { StoreEvent, StoreListener } from '../../storage/PersistedStore.js';
import type { ProviderIdType } from './ProviderId.js';

import { PersistedStore } from '../../storage/PersistedStore.js';
import { StorageKeys } from '../../storage/StorageKeys.js';

const VALID_IDS: readonly string[] = [
  'gemini-nano',
  'gemini-api',
  'web-llm',
  'groq',
  'cerebras',
  'mistral',
  'openrouter',
  'anthropic',
  'ollama'
];

const _store = new PersistedStore<Partial<Record<ProviderIdType, string>>>(StorageKeys.LLM_API_KEYS);

export class ApiKeyStore {
  static readonly #VALID_ID_SET: ReadonlySet<string> = new Set(VALID_IDS);

  static isProviderId(value: string): value is ProviderIdType {
    const result = ApiKeyStore.#VALID_ID_SET.has(value);
    return result;
  }

  static load(): Partial<Record<ProviderIdType, string>> {
    const parsed = _store.get();
    if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)) { return {}; }
    const result: Partial<Record<ProviderIdType, string>> = {};
    for (const [k, v] of Object.entries(parsed)) {
      if (ApiKeyStore.isProviderId(k) && typeof v === 'string' && v.length > 0) {
        result[k] = v;
      }
    }
    return result;
  }

  static save(keys: Partial<Record<ProviderIdType, string>>): void {
    _store.set(keys);
  }

  static clear(): void {
    _store.clear();
  }

  static subscribe(listener: StoreListener<Partial<Record<ProviderIdType, string>>>): () => void {
    const result = _store.subscribe(listener);
    return result;
  }
}

export type { StoreEvent, StoreListener };
