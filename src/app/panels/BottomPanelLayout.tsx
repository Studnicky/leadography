/**
 * BottomPanelLayout — the shared three-column IA for every bottom-drawer
 * readout panel (F-U-7): a left utility bar, the panel's primary table/list
 * to its right, and — when the panel has one — a chart pane at the far right.
 * An optional `header` spans the full width above all three.
 *
 * Not every panel has real chart content (a panel without one omits the
 * `chart` prop rather than being padded with an empty column), but the
 * utility + table columns are the same shape everywhere — Pockets,
 * Insights, Drilldown, Rejects, Data Gaps, and Anomalies all read as one
 * family instead of six differently-organized single-column stacks.
 *
 * An optional `filterBar` spans the full width between `header` and the
 * utility/table/chart row for panel-local actions such as export.
 *
 * @module
 */

import type React from 'react';

// 1/5th of the drawer width, responsive — not a fixed pixel column — so the
// utility aside scales with the viewport instead of eating a fixed chunk of
// a narrow window. min-w-0 lets its own flex children shrink and wrap
// instead of forcing the aside wider than its share.
const UTILITY_WIDTH_CLASS = 'w-1/5 min-w-0 shrink-0 overflow-y-auto border-r border-[var(--border-subtle)] p-3';
const CHART_WIDTH_CLASS = 'w-1/4 min-w-0 shrink-0 overflow-y-auto border-l border-[var(--border-subtle)] p-3';

type BottomPanelLayoutPropsType = {
  readonly 'chart'?: React.ReactNode;
  readonly 'filterBar'?: React.ReactNode;
  readonly 'header'?: React.ReactNode;
  readonly 'table': React.ReactNode;
  readonly 'utility': React.ReactNode;
};

export function BottomPanelLayout({ chart, filterBar, header, table, utility }: BottomPanelLayoutPropsType): React.JSX.Element {
  return (
    <div className='flex h-full flex-col overflow-hidden'>
      {header !== undefined && (
        <div className='shrink-0 border-b border-[var(--border-subtle)] px-3 py-2 min-w-0'>{header}</div>
      )}
      {filterBar !== undefined && (
        <div className='shrink-0 max-h-32 overflow-y-auto border-b border-[var(--border-subtle)] px-3 py-2 min-w-0'>{filterBar}</div>
      )}
      <div className='flex flex-1 min-h-0'>
        <aside aria-label='Panel utilities' className={UTILITY_WIDTH_CLASS}>{utility}</aside>
        <div className='flex-1 min-w-0 overflow-y-auto p-3'>{table}</div>
        {chart !== undefined && (
          <aside aria-label='Panel chart' className={CHART_WIDTH_CLASS}>{chart}</aside>
        )}
      </div>
    </div>
  );
}
