/**
 * DrilldownPanel — drilldown tree explorer for the selected pocket.
 *
 * @module
 */

import React, { useState } from 'react';

import type { GroupNodeValueType } from '../../drilldown/types/index.js';
import type { Protocol } from '../worker/protocol.js';

import {
  isAlphabeticRange,
  isCidrRange,
  isDateRange,
  isOutlierMarker,
  isRange,
  isSemverRange,
  isSequentialRange
} from '../../drilldown/typeguards/index.js';
import { shallowEqual } from '../react/shallowEqual.js';
import { useAppSelector } from '../react/useAppSelector.js';
import { useDebouncedCallback } from '../react/useDebouncedCallback.js';
import { useDispatch } from '../react/useDispatch.js';
import { Badge } from '../ui/badge.js';
import { Button } from '../ui/button.js';
import { Spinner } from '../ui/Spinner.js';
import { Humanize } from '../vocab/Humanize.js';
import { TermHint } from '../vocab/TermHint.js';
import { BottomPanelLayout } from './BottomPanelLayout.js';
import { DrilldownChart } from './DrilldownChart.js';
import { DrilldownMetrics } from './DrilldownMetrics.js';
import { ExperimentDeepLink } from './ExperimentDeepLink.js';

const DEFAULT_GROUP_BY = ['platform', 'campaignId', 'offerId', 'device'];

class GroupLabel {
  static format(richValue: GroupNodeValueType | null | undefined): null | string {
    if (richValue === null || richValue === undefined) {
      return null;
    }
    if (typeof richValue === 'string') {
      return richValue;
    }
    if (isOutlierMarker(richValue)) {
      return '(other)';
    }
    if (isDateRange(richValue)) {
      return `${richValue.after} … ${richValue.before}`;
    }
    if (isCidrRange(richValue)) {
      return richValue.cidr;
    }
    if (isSemverRange(richValue)) {
      return richValue.semver;
    }
    if (isSequentialRange(richValue)) {
      const paddedMin = String(richValue.min).padStart(richValue.padding, '0');
      const paddedMax = String(richValue.max).padStart(richValue.padding, '0');
      return `${richValue.prefix}${paddedMin} – ${richValue.prefix}${paddedMax}`;
    }
    if (isRange(richValue)) {
      return `${richValue.min} – ${richValue.max}`;
    }
    if (isAlphabeticRange(richValue)) {
      return `${richValue.start} – ${richValue.end}`;
    }
    return JSON.stringify(richValue);
  }
}

class SiblingSeries {
  /** Labels a node's children for the sibling-comparison chart at that depth. */
  static of(children: readonly Protocol.DrilldownGroupNodeType[]): { 'counters': Protocol.DrilldownCountersType; 'label': string }[] {
    const result = children.map((child) => {
      const richLabel = GroupLabel.format(child.richValue);
      return {
        'counters': child.counters,
        'label': richLabel ?? child.value ?? child.property ?? '(other)'
      };
    });
    return result;
  }
}

type MetricCellPropsType = {
  'label': string;
  /** Glossary term key to look up for a hover definition; omit for a plain label. */
  'term'?: string;
  'value': null | string;
};

function MetricCell({ label, term, value }: MetricCellPropsType): React.JSX.Element {
  return (
    <div className='flex flex-col items-center min-w-[64px]'>
      <span className='text-[10px] text-[var(--foreground-muted)] font-semibold uppercase tracking-wide'>
        {term !== undefined ? <TermHint term={term}>{label}</TermHint> : label}
      </span>
      <span className='text-[13px] font-mono text-[var(--foreground)] mt-0.5'>
        {value ?? <span className='text-[var(--foreground-muted)]'>&mdash;</span>}
      </span>
    </div>
  );
}

type SignalMetricsPropsType = {
  'counters': Protocol.DrilldownCountersType;
};

function SignalMetrics({ counters }: SignalMetricsPropsType): React.JSX.Element {
  const cpl = DrilldownMetrics.cpl(counters);
  const approvedRate = DrilldownMetrics.approvedRate(counters);
  const margin = DrilldownMetrics.margin(counters);

  return (
    <div
      aria-label="Pocket signal metrics"
      className='flex items-center gap-4 px-3 py-2 mb-2 rounded bg-[var(--surface-raised)] border border-[var(--border-subtle)]'
    >
      <MetricCell
        label="CPL"
        term="cpl"
        value={cpl !== null ? DrilldownMetrics.formatCurrency(cpl) : null}
      />
      <div className='w-px h-6 bg-[var(--border-subtle)] shrink-0' />
      <MetricCell
        label="Spend"
        term="spend"
        value={counters.spend > 0 ? DrilldownMetrics.formatCurrency(counters.spend) : null}
      />
      <div className='w-px h-6 bg-[var(--border-subtle)] shrink-0' />
      <MetricCell
        label="Approved Rate"
        term="approvedLeadRate"
        value={approvedRate !== null ? DrilldownMetrics.formatRate(approvedRate) : null}
      />
      <div className='w-px h-6 bg-[var(--border-subtle)] shrink-0' />
      <MetricCell
        label="Margin"
        term="margin"
        value={margin !== null ? DrilldownMetrics.formatRate(margin) : null}
      />
    </div>
  );
}

