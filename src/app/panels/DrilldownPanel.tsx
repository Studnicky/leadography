/**
 * DrilldownPanel — left-rail readout for the active drilldown state.
 *
 * @module
 */

import React, { useState } from 'react';

import type { SortSpecType } from '../lib/SortSpecType.js';
import type { Protocol } from '../worker/protocol.js';

import { DrilldownScope } from '../drilldown/DrilldownScope.js';
import { DataSort } from '../lib/DataSort.js';
import { PocketLabel } from '../lib/PocketLabel.js';
import { shallowEqual } from '../react/shallowEqual.js';
import { useAppSelector } from '../react/useAppSelector.js';
import { useDispatch } from '../react/useDispatch.js';
import { DataValueCell } from '../templates/data/DataValueCell.js';
import { ResultContextStrip } from '../templates/data/ResultContextStrip.js';
import { TaxonomyBadge } from '../templates/vocab/TaxonomyBadge.js';
import { Button } from '../ui/button.js';
import { HelpTooltip } from '../ui/HelpTooltip.js';
import { Spinner } from '../ui/Spinner.js';
import { Humanize } from '../vocab/Humanize.js';
import { TermHint } from '../vocab/TermHint.js';
import { DrilldownExportRows } from './DrilldownExportRows.js';
import { DrilldownMetrics } from './DrilldownMetrics.js';
import { ExperimentDeepLink } from './ExperimentDeepLink.js';
import { SortableHeader } from './SortableHeader.js';

/** Sort-key reader for one sibling group — reuses `ExportRow.to`'s exact
 * Group/Records/Share/CPL/Spend/Appr%/Margin fields so the sort key set
 * always matches the table's own columns. Null CPL/Appr%/Margin (zero-
 * denominator metrics) sort as the lowest value rather than propagating NaN
 * through the comparator. */
function _sortValueOf(node: Protocol.DrilldownGroupNodeType, key: string, rootCount: number): number | string {
  const val = DrilldownExportRows.forNode(node, rootCount)[key];
  if (typeof val === 'string') { return val; }
  return typeof val === 'number' && Number.isFinite(val) ? val : -Infinity;
}

function _sortedChildren(
  children: readonly Protocol.DrilldownGroupNodeType[] | null | undefined,
  currentSort: SortSpecType | null,
  rootCount: number
): Protocol.DrilldownGroupNodeType[] {
  if (children === null || children === undefined) { return []; }
  if (currentSort === null) { return [...children]; }
  return DataSort.by(children, (child) => { const result = _sortValueOf(child, currentSort.key, rootCount);
    return result; }, currentSort.direction);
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
      <span className='type-label'>
        {term !== undefined ? <TermHint term={term}>{label}</TermHint> : label}
      </span>
      <span className='type-value mt-0.5'>
        {value ?? <span className='text-[var(--foreground-muted)]'>&mdash;</span>}
      </span>
    </div>
  );
}

type SignalMetricsPropsType = {
  'groupSignals': Protocol.DrilldownSignalMetricsType | null | undefined;
};

const SIGNAL_LABELS: ReadonlyArray<readonly [keyof NonNullable<Protocol.DrilldownSignalMetricsType['signals']>, string]> = [
  ['cadence', 'Cadence'],
  ['contamination', 'Contamination'],
  ['delayedValue', 'Delayed value'],
  ['monetization', 'Monetization'],
  ['platformTruth', 'Platform truth'],
  ['suppression', 'Suppression'],
  ['validity', 'Validity']
];

