/**
 * RejectPanel — read-only display of rejected rows from AppState.
 *
 * Groups rejects by reason category (clickable — click a group to filter the
 * list to it), shows an honest window-cap readout, and paginates through the
 * retained rows. Sort, filter, and pagination state all dispatch through the
 * FSM's shared `tableViews` slice via `tableView()` (F-X-29) instead of local
 * component state, so it survives navigation away and back.
 *
 * @module
 */

import type React from 'react';

import {
  createColumnHelper,
  getCoreRowModel,
  getFilteredRowModel,
  getPaginationRowModel,
  getSortedRowModel,
  useReactTable
} from '@tanstack/react-table';
import { Fragment, useMemo } from 'react';

import type { SharedDataFilterCombinedType } from '../lib/SharedDataFilterCombinedType.js';
import type { SharedDataFilterFieldMapType } from '../lib/SharedDataFilterFieldMapType.js';
import type { TableViewStateType } from '../machine/TableViewStateType.js';
import type { Protocol } from '../worker/protocol.js';

import { DrilldownScope } from '../drilldown/DrilldownScope.js';
import { ProjectionDrilldown } from '../drilldown/ProjectionDrilldown.js';
import { applyDrilldownWindowedCells, useDrilldownWindowedCells } from '../drilldown/useDrilldownWindowedCells.js';
import { tableView } from '../react/tableView.js';
import { useAppSelector } from '../react/useAppSelector.js';
import { useDispatch } from '../react/useDispatch.js';
import { Badge } from '../ui/badge.js';
import { Button } from '../ui/button.js';
import { Spinner } from '../ui/Spinner.js';
import { Humanize } from '../vocab/Humanize.js';
import { BottomPanelLayout } from './BottomPanelLayout.js';
import { DataExportButton } from './DataExportButton.js';
import { IngestLoadState } from './IngestLoadState.js';
import { RejectChart } from './RejectChart.js';

/**
 * Mirrors AppMachine.ts's `REJECTS_CAP` — the FSM only retains the newest
 * this-many rejected rows. Kept as a local literal (not imported) since
 * `AppMachine.ts` doesn't export it and the machine layer is off-limits here;
 * this is the one place a panel needs to know the window exists at all, to
 * word its own readout honestly instead of implying a session-wide total.
 */
const REJECTS_WINDOW_CAP = 500;

/**
 * Raw-row keys surfaced in the per-reject readable summary.
 * Ordered by diagnostic relevance.
 */
const SUMMARY_KEYS: readonly string[] = [
  'recordType',
  'source',
  'country',
  'geo',
  'platform',
  'publisherId',
  'offerId',
  'device'
];

/**
 * `{ id, key, label }` triples for the `SUMMARY_KEYS` raw fields — shared by
 * `REJECT_COLUMNS` (which needs the column `id` + raw-field `key`) and
 * the readable summary cards so the two stay in lockstep without
 * hand-duplicating either.
 */
const SUMMARY_FIELD_COLUMNS = SUMMARY_KEYS.map(key => {
  return { 'id': `field_${key}`, 'key': key, 'label': Humanize.label(key) };
});

const DEFAULT_TABLE_VIEW: TableViewStateType = {
  'columnFilters': [],
  'pagination': { 'pageIndex': 0, 'pageSize': 25 },
  'rowSelection': {},
  'sorting': []
};

const columnHelper = createColumnHelper<Protocol.RejectedRowType>();

const REJECT_COLUMNS = [
  columnHelper.accessor(row => { const result = reasonCategory(row.reason); return result; }, {
    'filterFn': 'equalsString',
    'id': 'reasonCategory'
  }),
  columnHelper.accessor('rowIndex', { 'id': 'rowIndex' }),
  columnHelper.accessor('uploadId', { 'id': 'uploadId' }),
  columnHelper.accessor('reason', { 'id': 'reason' }),
  ...SUMMARY_FIELD_COLUMNS.map(f => {
    const result = columnHelper.accessor(row => { const result = rawStringField(row.raw, f.key); return result; }, { 'id': f.id });
    return result;
  })
];

// ── helpers ───────────────────────────────────────────────────────────────────

/**
 * Extract a short category label from a reason string.
 * Reasons take the form "category: detail …" — the category is taken as
 * everything before the first colon when the colon falls within 60 chars.
 * Long reasons without a colon are truncated at 60 chars.
 */
function reasonCategory(reason: string): string {
  const colonIdx = reason.indexOf(':');
  if (colonIdx > 0 && colonIdx < 60) {
    return reason.slice(0, colonIdx).trim();
  }
  if (reason.length > 60) {
    return `${reason.slice(0, 57).trimEnd()}…`;
  }
  return reason;
}

