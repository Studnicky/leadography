/**
 * IngestCheckpointStore — resolve the checkpoint store for the ingest pipeline.
 *
 * Returns a session-scoped `MemoryCheckpointStore`. Browser reload durability is
 * owned by `WorkerPersistence`, which carries the app-wide 24-hour expiry policy.
 *
 * @module
 */

import type { CheckpointStoreInterface } from '@studnicky/dagonizer/contracts';

import { MemoryCheckpointStore } from '@studnicky/dagonizer';

export function openCheckpointStore(): Promise<CheckpointStoreInterface> {
  const result = Promise.resolve(new MemoryCheckpointStore());
  return result;
}
