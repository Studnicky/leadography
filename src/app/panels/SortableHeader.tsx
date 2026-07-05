/**
 * SortableHeader — a clickable <th> column header shared by every
 * bottom-drawer data table. Toggles sort state via `DataSort.nextSort` on
 * click, shows a directional glyph for the active column, and sets
 * `aria-sort` per the WAI-ARIA table sorting convention.
 *
 * @module
 */
import type React from 'react';

import type { SortSpecType } from '../lib/SortSpecType.js';

import { DataSort } from '../lib/DataSort.js';

type SortableHeaderPropsType = {
  readonly 'align'?: 'left' | 'right';
  readonly 'className'?: string;
  readonly 'currentSort': SortSpecType | null;
  readonly 'label': React.ReactNode;
  readonly 'onSortChange': (next: SortSpecType) => void;
  readonly 'sortKey': string;
};

function directionOf(currentSort: SortSpecType | null, sortKey: string): 'asc' | 'desc' | null {
  if (currentSort?.key !== sortKey) { return null; }
  return currentSort.direction;
}

function ariaSortOf(direction: 'asc' | 'desc' | null): 'ascending' | 'descending' | 'none' {
  if (direction === null) { return 'none'; }
  return direction === 'asc' ? 'ascending' : 'descending';
}

function indicatorOf(direction: 'asc' | 'desc' | null): '↑' | '↓' | null {
  if (direction === null) { return null; }
  return direction === 'asc' ? '↑' : '↓';
}

export function SortableHeader({ align = 'left', className = '', currentSort, label, onSortChange, sortKey }: SortableHeaderPropsType): React.JSX.Element {
  const direction = directionOf(currentSort, sortKey);
  const indicator = indicatorOf(direction);

  return (
    <th aria-sort={ariaSortOf(direction)} className={className}>
      <button
        type='button'
        onClick={() => { onSortChange(DataSort.nextSort(currentSort, sortKey)); }}
        className={`inline-flex items-center gap-1 w-full hover:text-[var(--foreground)]! transition-colors ${align === 'right' ? 'flex-row-reverse justify-end' : 'justify-start'}`}
      >
        <span>{label}</span>
        {indicator !== null && <span aria-hidden='true'>{indicator}</span>}
      </button>
    </th>
  );
}