type ReasonGroupType = {
  'count': number;
  'label': string;
};

function groupByReason(rows: readonly Protocol.RejectedRowType[]): ReasonGroupType[] {
  const counts = new Map<string, number>();
  for (const row of rows) {
    const label = reasonCategory(row.reason);
    counts.set(label, (counts.get(label) ?? 0) + 1);
  }
  return Array.from(counts.entries())
    .map(([label, count]) => { return { 'count': count, 'label': label }; })
    .sort((a, b) => { return b.count - a.count; });
}

type SummaryFieldType = {
  'key': string;
  'value': string;
};

function pickSummaryFields(raw: Record<string, unknown>): SummaryFieldType[] {
  const result = SUMMARY_KEYS.flatMap(k => {
    const v = raw[k];
    if (v === undefined || v === null || v === '') { return []; }
    return [{ 'key': k, 'value': String(v) }];
  });
  return result;
}

/**
 * Reject rows carry no assigned tier (rejects never reach scoring), so the
 * shared filter only wires up the three open-cardinality dimensions that
 * `SUMMARY_KEYS` shows are actually present on `raw`.
 */
const REJECT_FIELD_MAP: SharedDataFilterFieldMapType<Protocol.RejectedRowType> = {
  'country': (row) => { const result = rawStringField(row.raw, 'country'); return result; },
  'device': (row) => { const result = rawStringField(row.raw, 'device'); return result; },
  'source': (row) => { const result = rawStringField(row.raw, 'source'); return result; }
};

const OPEN_REJECT_DIMENSIONS = ['country', 'device', 'source'] as const;

function rawStringField(raw: Record<string, unknown>, key: string): null | string {
  const v = raw[key];
  return typeof v === 'string' && v !== '' ? v : null;
}

class PocketIdOf {
  static reject(row: Protocol.RejectedRowType): string | null {
    const result = rawStringField(row.raw, 'pocketId');
    return result;
  }
}

class ExportRow {
  static to(row: Protocol.RejectedRowType): Record<string, unknown> {
    return { 'reason': row.reason, 'rowIndex': row.rowIndex, 'uploadId': row.uploadId, ...row.raw };
  }
}

// ── ReasonSummary ─────────────────────────────────────────────────────────────

type ReasonSummaryPropsType = {
  'activeFilter': string | undefined;
  'groups': ReasonGroupType[];
  'onSelect': (label: string) => void;
  'total': number;
};

