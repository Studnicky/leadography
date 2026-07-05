/**
 * SharedDataFilterFieldMapType — the caller-supplied accessor map
 * `SharedDataFilter.apply` uses to read each dimension off an arbitrary row
 * type. A dimension absent from the map is not checked for that row type.
 *
 * @module
 */
import type { Protocol } from '../worker/protocol.js';

export type SharedDataFilterFieldMapType<T> = {
  'country'?: (row: T) => string | null;
  'device'?: (row: T) => string | null;
  'geo'?: (row: T) => string | null;
  'source'?: (row: T) => string | null;
  'tier'?: (row: T) => Protocol.LeadTierType | null;
};
