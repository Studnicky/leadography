/**
 * PersistenceStoreInterface — minimal key/value contract for worker state durability.
 *
 * Implementations may be backed by IndexedDB (browser) or an in-memory Map
 * (headless/test). The interface is intentionally narrow: string keys, string
 * values (callers are responsible for JSON encoding/decoding).
 *
 * @module
 */

export interface PersistenceStoreInterface {
  connect(): Promise<void>;
  delete(key: string): Promise<void>;
  disconnect(): Promise<void>;
  load(key: string): Promise<string | null>;
  save(key: string, value: string): Promise<void>;
}
