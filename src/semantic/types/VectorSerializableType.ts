/**
 * VectorSerializableType — the minimal contract `VectorReadSession.pin()`
 * needs from a vector store. Both `InMemoryVecStore.serialize()` (sync) and
 * `SqliteVecStore.serialize()` (async) satisfy it.
 *
 * @module
 */

import type { VecStoreSnapshotType } from './VecStoreSnapshotType.js';

export type VectorSerializableType = {
  serialize(): Promise<VecStoreSnapshotType> | VecStoreSnapshotType;
};
