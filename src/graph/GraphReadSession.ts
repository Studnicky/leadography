/**
 * GraphReadSession — a version-pinned, read-only view over a
 * `TieredGraphStore`, consolidating the ad hoc generation/version staleness
 * checks (`GraphReplayGuardType` and its scattered call sites in worker.ts)
 * into one typed API surface (CUR-MEM-1).
 *
 * `pin()` captures an immutable version marker at construction time; the
 * marker never changes for the lifetime of the session, so a caller holding
 * a session always knows exactly which graph generation/version its reads
 * came from without re-deriving that from module-level mutable state.
 *
 * `release()` is a formal lifecycle hook for callers that are done with a
 * session — today it only drops the internal quad reference so nothing else
 * can call through a released session, but it is the seam a future pooled or
 * native-backed store implementation would use to free real resources
 * without changing any call site.
 *
 * @module
 */

import type { Quad } from 'n3';

import type { ReadSessionVersionType } from '../interfaces/ReadSessionVersionType.js';
import type { TieredGraphStore } from './TieredGraphStore.js';

export class GraphReadSession {
  #quads: readonly Quad[] | null;
  readonly #version: ReadSessionVersionType;

  private constructor(quads: readonly Quad[], version: ReadSessionVersionType) {
    this.#quads = quads;
    this.#version = version;
  }

  /**
   * Pin a read session against `store` at the given version marker.
   * Captures the quad snapshot immediately — `store.snapshotHotQuads()`
   * re-queries the live store on every call, so pinning must happen once
   * here rather than being deferred to `quads()`, or later store mutations
   * would leak into a session that is supposed to be frozen at its marker.
   */
  static pin(store: TieredGraphStore, version: ReadSessionVersionType): GraphReadSession {
    return new GraphReadSession(store.snapshotHotQuads(), version);
  }

  /** The immutable version marker this session was pinned at. */
  get version(): ReadSessionVersionType {
    return this.#version;
  }

  /** True once `release()` has been called; every accessor throws afterward. */
  get released(): boolean {
    return this.#quads === null;
  }

  /** True when `current` matches the marker this session was pinned at. */
  isCurrentFor(current: ReadSessionVersionType): boolean {
    return this.#version.generation === current.generation && this.#version.version === current.version;
  }

  /** Detached quad snapshot at the pinned version. Throws if released. */
  quads(): readonly Quad[] {
    if (this.#quads === null) {
      throw new Error('GraphReadSession: accessed after release()');
    }
    return this.#quads;
  }

  /** Drop the internal quad reference. Idempotent. */
  release(): void {
    this.#quads = null;
  }
}
