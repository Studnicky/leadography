/**
 * DataGroup — generic client-side row grouping by a caller-supplied key
 * accessor. Group field is per-panel view preference, not shared FSM state.
 * Groups are keyed in first-seen order and each group preserves row order,
 * so `flatten()` renders as stable, sequential sections.
 *
 * @module
 */
import type { DataGroupSectionType } from './DataGroupSectionType.js';

function by<T>(rows: readonly T[], keyFn: (row: T) => string): ReadonlyMap<string, readonly T[]> {
  const groups = new Map<string, T[]>();
  for (const row of rows) {
    const key = keyFn(row);
    const existing = groups.get(key);
    if (existing !== undefined) {
      existing.push(row);
    } else {
      groups.set(key, [row]);
    }
  }
  return groups;
}

function flatten<T>(groups: ReadonlyMap<string, readonly T[]>): readonly DataGroupSectionType<T>[] {
  const result = [...groups.entries()].map(([key, rows]) => {return { 'key': key, 'rows': [...rows] };});
  return result;
}

export const DataGroup = { 'by': by, 'flatten': flatten } as const;
