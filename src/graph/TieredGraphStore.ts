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
import { Writer } from 'n3';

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
   * Serialize all triples in the hot N3 store to an N-Quads string.
   * Useful for shipping a session-scope subgraph from server to browser.
   */
  public serializeHotToNQuads(): Promise<string> {
    const store = this.rawStore;
    return new Promise<string>((resolve, reject) => {
      const writer = new Writer({ 'format': 'N-Quads' });
      const quads = store.getQuads(null, null, null, null);
      writer.addQuads(quads);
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
}