type RetentionCapBannerPropsType = {
  'retained': number;
  'total': number;
};

/**
 * F-U-11: honest partial-retention state. Whenever the session's retention
 * cap evicted some of a pocket's records before they were ever reified, the
 * drilldown tree only reflects the records that survived — this banner says
 * so instead of letting the table's completeness go unstated. Replaces "No
 * records in this pocket" entirely when zero records were retained (that
 * copy is for a pocket that is truly empty, not one the cap emptied).
 */
function RetentionCapBanner({ retained, total }: RetentionCapBannerPropsType): React.JSX.Element {
  return (
    <p
      role="status"
      className='text-[12px] text-[var(--foreground-muted)] bg-[var(--surface-raised)] border border-[var(--border-subtle)] rounded px-3 py-2 mb-2'
    >
      {DrilldownMetrics.retentionCapBannerText(retained, total)}
    </p>
  );
}

function GroupByPicker(): React.JSX.Element {
  const { drilldownPocketId, 'groupBy': rawGroupBy, selectedPocketId } = useAppSelector(
    (s) => {return { 'drilldownPocketId': s.drilldownPocketId, 'groupBy': s.groupBy, 'selectedPocketId': s.selectedPocketId };},
    shallowEqual
  );
  const dispatch = useDispatch();
  const groupBy = rawGroupBy.length > 0 ? rawGroupBy : DEFAULT_GROUP_BY;
  const pocketId = drilldownPocketId ?? selectedPocketId;

  // Auto-regroups on every reorder — a light debounce collapses a burst of
  // up/down clicks into one worker round trip instead of one per click.
  const runDrilldown = useDebouncedCallback((nextGroupBy: string[]) => {
    if (pocketId !== null) {
      dispatch({ 'drilldownConfig': { 'maxDepth': nextGroupBy.length, 'propertyPriority': nextGroupBy }, 'pocketId': pocketId, 'queryId': `dd-${Date.now()}`, 'type': 'RUN_DRILLDOWN' });
    }
  }, 200);

  const move = (index: number, direction: -1 | 1) => {
    const next = [...groupBy];
    const targetIndex = index + direction;
    if (targetIndex < 0 || targetIndex >= next.length) {return;}
    const a = next[index];
    const b = next[targetIndex];
    if (a === undefined || b === undefined) {return;}
    next[index] = b;
    next[targetIndex] = a;
    dispatch({ 'groupBy': next, 'type': 'SET_GROUP_BY' });
    runDrilldown(next);
  };

  return (
    <div className='mt-3 pt-3 border-t border-[var(--border-subtle)]'>
      <h4 className='text-[11px] font-semibold text-[var(--foreground-muted)] mb-1'>Group order</h4>
      {groupBy.map((prop, i) => {return (
        <div key={prop} className='flex items-center gap-1 py-0.5'>
          <span className='text-[12px] font-mono text-[var(--foreground)] flex-1'>{Humanize.label(prop)}</span>
          <Button
            type="button"
            variant='ghost'
            aria-label={`Move ${Humanize.label(prop)} up`}
            title={`Move ${Humanize.label(prop)} up`}
            disabled={i === 0}
            onClick={() => { const result = move(i, -1); return result; }}
            className='h-auto text-[10px] text-[var(--foreground-muted)] disabled:opacity-30 px-1 hover:bg-transparent'
          >&#9650;</Button>
          <Button
            type="button"
            variant='ghost'
            aria-label={`Move ${Humanize.label(prop)} down`}
            title={`Move ${Humanize.label(prop)} down`}
            disabled={i === groupBy.length - 1}
            onClick={() => { const result = move(i, 1); return result; }}
            className='h-auto text-[10px] text-[var(--foreground-muted)] disabled:opacity-30 px-1 hover:bg-transparent'
          >&#9660;</Button>
        </div>
      );})}
    </div>
  );
}

type GroupNodePropsType = {
  'depth': number;
  'node': Protocol.DrilldownGroupNodeType;
  'rootCount': number;
};

