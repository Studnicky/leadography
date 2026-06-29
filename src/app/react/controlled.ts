import type {
  ColumnFiltersState,
  PaginationState,
  RowSelectionState,
  SortingState,
  Updater,
} from '@tanstack/react-table';

import type { AppEventType } from '../machine/AppEvent.js';
import type { TableViewState } from '../machine/AppState.js';

type DispatchFn = (event: AppEventType) => void;

function resolve<T>(updater: Updater<T>, current: T): T {
  return typeof updater === 'function' ? (updater as (prev: T) => T)(current) : updater;
}

export function tableView(id: string, slice: TableViewState, dispatch: DispatchFn) {
  return {
    'state': slice,
    'onColumnFiltersChange': (u: Updater<ColumnFiltersState>) =>
      dispatch({ 'type': 'TABLE_VIEW_CHANGED', 'id': id, 'patch': { 'columnFilters': resolve(u, slice.columnFilters) } }),
    'onPaginationChange': (u: Updater<PaginationState>) =>
      dispatch({ 'type': 'TABLE_VIEW_CHANGED', 'id': id, 'patch': { 'pagination': resolve(u, slice.pagination) } }),
    'onRowSelectionChange': (u: Updater<RowSelectionState>) =>
      dispatch({ 'type': 'TABLE_VIEW_CHANGED', 'id': id, 'patch': { 'rowSelection': resolve(u, slice.rowSelection) } }),
    'onSortingChange': (u: Updater<SortingState>) =>
      dispatch({ 'type': 'TABLE_VIEW_CHANGED', 'id': id, 'patch': { 'sorting': resolve(u, slice.sorting) } }),
  };
}
