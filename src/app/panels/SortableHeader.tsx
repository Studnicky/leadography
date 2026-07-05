/**
 * SortableHeader — a clickable <th> column header shared by every
 * bottom-drawer data table. Toggles sort state via `DataSort.nextSort` on
 * click, shows a directional glyph for the active column, and sets
 * `aria-sort` per the WAI-ARIA table sorting convention.
 *
 * @module
 */
import React from 'react';

import { ArrowDownIcon, ArrowUpIcon, ChevronsUpDownIcon } from 'lucide-react';

import type { SortSpecType } from '../lib/SortSpecType.js';

import { DataSort } from '../lib/DataSort.js';
import { cn } from '../lib/cn.js';
import { Button } from '../ui/button.js';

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

export function SortableHeader({ align = 'left', className = '', currentSort, label, onSortChange, sortKey }: SortableHeaderPropsType): React.JSX.Element {
  const direction = directionOf(currentSort, sortKey);
  const Icon = direction === 'asc' ? ArrowUpIcon : direction === 'desc' ? ArrowDownIcon : ChevronsUpDownIcon;

  return (
    <th aria-sort={ariaSortOf(direction)} className={className}>
      <Button
        type='button'
        variant='ghost'
        size='compact'
        onClick={() => { onSortChange(DataSort.nextSort(currentSort, sortKey)); }}
        className={cn('inline-flex w-full items-center gap-1 px-1 text-[11px] font-semibold uppercase text-[var(--foreground-muted)] hover:!text-[var(--foreground)] transition-colors', align === 'right' ? 'flex-row-reverse justify-end' : 'justify-start')}
      >
        <span>{label}</span>
        <Icon aria-hidden='true' className={cn('size-3', direction === null ? 'opacity-45' : 'opacity-100')} />
      </Button>
    </th>
  );
}
