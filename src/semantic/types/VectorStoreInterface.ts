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
  upsert(collection: string, items: readonly EmbeddedItemType[]): Promise<void>;
}
