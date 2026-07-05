/**
 * TableViewStateType — per-table view state (filters, sorting, pagination, selection).
 *
 * @module
 */

import type { ColumnFiltersState, PaginationState, RowSelectionState, SortingState } from '@tanstack/react-table';

/**
 * Remount-stable analytical table state. AppMachine stores this by table id in
 * `AppState.tableViews`; `CLEARED` resets it with loaded analytical data.
 */
export type TableViewStateType = {
  'columnFilters': ColumnFiltersState;
  'pagination': PaginationState;
  'rowSelection': RowSelectionState;
  'sorting': SortingState;
};
