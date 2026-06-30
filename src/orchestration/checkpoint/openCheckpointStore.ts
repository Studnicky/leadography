/**
 * IngestCheckpointStore — resolve the checkpoint store for the ingest pipeline.
 *
 * Returns an `IndexedDbCheckpointStore` when `indexedDB` is available in the
 * current environment, falls back to a `MemoryCheckpointStore` otherwise
 * (Node.js, headless workers, tests). The returned store is already connected
 * (ready for save/load/delete) in both cases.
 *
 * @module
 */

import type { CheckpointStoreInterface } from '@studnicky/dagonizer/contracts';

import { MemoryCheckpointStore } from '@studnicky/dagonizer';
import { IndexedDbCheckpointStore } from '@studnicky/dagonizer-store-indexeddb';

export async function openCheckpointStore(): Promise<CheckpointStoreInterface> {
  try {
    const store = IndexedDbCheckpointStore.open({ 'databaseName': 'leadography-checkpoints' });
    await store.connect();
    return store;
  } catch {
    return new MemoryCheckpointStore();
  }
}