function GroupNode({ depth, node, rootCount }: GroupNodePropsType): React.JSX.Element {
  const [expanded, setExpanded] = useState(depth === 0);
  const hasChildren = node.grouped !== null && node.grouped.length > 0;
  const richLabel = GroupLabel.format(node.richValue);
  const label = richLabel ?? node.value ?? node.property ?? '(root)';
  const propertyLabel = node.property !== null && node.property !== undefined
    ? Humanize.label(node.property)
    : '';
  const sharePercent = rootCount > 0
    ? `${((node.recordCount / rootCount) * 100).toFixed(1)}%`
    : null;
  const cpl = DrilldownMetrics.cpl(node.counters);
  const approvedRate = DrilldownMetrics.approvedRate(node.counters);
  const margin = DrilldownMetrics.margin(node.counters);

  if (depth === 0 && node.property === null) {
    // The root's own sibling-comparison chart renders in the panel's chart
    // column (DrilldownPanel), not inline here — one overview chart per
    // panel, consistent with every other bottom panel's utility/table/chart
    // layout (F-U-7). A row expanded deeper than the root still gets its
    // own inline chart below, since that's the same "expand this row to see
    // its breakdown" interaction the table already offers, not a second
    // panel-level overview.
    return (
      <>
        {node.grouped?.map((child, i) => {return (
          <GroupNode
            key={`${child.property ?? ''}-${child.value ?? ''}-${String(i)}`}
            depth={1}
            node={child}
            rootCount={rootCount}
          />
        );})}
      </>
    );
  }

  const toggleLabel = expanded
    ? `Collapse ${propertyLabel} ${label}`
    : `Expand ${propertyLabel} ${label}`;

  return (
    <>
      <tr
        className='hover:bg-[var(--surface-raised)] cursor-default'
        onClick={() => { if (hasChildren) {setExpanded(p => {return !p;});} }}
      >
        <td className='py-1 pr-2' style={{ 'paddingLeft': `${depth * 16}px` }}>
          <span className='inline-flex items-center gap-1'>
            {hasChildren && (
              <Button
                type="button"
                variant='ghost'
                aria-label={toggleLabel}
                title={toggleLabel}
                onClick={(e) => { e.stopPropagation(); setExpanded(p => {return !p;}); }}
                className='h-auto w-3 shrink-0 p-0 text-[10px] text-[var(--foreground-muted)] hover:bg-transparent'
              >
                {expanded ? '▾' : '▸'}
              </Button>
            )}
            {!hasChildren && <span className='w-3 shrink-0' />}
            <span className='text-[11px] text-[var(--foreground-muted)]'>{propertyLabel}</span>
            <span className='text-[12px] font-mono text-[var(--foreground)]'>{label}</span>
          </span>
        </td>
        <td className='py-1 text-right'>
          <Badge variant='outline' className='text-[10px] font-mono'>
            {node.recordCount.toLocaleString()}
          </Badge>
        </td>
        <td className='py-1 text-right pl-2'>
          <span className='text-[10px] font-mono text-[var(--foreground-muted)]'>
            {sharePercent ?? <span>&mdash;</span>}
          </span>
        </td>
        <td className='py-1 text-right pl-2'>
          <span className='text-[10px] font-mono text-[var(--foreground-muted)]'>
            {cpl !== null ? DrilldownMetrics.formatCurrency(cpl) : <span>&mdash;</span>}
          </span>
        </td>
        <td className='py-1 text-right pl-2'>
          <span className='text-[10px] font-mono text-[var(--foreground-muted)]'>
            {node.counters.spend > 0 ? DrilldownMetrics.formatCurrency(node.counters.spend) : <span>&mdash;</span>}
          </span>
        </td>
        <td className='py-1 text-right pl-2'>
          <span className='text-[10px] font-mono text-[var(--foreground-muted)]'>
            {approvedRate !== null ? DrilldownMetrics.formatRate(approvedRate) : <span>&mdash;</span>}
          </span>
        </td>
        <td className='py-1 text-right pl-2'>
          <span className='text-[10px] font-mono text-[var(--foreground-muted)]'>
            {margin !== null ? DrilldownMetrics.formatRate(margin) : <span>&mdash;</span>}
          </span>
        </td>
      </tr>
      {expanded && hasChildren && (
        <tr>
          <td colSpan={7} style={{ 'paddingLeft': `${(depth + 1) * 16}px` }}>
            <DrilldownChart siblings={SiblingSeries.of(node.grouped ?? [])} />
          </td>
        </tr>
      )}
      {expanded && node.grouped?.map((child, i) => {return (
        <GroupNode
          key={`${child.property ?? ''}-${child.value ?? ''}-${String(i)}`}
          depth={depth + 1}
          node={child}
          rootCount={rootCount}
        />
      );})}
    </>
  );
}

