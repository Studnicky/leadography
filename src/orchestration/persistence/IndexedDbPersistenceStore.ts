/**
 * IndexedDbPersistenceStore — PersistenceStoreInterface backed by IndexedDB.
 *
 * Wraps `IndexedDbCheckpointStore` from `@studnicky/dagonizer-store-indexeddb`.
 * Constructed via dependency injection (pass an `IndexedDbCheckpointStore`
 * instance) or via the `open()` factory (creates one internally).
 *
 * In non-browser environments `IndexedDbCheckpointStore.open()` throws a
 * `StoreError(BACKING_ERROR)` — let it propagate so callers can fall back to
 * `InMemoryPersistenceStore`.
 *
 * @module
 */

import { IndexedDbCheckpointStore } from '@studnicky/dagonizer-store-indexeddb';

import type { PersistenceStoreInterface } from './PersistenceStoreInterface.js';

export class IndexedDbPersistenceStore implements PersistenceStoreInterface {
  readonly #inner: IndexedDbCheckpointStore;

  constructor(inner: IndexedDbCheckpointStore) {
    this.#inner = inner;
  }

  /**
   * Factory: resolves the browser `indexedDB` global and returns a new
   * `IndexedDbPersistenceStore`. Throws when `indexedDB` is absent (Node.js,
   * test environments).
   */
  static open(): IndexedDbPersistenceStore {
    const inner = IndexedDbCheckpointStore.open();
    return new IndexedDbPersistenceStore(inner);
  }

  connect(): Promise<void> {
    const result = this.#inner.connect();
    return result;
  }

  disconnect(): Promise<void> {
    const result = this.#inner.disconnect();
    return result;
  }

  save(key: string, value: string): Promise<void> {
    const result = this.#inner.save(key, value);
    return result;
  }

  load(key: string): Promise<string | null> {
    const result = this.#inner.load(key);
    return result;
  }

  delete(key: string): Promise<void> {
    const result = this.#inner.delete(key);
    return result;
  }
}
