/**
 * Snapshot types for InMemoryVecStore serialization.
 *
 * Separate from the store implementation to satisfy the single-public-export
 * rule on InMemoryVecStore.ts.
 *
 * @module
 */

export type VecItemSnapshotType = {
  'id': string;
  'metadata'?: Readonly<Record<string, boolean | number | string>>;
  'text'?: string;
  'vector': number[];
};

export type CollectionSnapshotType = {
  'dimensions': number;
  'items': VecItemSnapshotType[];
};

export type VecStoreSnapshotType = {
  'collections': Readonly<Record<string, CollectionSnapshotType>>;
};
