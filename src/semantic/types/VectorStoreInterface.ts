/**
 * Runtime contract for vector store adapters.
 *
 * @module
 */

import type { EmbeddedItemType } from './EmbeddedItemType.js';
import type { MetadataFilterType } from './MetadataFilterType.js';
import type { ScoredItemType } from './ScoredItemType.js';

export interface VectorStoreInterface {
  collections(): Promise<readonly string[]>;
  connect(): Promise<void>;
  count(collection: string): Promise<number>;
  createCollection(name: string, dimensions: number): Promise<void>;
  delete(collection: string, ids: readonly string[]): Promise<void>;
  disconnect(): Promise<void>;
  existingIds(collection: string, ids: readonly string[]): Promise<ReadonlySet<string>>;
  query(collection: string, vector: Float32Array, topK: number, filter?: MetadataFilterType): Promise<readonly ScoredItemType[]>;
  queryById(collection: string, id: string, topK: number, filter?: MetadataFilterType): Promise<readonly ScoredItemType[]>;
  /**
   * Batch form of `queryById`: resolves the top-K neighbours for every id in
   * one call. Backends that would otherwise pay a per-id round-trip (e.g. a
   * SQL-backed store) fetch the query vectors and scan the collection once
   * each, rather than once per id. Ids with no stored vector are omitted from
   * the result map (not an error — a batch of otherwise-valid ids).
   */
  queryByIds(collection: string, ids: readonly string[], topK: number, filter?: MetadataFilterType): Promise<ReadonlyMap<string, readonly ScoredItemType[]>>;
  upsert(collection: string, items: readonly EmbeddedItemType[]): Promise<void>;
}
