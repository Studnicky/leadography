/**
 * InMemoryPersistenceStore — Map-backed PersistenceStoreInterface.
 *
 * Used as the headless fallback when IndexedDB is unavailable (Node.js,
 * test environments). All operations are synchronous-safe (Promise.resolve).
 *
 * @module
 */

import type { PersistenceStoreInterface } from './PersistenceStoreInterface.js';

export class InMemoryPersistenceStore implements PersistenceStoreInterface {
  readonly #store = new Map<string, string>();

  connect(): Promise<void> {
    const result = Promise.resolve();
    return result;
  }

  disconnect(): Promise<void> {
    const result = Promise.resolve();
    return result;
  }

  save(key: string, value: string): Promise<void> {
    this.#store.set(key, value);
    return Promise.resolve();
  }

  load(key: string): Promise<string | null> {
    const result = Promise.resolve(this.#store.get(key) ?? null);
    return result;
  }

  delete(key: string): Promise<void> {
    this.#store.delete(key);
    return Promise.resolve();
  }
}
