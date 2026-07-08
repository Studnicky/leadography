/**
 * VectorReadSession — a version-pinned, read-only view over a vector store's
 * serialized snapshot, mirroring `GraphReadSession` (CUR-MEM-1) for the
 * semantic/vector side. Both `InMemoryVecStore.serialize()` (sync) and
 * `SqliteVecStore.serialize()` (async) satisfy `VectorSerializableType`, so a
 * session can be pinned against either backend identically.
 *
 * `pin()` captures the snapshot and an immutable version marker together, so
 * a caller holding a session always knows exactly which semantic-store
 * version its `snapshot()` came from. `release()` drops the internal
 * reference so nothing can read through a released session — the seam a
 * future pooled or native-backed store would use to free real resources.
 *
 * @module
 */

import type { ReadSessionVersionType } from '../interfaces/ReadSessionVersionType.js';
import type { VecStoreSnapshotType } from './types/VecStoreSnapshotType.js';
import type { VectorSerializableType } from './types/VectorSerializableType.js';

export class VectorReadSession {
  #snapshot: VecStoreSnapshotType | null;
  readonly #version: ReadSessionVersionType;

  private constructor(snapshot: VecStoreSnapshotType, version: ReadSessionVersionType) {
    this.#snapshot = snapshot;
    this.#version = version;
  }

  /** Pin a read session by serializing `store` at the given version marker. */
  static async pin(store: VectorSerializableType, version: ReadSessionVersionType): Promise<VectorReadSession> {
    const snapshot = await store.serialize();
    return new VectorReadSession(snapshot, version);
  }

  /** The immutable version marker this session was pinned at. */
  get version(): ReadSessionVersionType {
    return this.#version;
  }

  /** True once `release()` has been called; every accessor throws afterward. */
  get released(): boolean {
    return this.#snapshot === null;
  }

  /** True when `current` matches the marker this session was pinned at. */
  isCurrentFor(current: ReadSessionVersionType): boolean {
    return this.#version.generation === current.generation && this.#version.version === current.version;
  }

  /** The pinned snapshot. Throws if released. */
  snapshot(): VecStoreSnapshotType {
    if (this.#snapshot === null) {
      throw new Error('VectorReadSession: accessed after release()');
    }
    return this.#snapshot;
  }

  /** Drop the internal snapshot reference. Idempotent. */
  release(): void {
    this.#snapshot = null;
  }
}
