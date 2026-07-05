/**
 * In-process N3 graph store (one-tier browser/test configuration).
 *
 * Extends N3StoreAdapter with an `oneTier()` named constructor and a
 * `serializeHotToNQuads()` serialization helper. Use `TieredGraphStore.oneTier()`
 * to construct.
 *
 * Hydrate a session-scope subgraph via loadNQuads or serializeHotToNQuads,
 * then query via the same interface as the server path.
 *
 * @module
 */

import { Logger } from '@studnicky/logger';
import { type Quad, Writer } from 'n3';

import { N3StoreAdapter } from './adapters/N3StoreAdapter.js';
import { GraphError } from './errors/GraphError.js';

export class TieredGraphStore extends N3StoreAdapter {
  private constructor(log: Logger) {
    super(log);
  }

  /**
   * Browser/test configuration: N3 only (in-process store).
   * Hydrate via loadNQuads or serializeHotToNQuads, then query via the
   * same interface as the server path.
   *
   * @param log  Optional logger injected at the composition root.
   *             Defaults to a silent (no-transport) logger.
   */
  public static oneTier(log: Logger = Logger.create()): TieredGraphStore {
    return new TieredGraphStore(log);
  }

  /**
   * Capture a stable snapshot of all quads currently in the hot N3 store.
   * The returned array is detached from the store, so later mutations do not
   * affect it.
   */
  public snapshotHotQuads(): Quad[] {
    return this.rawStore.getQuads(null, null, null, null);
  }

  /**
   * Replace the hot in-memory store contents with a detached quad snapshot.
   */
  public replaceHotWithSnapshotQuads(quads: readonly Quad[]): void {
    this.replaceQuads(quads);
  }

  /**
   * Serialize a detached quad snapshot to an N-Quads string.
   */
  public static serializeQuadsToNQuads(quads: readonly Quad[]): Promise<string> {
    return new Promise<string>((resolve, reject) => {
      const writer = new Writer({ 'format': 'N-Quads' });
      writer.addQuads([...quads]);
      writer.end((err: Error | null, result: string) => {
        if (err !== null) {
          const normalizedError = GraphError.create(
            `N3 Writer serialization failed: ${err.message}`,
            { 'cause': err }
          );
          reject(normalizedError);
        }
        else {
          resolve(result);
        }
      });
    });
  }

  /**
   * Build a detached one-tier store from a quad snapshot captured elsewhere.
   * Hydration runs against the detached instance, so callers can release any
   * external graph lock before this work begins.
   */
  public static async fromSnapshotQuads(
    quads: readonly Quad[],
    log: Logger = Logger.create()
  ): Promise<TieredGraphStore> {
    const store = TieredGraphStore.oneTier(log);
    try {
      store.addQuads(quads as unknown as Parameters<TieredGraphStore['addQuads']>[0]);
    } catch (err: unknown) {
      const errorOptions = err instanceof Error ? { 'cause': err } : undefined;
      throw GraphError.create(
        err instanceof Error ? err.message : 'TieredGraphStore snapshot hydration failed',
        errorOptions
      );
    }
    return store;
  }

  /**
   * Serialize all triples in the hot N3 store to an N-Quads string.
   * Useful for shipping a session-scope subgraph from server to browser.
   */
  public serializeHotToNQuads(): Promise<string> {
    return TieredGraphStore.serializeQuadsToNQuads(this.snapshotHotQuads());
  }
}
