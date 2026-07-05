/**
 * In-memory VectorStore implementation.
 *
 * Backed entirely by JavaScript Maps; suitable for testing and small corpora.
 * No persistence: all data is lost on disconnect.
 *
 * @module
 */

import type { EmbeddedItemType } from './types/EmbeddedItemType.js';
import type { MetadataFilterType } from './types/MetadataFilterType.js';
import type { ScoredItemType } from './types/ScoredItemType.js';
import type { CollectionSnapshotType, VecItemSnapshotType, VecStoreSnapshotType } from './types/VecStoreSnapshotType.js';
import type { VectorStoreInterface } from './types/VectorStoreInterface.js';

import { SemanticError } from './errors/SemanticError.js';

type CollectionDataType = {
  readonly 'dimensions': number;
  readonly 'items': Map<string, EmbeddedItemType>;
};

type QueryVectorType = {
  readonly 'id': string;
  readonly 'vector': Float32Array;
};

function cosine(a: Float32Array, b: Float32Array): number {
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (let i = 0; i < a.length; i++) {
    const ai = a[i] ?? 0;
    const bi = b[i] ?? 0;
    dot += ai * bi;
    normA += ai * ai;
    normB += bi * bi;
  }
  const denom = Math.sqrt(normA) * Math.sqrt(normB);
  return denom === 0 ? 0 : dot / denom;
}

function passesFilter(
  metadata: Readonly<Record<string, boolean | number | string>> | undefined,
  filter: MetadataFilterType | undefined
): boolean {
  if (filter === undefined) {return true;}
  if (metadata === undefined) {return false;}
  for (const key of Object.keys(filter)) {
    if (metadata[key] !== filter[key]) {return false;}
  }
  return true;
}

export class InMemoryVecStore implements VectorStoreInterface {
  readonly #collections: Map<string, CollectionDataType> = new Map();
  #connected = false;