function SignalMetrics({ groupSignals }: SignalMetricsPropsType): React.JSX.Element {
  if (groupSignals === null || groupSignals === undefined) {
    return (
      <div
        aria-label="Pocket signal metrics"
        className='flex flex-wrap items-center gap-3 px-3 py-2 mb-2 rounded bg-[var(--surface-raised)] border border-[var(--border-subtle)]'
      >
        <span className='text-[12px] text-[var(--foreground-muted)]'>Signal metrics unavailable for this scope.</span>
      </div>
    );
  }

  return (
    <div
      aria-label="Pocket signal metrics"
      className='flex flex-col gap-3 px-3 py-2 mb-2 rounded bg-[var(--surface-raised)] border border-[var(--border-subtle)]'
    >
      <div className='flex flex-wrap items-center gap-3'>
        <MetricCell label="Tier" value={groupSignals.tier} />
        <div className='w-px h-6 bg-[var(--border-subtle)] shrink-0' />
        <MetricCell
          label="Confidence"
          value={groupSignals.confidence !== null ? DrilldownMetrics.formatRate(groupSignals.confidence) : null}
        />
        <div className='w-px h-6 bg-[var(--border-subtle)] shrink-0' />
        <MetricCell
          label="Score"
          value={groupSignals.trafficQuality !== null ? DrilldownMetrics.formatRate(groupSignals.trafficQuality) : null}
        />
        <div className='w-px h-6 bg-[var(--border-subtle)] shrink-0' />
        <MetricCell label="Sample" value={groupSignals.sampleSize.toLocaleString()} />
      </div>
      <div className='grid grid-cols-2 gap-2 md:grid-cols-4 xl:grid-cols-7'>
        {SIGNAL_LABELS.map(([signalKey, label]) => {
          const value = groupSignals.signals?.[signalKey] ?? null;
          return (
            <div key={signalKey} className='rounded border border-[var(--border-subtle)] px-2 py-1'>
              <div className='text-[11px] text-[var(--foreground-muted)]'>{label}</div>
              <div className='text-[12px] font-medium'>
                {value !== null ? DrilldownMetrics.formatRate(value) : '—'}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

function GroupSignalSummary({ node }: { 'node': Protocol.DrilldownGroupNodeType }): React.JSX.Element | null {
  const signalState = node.signals;
  if (signalState === null || signalState === undefined) {
    return null;
  }
  return (
    <span className='mt-1 flex flex-wrap items-center gap-1 text-[11px] text-[var(--foreground-muted)]'>
      <span>{signalState.tier ?? 'unrated'}</span>
      <span>·</span>
      <span>score {signalState.trafficQuality !== null ? DrilldownMetrics.formatRate(signalState.trafficQuality) : '—'}</span>
      <span>·</span>
      <span>conf {signalState.confidence !== null ? DrilldownMetrics.formatRate(signalState.confidence) : '—'}</span>
      {SIGNAL_LABELS.map(([signalKey, label]) => {
        const value = signalState.signals?.[signalKey] ?? null;
        return (
          <span key={signalKey} className='rounded border border-[var(--border-subtle)] px-1.5 py-0.5'>
            {label}: {value !== null ? DrilldownMetrics.formatRate(value) : '—'}
          </span>
        );
      })}
    </span>
  );
}

function countGroupedNodes(node: Protocol.DrilldownGroupNodeType | null): number {
  if (node === null) {
    return 0;
  }
  const children = node.grouped ?? [];
  let total = children.length;
  for (const child of children) {
    total += countGroupedNodes(child);
  }
  return total;
}

function countSignalNodes(node: Protocol.DrilldownGroupNodeType | null): number {
  if (node === null) {
    return 0;
  }
  const children = node.grouped ?? [];
  let total = node.signals !== null && node.signals !== undefined ? 1 : 0;
  for (const child of children) {
    total += countSignalNodes(child);
  }
  return total;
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

type GroupNodePropsType = {
  'currentSort': SortSpecType | null;
  'depth': number;
  'node': Protocol.DrilldownGroupNodeType;
  'rootCount': number;
};

function GroupNode({ currentSort, depth, node, rootCount }: GroupNodePropsType): React.JSX.Element {
  const [expanded, setExpanded] = useState(depth === 0);
  const sortedGrouped = _sortedChildren(node.grouped, currentSort, rootCount);
  const hasChildren = sortedGrouped.length > 0;
  const label = DrilldownExportRows.labelOf(node);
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
    return (
      <>
        {sortedGrouped.map((child, i) => {return (
          <GroupNode
            key={`${child.property ?? ''}-${child.value ?? ''}-${String(i)}`}
            currentSort={currentSort}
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
              <HelpTooltip content={toggleLabel}>
                <Button
                  type="button"
                  variant='ghost'
                  aria-label={toggleLabel}
                  onClick={(e) => { e.stopPropagation(); setExpanded(p => {return !p;}); }}
                  className='h-auto w-3 shrink-0 p-0 text-[10px] text-[var(--foreground-muted)] hover:bg-transparent'
                >
                  {expanded ? '▾' : '▸'}
                </Button>
              </HelpTooltip>
            )}
            {!hasChildren && <span className='w-3 shrink-0' />}
            <span className='min-w-0 inline-flex flex-col align-middle'>
              <span className='type-label'>{propertyLabel}</span>
              <span className='type-value ml-1'>{label}</span>
              <GroupSignalSummary node={node} />
            </span>
          </span>
        </td>
        <td className='py-1 text-right'>
          <TaxonomyBadge className='type-value' label={node.recordCount.toLocaleString()} />
        </td>
        <td className='py-1 text-right pl-2'>
          <DataValueCell align='right' className='type-value' value={sharePercent} />
        </td>
        <td className='py-1 text-right pl-2'>
          <DataValueCell align='right' className='type-value' format='currency' value={cpl} />
        </td>
        <td className='py-1 text-right pl-2'>
          <DataValueCell align='right' className='type-value' format='currency' value={node.counters.spend > 0 ? node.counters.spend : null} />
        </td>
        <td className='py-1 text-right pl-2'>
          <DataValueCell align='right' className='type-value' format='percent' value={approvedRate} />
        </td>
        <td className='py-1 text-right pl-2'>
          <DataValueCell align='right' className='type-value' format='percent' value={margin} />
        </td>
      </tr>
      {expanded && sortedGrouped.map((child, i) => {return (
        <GroupNode
          key={`${child.property ?? ''}-${child.value ?? ''}-${String(i)}`}
          currentSort={currentSort}
          depth={depth + 1}
          node={child}
          rootCount={rootCount}
        />
      );})}
    </>
  );
}

export function DrilldownPanel(): React.JSX.Element {
  const { drilldownConfig, drilldownCounters, drilldownRetainedCount, drilldownScope, drilldownStatus, drilldownTree, groupBy, pockets } = useAppSelector(
    (s) => {return {
      'drilldownConfig': s.drilldownConfig,
      'drilldownCounters': s.drilldownCounters,
      'drilldownRetainedCount': s.drilldownRetainedCount,
      'drilldownScope': s.drilldownScope,
      'drilldownStatus': s.drilldownStatus,
      'drilldownTree': s.drilldownTree,
      'groupBy': s.groupBy,
      'pockets': s.pockets
    };},
    shallowEqual
  );
  const dispatch = useDispatch();
  const [currentSort, setCurrentSort] = useState<SortSpecType | null>(null);

  if (drilldownScope === null || drilldownStatus.status === 'idle') {
    return (
      <div className='rounded border border-[var(--border-subtle)] bg-[var(--surface-raised)] px-3 py-4'>
        <p className='text-[var(--foreground-muted)] text-[13px]'>Load data to populate drilldown.</p>
      </div>
    );
  }

  if (drilldownStatus.status === 'error') {
    return (
      <div className='rounded border border-[var(--severity-critical)]/35 bg-[var(--surface-raised)] px-3 py-4'>
        <p className='text-[13px] text-[var(--severity-critical)]'>Drilldown failed: {drilldownStatus.message}</p>
      </div>
    );
  }

  if (drilldownStatus.status === 'loading') {
    return (
      <div className='rounded border border-[var(--border-subtle)] bg-[var(--surface-raised)] px-3 py-4 flex items-center justify-center'>
        <Spinner />
      </div>
    );
  }

  const rootCount = drilldownTree?.recordCount ?? 0;
  const hasChildren = drilldownTree?.grouped !== null && drilldownTree?.grouped !== undefined && drilldownTree.grouped.length > 0;
  const groupedNodeCount = countGroupedNodes(drilldownTree);
  const signalNodeCount = countSignalNodes(drilldownTree);
  const signalPayloadBytes = drilldownTree === null ? 0 : new TextEncoder().encode(JSON.stringify(drilldownTree)).length;

  // F-U-11: total is the pocket's full, uncapped count (fold accumulator);
  // retained is how many of those records actually made it into the graph
  // and this drilldown tree. They only diverge under retention-cap eviction.
  const totalCount = drilldownCounters?.totalCount ?? 0;
  const isPartiallyRetained = DrilldownMetrics.isPartiallyRetained(drilldownRetainedCount, totalCount);
  const activePocketId = drilldownScope.kind === 'pocket' ? drilldownScope.pocketId : null;
  const scopeLabel = drilldownScope.kind === 'pocket'
    ? (() => {
      const pocket = pockets.get(drilldownScope.pocketId);
      return pocket !== undefined ? PocketLabel.format(pocket) : drilldownScope.pocketId;
    })()
    : DrilldownScope.label(drilldownScope);
  const actions = activePocketId === null ? undefined : (
    <div className='flex flex-wrap gap-2'>
      <Button
        type='button'
        variant='outline'
        size='sm'
        onClick={() => { ExperimentDeepLink.open(dispatch, 'holdout', drilldownConfig, groupBy, activePocketId); }}
      >
        Refresh holdout enrichment
      </Button>
      <Button
        type='button'
        variant='outline'
        size='sm'
        onClick={() => { ExperimentDeepLink.open(dispatch, 'landing', drilldownConfig, groupBy, activePocketId); }}
      >
        Compare landing pages
      </Button>
    </div>
  );
  const header = (
    <ResultContextStrip actions={actions}>
      <div className='min-w-0'>
        <h3 className='type-section'>Drilldown</h3>
        <p className='type-hint truncate'>Scope: {scopeLabel}</p>
      </div>
    </ResultContextStrip>
  );
  const utility = (
    <div className='flex flex-col gap-3'>
      {drilldownCounters !== null && <SignalMetrics groupSignals={drilldownTree?.signals} />}
    </div>
  );
  const table = (
    <section aria-label="Drilldown tree">
      {isPartiallyRetained && (
        <RetentionCapBanner retained={drilldownRetainedCount ?? 0} total={totalCount} />
      )}
      {drilldownTree === null && !isPartiallyRetained && (
        <p className='text-center text-[var(--foreground-muted)] text-[13px] py-4'>No records in {scopeLabel}.</p>
      )}
      {drilldownTree !== null && hasChildren && (
        <table className='w-full text-left border-collapse'>
          <thead>
            <tr className='border-b border-[var(--border-subtle)]'>
              <SortableHeader sortKey='group' currentSort={currentSort} onSortChange={setCurrentSort} className='type-section pb-1' label='Group' />
              <SortableHeader sortKey='records' currentSort={currentSort} onSortChange={setCurrentSort} align='right' className='type-section pb-1 text-right' label='Records' />
              <SortableHeader sortKey='share' currentSort={currentSort} onSortChange={setCurrentSort} align='right' className='type-section pb-1 text-right pl-2' label='Share' />
              <SortableHeader sortKey='cpl' currentSort={currentSort} onSortChange={setCurrentSort} align='right' className='type-section pb-1 text-right pl-2' label={<TermHint term='cpl'>CPL</TermHint>} />
              <SortableHeader sortKey='spend' currentSort={currentSort} onSortChange={setCurrentSort} align='right' className='type-section pb-1 text-right pl-2' label={<TermHint term='spend'>Spend</TermHint>} />
              <SortableHeader sortKey='approvedRate' currentSort={currentSort} onSortChange={setCurrentSort} align='right' className='type-section pb-1 text-right pl-2' label={<TermHint term='approvedLeadRate'>Appr %</TermHint>} />
              <SortableHeader sortKey='margin' currentSort={currentSort} onSortChange={setCurrentSort} align='right' className='type-section pb-1 text-right pl-2' label={<TermHint term='margin'>Margin</TermHint>} />
            </tr>
          </thead>
          <tbody>
            <GroupNode currentSort={currentSort} depth={0} node={drilldownTree} rootCount={rootCount} />
          </tbody>
        </table>
      )}
      {drilldownTree !== null && !hasChildren && (
        <p className='text-center text-[var(--foreground-muted)] text-[13px] py-4'>
          No further breakdown &mdash; all {rootCount.toLocaleString()} record{rootCount === 1 ? '' : 's'} in {scopeLabel} share the same grouping values.
        </p>
      )}
    </section>
  );

  return (
    <div
      className='space-y-3'
      data-drilldown-group-count={groupedNodeCount}
      data-drilldown-record-count={rootCount}
      data-drilldown-signal-node-count={signalNodeCount}
      data-drilldown-signal-payload-bytes={signalPayloadBytes}
    >
      {header}
      {utility}
      <div className='overflow-x-auto'>
        {table}
      </div>
    </div>
  );
}
