/**
 * OllamaModels — persists the user's preferred Ollama model in localStorage.
 *
 * Storage key: `leadography-ollama-model` (see StorageKeys.OLLAMA_MODEL)
 *
 * @module
 */

import { PersistedStore } from '../../storage/PersistedStore.js';
import { StorageKeys } from '../../storage/StorageKeys.js';
import type { StoreEvent, StoreListener } from '../../storage/PersistedStore.js';

const _store = new PersistedStore<string>(StorageKeys.OLLAMA_MODEL);

export class OllamaModels {
  static loadModel(): string {
    return _store.get() ?? '';
  }

  static saveModel(model: string): void {
    _store.set(model);
  }

  static clear(): void {
    _store.clear();
  }

  static subscribe(listener: StoreListener<string>): () => void {
    return _store.subscribe(listener);
  }
}

export type { StoreEvent, StoreListener };
