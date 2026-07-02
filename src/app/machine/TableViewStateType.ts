/**
 * TableViewStateType — per-table view state (filters, sorting, pagination, selection).
 *
 * @module
 */

import type { ColumnFiltersState, PaginationState, RowSelectionState, SortingState } from '@tanstack/react-table';

export type TableViewStateType = {
  'columnFilters': ColumnFiltersState;
  'pagination': PaginationState;
  'rowSelection': RowSelectionState;
  'sorting': SortingState;
};
