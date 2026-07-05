/**
 * SortSpecType — a column key plus direction, the per-panel view-preference
 * shape table headers drive into host-panel sort state.
 *
 * @module
 */
export type SortSpecType = {
  'direction': 'asc' | 'desc';
  'key': string;
};
