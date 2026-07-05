/**
 * BottomPanelLayout — the shared three-column IA for every bottom-drawer
 * readout panel (F-U-7): a left utility bar, the panel's primary table/list
 * to its right, and — when the panel has one — a chart pane at the far right.
 * An optional `header` spans the full width above all three, with optional
 * panel actions sharing that same band.
 *
 * Not every panel has real chart content (a panel without one omits the
 * `chart` prop rather than being padded with an empty column), but the
 * utility + table columns are the same shape everywhere — Pockets,
 * Insights, Drilldown, Rejects, Data Gaps, and Anomalies all read as one
 * family instead of six differently-organized single-column stacks.
 *
 * `filterBar` is retained as the panel-action slot so existing callers can
 * pass export/search controls without creating a second header strip.
 *
 * @module
 */

import type React from 'react';

import { cn } from '../lib/cn.js';

const BODY_CLASS = 'flex flex-1 min-h-0 flex-col overflow-hidden md:flex-row';
const UTILITY_WIDTH_CLASS = 'min-h-0 min-w-0 shrink-0 overflow-y-auto border-b border-[var(--border-subtle)] p-3 md:w-[min(20rem,24%)] md:border-b-0 md:border-r';
const CHART_WIDTH_CLASS = 'min-h-0 min-w-0 shrink-0 overflow-y-auto border-t border-[var(--border-subtle)] p-3 md:w-[min(24rem,28%)] md:border-l md:border-t-0';
const TABLE_CLASS = 'min-h-[12rem] min-w-0 flex-1 overflow-y-auto p-3';

type BottomPanelLayoutPropsType = {
  readonly 'chart'?: React.ReactNode;
  readonly 'filterBar'?: React.ReactNode;
  readonly 'header'?: React.ReactNode;
  readonly 'table': React.ReactNode;
  readonly 'utility': React.ReactNode;
};

export function BottomPanelLayout({ chart, filterBar, header, table, utility }: BottomPanelLayoutPropsType): React.JSX.Element {
  const hasTopBand = header !== undefined || filterBar !== undefined;

  return (
    <div className='flex h-full flex-col overflow-hidden'>
      {hasTopBand && (
        <div className='shrink-0 border-b border-[var(--border-subtle)] px-3 py-2 min-w-0'>
          <div className={cn(
            'flex min-w-0 gap-2',
            header !== undefined && filterBar !== undefined
              ? 'flex-col sm:flex-row sm:items-start sm:justify-between'
              : 'items-center justify-between'
          )}>
            {header !== undefined && <div className='min-w-0 flex-1'>{header}</div>}
            {filterBar !== undefined && (
              <div className='flex min-w-0 shrink-0 flex-wrap items-center gap-2 sm:justify-end'>{filterBar}</div>
            )}
          </div>
        </div>
      )}
      <div className={BODY_CLASS}>
        <aside aria-label='Panel utilities' className={UTILITY_WIDTH_CLASS}>{utility}</aside>
        <div className={TABLE_CLASS}>{table}</div>
        {chart !== undefined && (
          <aside aria-label='Panel chart' className={CHART_WIDTH_CLASS}>{chart}</aside>
        )}
      </div>
    </div>
  );
}
