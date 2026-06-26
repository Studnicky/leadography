/**
 * Key-value filter applied during VectorStore queries.
 *
 * @module
 */

export type MetadataFilterType = {
  [key: string]: boolean | number | string;
};
