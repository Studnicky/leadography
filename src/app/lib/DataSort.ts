/**
 * DataSort — generic client-side row sort by a caller-supplied key accessor.
 * Sort field/direction is per-panel view preference, not shared FSM state.
 *
 * @module
 */
import type { SortSpecType } from './SortSpecType.js';

function by<T>(rows: readonly T[], keyFn: (row: T) => number | string, direction: 'asc' | 'desc'): T[] {
  const result = [...rows].sort((a, b) => {
    const av = keyFn(a);
    const bv = keyFn(b);
    let comparison = 0;
    if (av < bv) { comparison = -1; } else if (av > bv) { comparison = 1; }
    return direction === 'asc' ? comparison : -comparison;
  });
  return result;
}

/** Clicking a new column starts it ascending; clicking the active column flips direction — the standard header-click sort toggle. */
function nextSort(current: SortSpecType | null, key: string): SortSpecType {
  if (current?.key !== key) {
    return { 'direction': 'asc', 'key': key };
  }
  return { 'direction': current.direction === 'asc' ? 'desc' : 'asc', 'key': key };
}

export const DataSort = { 'by': by, 'nextSort': nextSort } as const;
