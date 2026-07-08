/**
 * ReadSessionVersionType — the immutable version marker a read session is
 * pinned at, shared by `GraphReadSession` and `VectorReadSession` (CUR-MEM-1).
 *
 * @module
 */

export type ReadSessionVersionType = {
  'generation': number;
  'version': number;
};
