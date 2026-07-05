/**
 * DataGroupSectionType — one flattened group section from `DataGroup.flatten`
 * — a group key plus its rows, in first-seen key order.
 *
 * @module
 */
export type DataGroupSectionType<T> = {
  'key': string;
  'rows': T[];
};
