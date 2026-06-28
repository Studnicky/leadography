/**
 * ApiKeyStore — persists per-provider API keys in localStorage.
 *
 * Storage key: `leadography-llm-keys`
 * Shape: `Partial<Record<ProviderIdType, string>>`
 *
 * @module
 */

import type { ProviderIdType } from './ProviderId.js';

const STORAGE_KEY = 'leadography-llm-keys';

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

export class ApiKeyStore {
  static readonly #VALID_ID_SET: ReadonlySet<string> = new Set(VALID_IDS);

  static isProviderId(value: string): value is ProviderIdType {
    const result = ApiKeyStore.#VALID_ID_SET.has(value);
    return result;
  }

  static load(): Partial<Record<ProviderIdType, string>> {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw === null) {return {};}
      const parsed: unknown = JSON.parse(raw);
      if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {return {};}
      const result: Partial<Record<ProviderIdType, string>> = {};
      for (const [k, v] of Object.entries(parsed)) {
        if (ApiKeyStore.isProviderId(k) && typeof v === 'string' && v.length > 0) {
          result[k] = v;
        }
      }
      return result;
    } catch {
      return {};
    }
  }

  static save(keys: Partial<Record<ProviderIdType, string>>): void {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(keys));
  }
}
