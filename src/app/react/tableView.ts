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

const DEFAULT_TABLE_VIEW: TableViewStateType = {
  'columnFilters': [],
  'pagination': { 'pageIndex': 0, 'pageSize': 25 },
  'rowSelection': {},
  'sorting': []
};

function resolve<T>(updater: Updater<T>, current: T): T {
  return typeof updater === 'function' ? (updater as (prev: T) => T)(current) : updater;
}

function normalize(slice?: Partial<TableViewStateType>): TableViewStateType {
  return {
    'columnFilters': slice?.columnFilters ?? DEFAULT_TABLE_VIEW.columnFilters,
    'pagination': slice?.pagination ?? DEFAULT_TABLE_VIEW.pagination,
    'rowSelection': slice?.rowSelection ?? DEFAULT_TABLE_VIEW.rowSelection,
    'sorting': slice?.sorting ?? DEFAULT_TABLE_VIEW.sorting
  };
}

export function tableView(id: string, slice: TableViewStateType, dispatch: DispatchFn) {
  const state = normalize(slice);
  return {
    'onColumnFiltersChange': (u: Updater<ColumnFiltersState>) =>
    { const result = dispatch({ 'id': id, 'patch': { 'columnFilters': resolve(u, state.columnFilters) }, 'type': 'TABLE_VIEW_CHANGED' }); return result; },
    'onPaginationChange': (u: Updater<PaginationState>) =>
    { const result = dispatch({ 'id': id, 'patch': { 'pagination': resolve(u, state.pagination) }, 'type': 'TABLE_VIEW_CHANGED' }); return result; },
    'onRowSelectionChange': (u: Updater<RowSelectionState>) =>
    { const result = dispatch({ 'id': id, 'patch': { 'rowSelection': resolve(u, state.rowSelection) }, 'type': 'TABLE_VIEW_CHANGED' }); return result; },
    'onSortingChange': (u: Updater<SortingState>) =>
    { const result = dispatch({ 'id': id, 'patch': { 'sorting': resolve(u, state.sorting) }, 'type': 'TABLE_VIEW_CHANGED' }); return result; },
    'state': state
  };
}

tableView.defaults = function defaults(): TableViewStateType {
  const result = normalize();
  return result;
};