  collections(): Promise<readonly string[]> {
    const keys = [...this.#collections.keys()];
    return Promise.resolve(keys);
  }

  connect(): Promise<void> {
    if (this.#connected) {
      return Promise.resolve();
    }
    this.#connected = true;
    return Promise.resolve();
  }

  count(collection: string): Promise<number> {
    const size = this.#collections.get(collection)?.items.size ?? 0;
    return Promise.resolve(size);
  }

  createCollection(name: string, dimensions: number): Promise<void> {
    if (!this.#collections.has(name)) {
      this.#collections.set(name, { 'dimensions': dimensions, 'items': new Map() });
    }
    return Promise.resolve();
  }

  delete(collection: string, ids: readonly string[]): Promise<void> {
    const col = this.#collections.get(collection);
    if (col === undefined) {
      return Promise.reject(SemanticError.create(`Collection "${collection}" does not exist.`));
    }
    for (let i = 0; i < ids.length; i++) {
      const id = ids[i];
      if (id === undefined) {
        continue;
      }
      col.items.delete(id);
    }
    return Promise.resolve();
  }

  disconnect(): Promise<void> {
    this.#collections.clear();
    this.#connected = false;
    return Promise.resolve();
  }

  existingIds(collection: string, ids: readonly string[]): Promise<ReadonlySet<string>> {
    const col = this.#collections.get(collection);
    if (col === undefined) {
      return Promise.resolve(new Set<string>());
    }
    const result = new Set<string>();
    for (let i = 0; i < ids.length; i++) {
      const id = ids[i];
      if (id === undefined) {
        continue;
      }
      if (col.items.has(id)) {
        result.add(id);
      }
    }
    return Promise.resolve(result);
  }

  query(
    collection: string,
    vector: Float32Array,
    topK: number,
    filter?: MetadataFilterType
  ): Promise<readonly ScoredItemType[]> {
    const col = this.#collections.get(collection);
    if (col === undefined) {
      return Promise.reject(SemanticError.create(`Collection "${collection}" does not exist.`));
    }
    const scored: ScoredItemType[] = [];
    for (const item of col.items.values()) {
      if (!passesFilter(item.metadata, filter)) {
        continue;
      }
      scored.push({
        'id': item.id,
        'metadata': item.metadata,
        'score': cosine(vector, item.vector),
        'text': item.text
      });
    }
    scored.sort((a, b) => {
      return b.score - a.score;
    });
    return Promise.resolve(scored.slice(0, topK));
  }

  queryById(
    collection: string,
    id: string,
    topK: number,
    filter?: MetadataFilterType
  ): Promise<readonly ScoredItemType[]> {
    const col = this.#collections.get(collection);
    if (col === undefined) {
      return Promise.reject(SemanticError.create(`Collection "${collection}" does not exist.`));
    }
    const stored = col.items.get(id);
    if (stored === undefined) {
      return Promise.reject(SemanticError.create(
        `queryById: id "${id}" is not present in collection "${collection}". Index the item before querying by id.`
      ));
    }
    return this.query(collection, stored.vector, topK, filter);
  }

  async queryByIds(
    collection: string,
    ids: readonly string[],
    topK: number,
    filter?: MetadataFilterType
  ): Promise<ReadonlyMap<string, readonly ScoredItemType[]>> {
    const col = this.#collections.get(collection);
    if (col === undefined) {
      throw SemanticError.create(`Collection "${collection}" does not exist.`);
    }
    const output = new Map<string, readonly ScoredItemType[]>();
    const queryVectors: QueryVectorType[] = [];
    for (const id of ids) {
      const stored = col.items.get(id);
      if (stored === undefined) {
        continue;
      }
      queryVectors.push({ 'id': id, 'vector': stored.vector });
    }
    if (queryVectors.length === 0) {
      return output;
    }

    const items = [...col.items.values()];
    for (const queryVector of queryVectors) {
      const scored: ScoredItemType[] = [];
      for (const item of items) {
        if (!passesFilter(item.metadata, filter)) {
          continue;
        }
        scored.push({
          'id': item.id,
          'metadata': item.metadata,
          'score': cosine(queryVector.vector, item.vector),
          'text': item.text
        });
      }
      scored.sort((a, b) => {
        return b.score - a.score;
      });
      output.set(queryVector.id, scored.slice(0, topK));
    }
    return output;
  }

  upsert(collection: string, items: readonly EmbeddedItemType[]): Promise<void> {
    const col = this.#collections.get(collection);
    if (col === undefined) {
      return Promise.reject(SemanticError.create(`Collection "${collection}" does not exist. Call createCollection first.`));
    }
    for (let i = 0; i < items.length; i++) {
      const item = items[i];
      if (item === undefined) {
        continue;
      }
      col.items.set(item.id, item);
    }
    return Promise.resolve();
  }

  /**
   * Serialize all collections and items to a plain-object snapshot.
   * Suitable for JSON serialization and persistence.
   */
  serialize(): VecStoreSnapshotType {
    const collections: Record<string, CollectionSnapshotType> = {};
    for (const [name, col] of this.#collections) {
      const snappedItems: VecItemSnapshotType[] = [];
      for (const item of col.items.values()) {
        const snap: VecItemSnapshotType = {
          'id': item.id,
          'vector': Array.from(item.vector),
          ...(item.text !== undefined ? { 'text': item.text } : {}),
          ...(item.metadata !== undefined ? { 'metadata': item.metadata } : {})
        };
        snappedItems.push(snap);
      }
      collections[name] = { 'dimensions': col.dimensions, 'items': snappedItems };
    }
    return { 'collections': collections };
  }

  /**
   * Restore an `InMemoryVecStore` from a snapshot produced by `serialize()`.
   * The returned store is already connected.
   */
  static restore(snapshot: VecStoreSnapshotType): InMemoryVecStore {
    const store = new InMemoryVecStore();
    store.#connected = true;
    for (const [name, colSnap] of Object.entries(snapshot.collections)) {
      const items = new Map<string, EmbeddedItemType>();
      for (const snap of colSnap.items) {
        const item: EmbeddedItemType = {
          'id': snap.id,
          'vector': new Float32Array(snap.vector)
        };
        if (snap.text !== undefined) {
          item.text = snap.text;
        }
        if (snap.metadata !== undefined) {
          item.metadata = snap.metadata;
        }
        items.set(snap.id, item);
      }
      store.#collections.set(name, { 'dimensions': colSnap.dimensions, 'items': items });
    }
    return store;
  }
}
