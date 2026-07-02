import type {
  ColumnFiltersState,
  PaginationState,
  RowSelectionState,
  SortingState,
  Updater
} from '@tanstack/react-table';

import type { AppEventType } from '../machine/AppEvent.js';
import type { TableViewStateType } from '../machine/TableViewStateType.js';

type DispatchFn = (event: AppEventType) => void;

function resolve<T>(updater: Updater<T>, current: T): T {
  return typeof updater === 'function' ? (updater as (prev: T) => T)(current) : updater;
}

export function tableView(id: string, slice: TableViewStateType, dispatch: DispatchFn) {
  return {
    'onColumnFiltersChange': (u: Updater<ColumnFiltersState>) =>
    { const result = dispatch({ 'id': id, 'patch': { 'columnFilters': resolve(u, slice.columnFilters) }, 'type': 'TABLE_VIEW_CHANGED' }); return result; },
    'onPaginationChange': (u: Updater<PaginationState>) =>
    { const result = dispatch({ 'id': id, 'patch': { 'pagination': resolve(u, slice.pagination) }, 'type': 'TABLE_VIEW_CHANGED' }); return result; },
    'onRowSelectionChange': (u: Updater<RowSelectionState>) =>
    { const result = dispatch({ 'id': id, 'patch': { 'rowSelection': resolve(u, slice.rowSelection) }, 'type': 'TABLE_VIEW_CHANGED' }); return result; },
    'onSortingChange': (u: Updater<SortingState>) =>
    { const result = dispatch({ 'id': id, 'patch': { 'sorting': resolve(u, slice.sorting) }, 'type': 'TABLE_VIEW_CHANGED' }); return result; },
    'state': slice
  };
}
