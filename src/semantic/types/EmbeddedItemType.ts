/**
 * An item stored in a VectorStore collection.
 *
 * @module
 */

export type EmbeddedItemType = {
  'id': string;
  'metadata'?: Readonly<Record<string, boolean | number | string>>;
  'text'?: string;
  'vector': Float32Array;
};