function ReasonSummary({ activeFilter, groups, onSelect, total }: ReasonSummaryPropsType): React.JSX.Element {
  return (
    <div className='mb-3 rounded border border-[var(--border-subtle)] bg-[var(--surface-raised)] p-2'>
      <div className='flex items-center justify-between mb-1.5'>
        <h3 className='type-section'>
          By reason — {total.toLocaleString()} total
        </h3>
        {activeFilter !== undefined && (
          <Button
            type='button'
            variant='link'
            onClick={() => { onSelect(activeFilter); }}
            className='h-auto p-0 text-[10px]'
          >
            Clear filter
          </Button>
        )}
      </div>
      <ul className='space-y-0.5'>
        {groups.map(g => {
          const isActive = activeFilter === g.label;
          return (
            <li key={g.label}>
              <Button
                type='button'
                variant='ghost'
                onClick={() => { onSelect(g.label); }}
                aria-pressed={isActive}
                className={[
                  'w-full h-auto justify-between gap-2 rounded px-1 py-0.5 text-left font-normal',
                  isActive ? 'bg-[var(--primary)]/15 hover:bg-[var(--primary)]/15' : 'hover:bg-[var(--border-subtle)]'
                ].join(' ')}
              >
                <span className='text-[12px] text-[var(--foreground)] min-w-0 break-words'>{g.label}</span>
                <Badge variant='outline' className='type-value shrink-0'>
                  {g.count.toLocaleString()}
                </Badge>
              </Button>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

// ── RejectEntry ───────────────────────────────────────────────────────────────

type RejectEntryPropsType = {
  'row': Protocol.RejectedRowType;
};

function RejectEntry({ row }: RejectEntryPropsType): React.JSX.Element {
  const fields = pickSummaryFields(row.raw);
  return (
    <li className='py-2 border-b border-[var(--border-subtle)]'>
      <div className='flex items-start justify-between gap-2 mb-0.5'>
        <p className='text-[12px] font-medium text-[var(--foreground)]'>
          Row #{row.rowIndex}
        </p>
        <p className='type-value !text-[var(--foreground-faint)] shrink-0'>{row.uploadId}</p>
      </div>
      <p className='type-label mb-1'>{row.reason}</p>
      {fields.length > 0 && (
        <dl className='grid grid-cols-[auto_1fr] gap-x-3 gap-y-0.5'>
          {fields.map(f => {
            return (
              <Fragment key={f.key}>
                <dt className='type-hint'>
                  {Humanize.label(f.key)}
                </dt>
                <dd className='type-value min-w-0 break-words'>
                  {f.value}
                </dd>
              </Fragment>
            );
          })}
        </dl>
      )}
    </li>
  );
}

// ── RejectPanel ───────────────────────────────────────────────────────────────

export function RejectPanel(): React.JSX.Element {
  const rejects = useAppSelector((s) => { const result = s.rejects; return result; });
  const phase = useAppSelector((s) => { const result = s.stage.phase; return result; });
  const tableViewSlice = useAppSelector((s) => { const result = s.tableViews['rejects'] ?? DEFAULT_TABLE_VIEW; return result; });
  const drilldownScope = useAppSelector(
    (s) => { const result = s.drilldownScope;
      return result; },
    Object.is
  );
  const drilldownConfig = useAppSelector((s) => { const result = s.drilldownConfig; return result; });
  const groupBy = useAppSelector((s) => { const result = s.groupBy; return result; });
  const pockets = useAppSelector((s) => { const result = s.pockets; return result; });
  const dispatch = useDispatch();
  const binding = tableView('rejects', tableViewSlice, dispatch);
  const windowedCells = useDrilldownWindowedCells(drilldownConfig, 400);

  const total = rejects.length;
  const atCap = total >= REJECTS_WINDOW_CAP;

  const sharedFiltered = useMemo(() => {
    const scoped = DrilldownScope.apply(rejects, drilldownScope, REJECT_FIELD_MAP, PocketIdOf.reject);
    const result = applyDrilldownWindowedCells(scoped, windowedCells.cellIds, (row) => {
      const pocketId = PocketIdOf.reject(row);
      return pocketId === null ? undefined : pockets.get(pocketId);
    });
    return result;
  }, [drilldownScope, pockets, rejects, windowedCells.cellIds]);

  const projectionFiltered = useMemo(() => {
    const result = ProjectionDrilldown.applyProjection(sharedFiltered, drilldownScope, 'rejects', {
      'reason': (row) => { const result = reasonCategory(row.reason);
        return result; }
    });
    return result;
  }, [drilldownScope, sharedFiltered]);

  const workingTotal = projectionFiltered.length;
  const groups = useMemo(() => {
    const result = groupByReason(sharedFiltered);
    return result;
  }, [sharedFiltered]);
  const activeReasonFilter = drilldownScope?.kind !== 'pocket' && drilldownScope?.projection?.panel === 'rejects' && drilldownScope.projection.field === 'reason'
    ? drilldownScope.projection.values[0]
    : undefined;

  const table = useReactTable({
    'columns': REJECT_COLUMNS,
    'data': projectionFiltered,
    'getCoreRowModel': getCoreRowModel(),
    'getFilteredRowModel': getFilteredRowModel(),
    'getPaginationRowModel': getPaginationRowModel(),
    'getSortedRowModel': getSortedRowModel(),
    'onColumnFiltersChange': binding.onColumnFiltersChange,
    'onPaginationChange': binding.onPaginationChange,
    'onRowSelectionChange': binding.onRowSelectionChange,
    'onSortingChange': binding.onSortingChange,
    'state': binding.state
  });

  const filteredCount = table.getFilteredRowModel().rows.length;
  const chartRows = projectionFiltered;
  const visibleRows = table.getRowModel().rows;
  const exportRows = table.getSortedRowModel().rows.map(r => { const result = ExportRow.to(r.original);
    return result; });
  const sortDesc = table.getState().sorting.find(s => { return s.id === 'rowIndex'; })?.desc ?? false;

  function handleReasonSelect(label: string): void {
    const baseFilter = DrilldownScope.filterState(drilldownScope);
    if (activeReasonFilter === label) {
      dispatch({
        'drilldownConfig': DrilldownScope.configForGrouping(groupBy, drilldownConfig),
        'queryId': `rej-clear-${Date.now()}`,
        'scope': DrilldownScope.fromFilterState(baseFilter),
        'type': 'RUN_DRILLDOWN'
      });
      return;
    }
    const selectedRows = sharedFiltered.filter((row) => { return reasonCategory(row.reason) === label; });
    const projection: Protocol.DrilldownProjectionScopeType = { 'field': 'reason', 'panel': 'rejects', 'values': [label] };
    if (ProjectionDrilldown.pocketIdsFromRows(selectedRows, PocketIdOf.reject).length > 0) {
      ProjectionDrilldown.runPocketSet({
        'config': drilldownConfig,
        'dispatch': dispatch,
        'groupBy': groupBy,
        'pocketIdOf': PocketIdOf.reject,
        'projection': projection,
        'queryIdPrefix': 'rej',
        'rows': selectedRows,
        'sourceScope': drilldownScope
      });
      return;
    }
    const nextFilter: SharedDataFilterCombinedType = { ...baseFilter };
    for (const dimension of OPEN_REJECT_DIMENSIONS) {
      const accessor = REJECT_FIELD_MAP[dimension];
      if (accessor === undefined) { continue; }
      const values = new Set(selectedRows.flatMap((row) => {
        const value = accessor(row);
        return value === null ? [] : [value];
      }));
      if (values.size > 0) {
        nextFilter[dimension] = values;
      }
    }
    dispatch({
      'drilldownConfig': DrilldownScope.configForGrouping(groupBy, drilldownConfig),
      'queryId': `rej-${Date.now()}`,
      'scope': {
        ...DrilldownScope.fromFilterState(nextFilter),
        'projection': projection
      },
      'type': 'RUN_DRILLDOWN'
    });
  }

  const header = (
    <div className='flex flex-col gap-1'>
      <div className='flex items-center justify-between gap-2'>
        <h2 className='type-section flex items-center gap-2'>
          Rejected
          <Badge variant='outline' className='type-value'>
            {total.toLocaleString()}
          </Badge>
        </h2>
        {total > 0 && <DataExportButton rows={exportRows} filenameBase='rejects' />}
      </div>
      {atCap && (
        <p className='type-label'>
          Showing the {REJECTS_WINDOW_CAP.toLocaleString()} most recently rejected rows — earlier rejects have aged out of this window.
        </p>
      )}
    </div>
  );

  if (total === 0) {
    const isLoading = IngestLoadState.isLoading(phase);
    return (
      <BottomPanelLayout
        header={header}
        utility={<span className='type-label'>No reasons to group by yet.</span>}
        table={
          <div className='flex items-center justify-center h-full text-[var(--foreground-muted)] text-[13px]'>
            {isLoading ? <Spinner /> : <p>No rejected rows.</p>}
          </div>
        }
      />
    );
  }

  return (
    <BottomPanelLayout
      header={header}
      filterBar={undefined}
      utility={
        <ReasonSummary groups={groups} total={workingTotal} activeFilter={activeReasonFilter} onSelect={handleReasonSelect} />
      }
      table={
        workingTotal === 0 ? (
          <p className='text-center text-[var(--foreground-muted)] text-[13px] py-4'>No rejected rows match the current filter.</p>
        ) : (
          <>
            <div className='flex items-center justify-between type-label mb-2'>
              <span>
                {activeReasonFilter === undefined
                  ? `${workingTotal.toLocaleString()} retained`
                  : `${filteredCount.toLocaleString()} of ${workingTotal.toLocaleString()} retained`}
              </span>
              <div className='flex items-center gap-1.5'>
                <Button
                  type='button'
                  variant='outline'
                  size='sm'
                  className='h-6 px-2 text-[10px]'
                  onClick={() => { table.getColumn('rowIndex')?.toggleSorting(!sortDesc); }}
                >
                  {sortDesc ? 'Newest first' : 'Oldest first'}
                </Button>
                <Button
                  type='button'
                  variant='outline'
                  size='sm'
                  className='h-6 px-2 text-[10px]'
                  disabled={!table.getCanPreviousPage()}
                  onClick={() => { table.previousPage(); }}
                >
                  Prev
                </Button>
                <span>Page {table.getState().pagination.pageIndex + 1} of {Math.max(1, table.getPageCount())}</span>
                <Button
                  type='button'
                  variant='outline'
                  size='sm'
                  className='h-6 px-2 text-[10px]'
                  disabled={!table.getCanNextPage()}
                  onClick={() => { table.nextPage(); }}
                >
                  Next
                </Button>
              </div>
            </div>

            <ul>
              {visibleRows.map(r => {
                return (
                  <RejectEntry key={`${r.original.uploadId}-${String(r.original.rowIndex)}`} row={r.original} />
                );
              })}
            </ul>
          </>
        )
      }
      chart={chartRows.length > 0 ? <RejectChart rows={chartRows} onReasonSelect={handleReasonSelect} /> : undefined}
    />
  );
}