export function DrilldownPanel(): React.JSX.Element {
  const { drilldownCounters, drilldownPocketId, drilldownRetainedCount, drilldownStatus, drilldownTree, selectedPocketId } = useAppSelector(
    (s) => {return {
      'drilldownCounters': s.drilldownCounters,
      'drilldownPocketId': s.drilldownPocketId,
      'drilldownRetainedCount': s.drilldownRetainedCount,
      'drilldownStatus': s.drilldownStatus,
      'drilldownTree': s.drilldownTree,
      'selectedPocketId': s.selectedPocketId
    };},
    shallowEqual
  );
  const dispatch = useDispatch();

  if (selectedPocketId === null) {
    return (
      <div className='h-full flex items-center justify-center'>
        <p className='text-[var(--foreground-muted)] text-[13px]'>Select a pocket to drill down.</p>
      </div>
    );
  }

  if (drilldownStatus.status === 'error') {
    return (
      <div className='h-full flex items-center justify-center'>
        <p className='text-[13px] text-[var(--severity-critical)]'>Drilldown failed: {drilldownStatus.message}</p>
      </div>
    );
  }

  if (drilldownPocketId !== selectedPocketId) {
    return (
      <div className='h-full flex items-center justify-center'>
        <Spinner label="Loading drilldown…" />
      </div>
    );
  }

  const rootCount = drilldownTree?.recordCount ?? 0;
  const hasChildren = drilldownTree?.grouped !== null && drilldownTree?.grouped !== undefined && drilldownTree.grouped.length > 0;

  // F-U-11: total is the pocket's full, uncapped count (fold accumulator);
  // retained is how many of those records actually made it into the graph
  // and this drilldown tree. They only diverge under retention-cap eviction.
  const totalCount = drilldownCounters?.totalCount ?? 0;
  const isPartiallyRetained = DrilldownMetrics.isPartiallyRetained(drilldownRetainedCount, totalCount);

  return (
    <BottomPanelLayout
      header={
        <div className='flex items-center gap-2 justify-between'>
          <Button
            type="button"
            variant='outline'
            size='sm'
            onClick={() => { dispatch({ 'type': 'CLOSE_DRILLDOWN' }); }}
          >
            Close drilldown scope
          </Button>
          <div className='flex gap-2'>
            <Button
              type='button'
              variant='outline'
              size='sm'
              onClick={() => { ExperimentDeepLink.open(dispatch, 'holdout', selectedPocketId); }}
            >
              Run holdout test
            </Button>
            <Button
              type='button'
              variant='outline'
              size='sm'
              onClick={() => { ExperimentDeepLink.open(dispatch, 'landing', selectedPocketId); }}
            >
              Compare landing pages
            </Button>
          </div>
        </div>
      }
      utility={
        <div className='flex flex-col gap-3'>
          {drilldownCounters !== null && <SignalMetrics counters={drilldownCounters} />}
          <GroupByPicker />
        </div>
      }
      table={
        <section aria-label="Drilldown tree">
          {isPartiallyRetained && (
            <RetentionCapBanner retained={drilldownRetainedCount ?? 0} total={totalCount} />
          )}
          {drilldownTree === null && !isPartiallyRetained && (
            <p className='text-center text-[var(--foreground-muted)] text-[13px] py-4'>No records in this pocket.</p>
          )}
          {drilldownTree !== null && (
            <table className='w-full text-left border-collapse'>
              <thead>
                <tr className='border-b border-[var(--border-subtle)]'>
                  <th className='text-[11px] font-semibold text-[var(--foreground-muted)] pb-1'>Group</th>
                  <th className='text-[11px] font-semibold text-[var(--foreground-muted)] pb-1 text-right'>Records</th>
                  <th className='text-[11px] font-semibold text-[var(--foreground-muted)] pb-1 text-right pl-2'>Share</th>
                  <th className='text-[11px] font-semibold text-[var(--foreground-muted)] pb-1 text-right pl-2'><TermHint term='cpl'>CPL</TermHint></th>
                  <th className='text-[11px] font-semibold text-[var(--foreground-muted)] pb-1 text-right pl-2'><TermHint term='spend'>Spend</TermHint></th>
                  <th className='text-[11px] font-semibold text-[var(--foreground-muted)] pb-1 text-right pl-2'><TermHint term='approvedLeadRate'>Appr %</TermHint></th>
                  <th className='text-[11px] font-semibold text-[var(--foreground-muted)] pb-1 text-right pl-2'><TermHint term='margin'>Margin</TermHint></th>
                </tr>
              </thead>
              <tbody>
                <GroupNode depth={0} node={drilldownTree} rootCount={rootCount} />
              </tbody>
            </table>
          )}
        </section>
      }
      chart={hasChildren && drilldownTree !== null ? (
        <div>
          <h4 className='text-[11px] font-semibold text-[var(--foreground-muted)] uppercase tracking-wide mb-1.5'>Group overview</h4>
          <DrilldownChart siblings={SiblingSeries.of(drilldownTree.grouped ?? [])} />
        </div>
      ) : undefined}
    />
  );
}
