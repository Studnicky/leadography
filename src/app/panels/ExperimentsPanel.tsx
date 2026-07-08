/**
 * ExperimentsPanel — enrichment-emitted experiment analysis.
 *
 * Displays three analyses over the current fold/records:
 *   - Holdout suggestions: pockets that warrant a retest due to ambiguous signal.
 *   - Creative correlation: per-dimension signal performance ranking.
 *   - Landing page diff: before/after approval-rate shift across landing pages,
 *     shown as both a table and a before/after chart (top 15 by shift magnitude).
 *
 * Reads state.experimentHistory (F-PERF-11) — every run the FSM retains,
 * newest-first, capped at 20 — and derives the latest run per analysis type for
 * display, so a re-run of one analysis replaces its own section rather than
 * stacking a duplicate below it. History itself is FSM state, not component
 * state, so it survives this panel unmounting/remounting.
 *
 * Deep-link CTAs can select a pocket for the next experiment enrichment
 * readout and highlight its row when present.
 *
 * Each analysis's rows render in a bounded, "show more"-paginated window
 * (ExperimentsWindow) rather than all at once — Holdout Suggestions alone can
 * return ~3,000 rows, which unvirtualized is ~28k DOM nodes.
 *
 * @module
 */

import { useEffect, useMemo, useRef, useState } from 'react';

import type { DrillDownConfig } from '../../drilldown/schema/DrillDownConfig.js';
import type { SharedDataFilterFieldMapType } from '../lib/SharedDataFilterFieldMapType.js';
import type { SortSpecType } from '../lib/SortSpecType.js';
import type { Protocol } from '../worker/protocol.js';

import { DrilldownScope } from '../drilldown/DrilldownScope.js';
import { ProjectionDrilldown } from '../drilldown/ProjectionDrilldown.js';
import { applyDrilldownWindowedCells, useDrilldownWindowedCells } from '../drilldown/useDrilldownWindowedCells.js';
import { DataSort } from '../lib/DataSort.js';
import { NumericFormat } from '../lib/NumericFormat.js';
import { ProfitActions } from '../ops/ProfitActions.js';
import { ProfitGraphPaths } from '../ops/ProfitGraphPaths.js';
import { PocketLabel } from '../lib/PocketLabel.js';
import { GeoFilter } from '../map/GeoFilter.js';
import { shallowEqual } from '../react/shallowEqual.js';
import { useAppSelector } from '../react/useAppSelector.js';
import { useDispatch } from '../react/useDispatch.js';
import { Button } from '../ui/button.js';
import { HelpTooltip } from '../ui/HelpTooltip.js';
import { Spinner } from '../ui/Spinner.js';
import { ExperimentAnalysisVocab } from '../vocab/ExperimentAnalysisVocab.js';
import { Humanize } from '../vocab/Humanize.js';
import { TermHint } from '../vocab/TermHint.js';
import { TierVocab } from '../vocab/TierVocab.js';
import { BottomPanelLayout } from './BottomPanelLayout.js';
import { DataExportButton } from './DataExportButton.js';
import { ExperimentsChart } from './ExperimentsChart.js';
import { ExperimentsWindow } from './ExperimentsWindow.js';
import { SortableHeader } from './SortableHeader.js';

/** Ordered list of all analysis types for consistent display. */
const ANALYSIS_ORDER: Protocol.ExperimentAnalysisType[] = ['holdout', 'creative', 'landing'];

/** One-line description of what each analysis computes. */
const ANALYSIS_DESCRIPTIONS: Record<Protocol.ExperimentAnalysisType, string> = {
  'creative': 'Ranks creative dimensions by signal strength across the current fold.',
  'holdout': 'Identifies pockets with ambiguous signal that warrant a controlled retest.',
  'landing': 'Measures approval-rate shift across landing pages before and after a cohort split.'
};

type ExperimentColumnSpecType = {
  readonly 'format'?: (value: null | number | string) => string;
  readonly 'key': string;
  readonly 'label': string;
  readonly 'widthClass': string;
};

function _percentCell(value: null | number | string): string {
  return typeof value === 'number' ? NumericFormat.percent(value) : '—';
}

function _currencyCell(value: null | number | string): string {
  if (typeof value !== 'number') { return '—'; }
  return value.toLocaleString('en-US', {
    'currency': 'USD',
    'maximumFractionDigits': Math.abs(value) >= 100 ? 0 : 2,
    'style': 'currency'
  });
}

function _enumCell(value: null | number | string): string {
  return typeof value === 'string' ? Humanize.label(value) : '—';
}

/**
 * Explicit column order/labels/widths per analysis type — deriving columns
 * from `Object.keys(row)` puts them in alphabetical key order with no width
 * control, which forces free-text columns (e.g. rationale) into a
 * character-wide sliver that wraps a dozen lines per row.
 */
const _COLUMN_SPECS: Record<Protocol.ExperimentAnalysisType, readonly ExperimentColumnSpecType[]> = {
  'creative': [
    { 'key': 'dimensionValue', 'label': 'Value', 'widthClass': 'w-48' },
    { 'format': _enumCell, 'key': 'dimensionField', 'label': 'Dimension', 'widthClass': 'w-28' },
    { 'format': _enumCell, 'key': 'signal', 'label': 'Signal', 'widthClass': 'w-36' },
    { 'format': _percentCell, 'key': 'signalMean', 'label': 'Signal Mean', 'widthClass': 'w-24' },
    { 'format': _percentCell, 'key': 'lift', 'label': 'Lift', 'widthClass': 'w-20' },
    { 'key': 'rank', 'label': 'Rank', 'widthClass': 'w-16' },
    { 'key': 'sampleSize', 'label': 'Sample Size', 'widthClass': 'w-24' }
  ],
  'holdout': [
    { 'key': 'pocketId', 'label': 'Pocket ID', 'widthClass': 'w-48' },
    { 'format': _enumCell, 'key': 'suggestionCategory', 'label': 'Category', 'widthClass': 'w-28' },
    { 'format': _enumCell, 'key': 'currentTier', 'label': 'Tier', 'widthClass': 'w-16' },
    { 'format': _percentCell, 'key': 'currentScore', 'label': 'Score', 'widthClass': 'w-16' },
    { 'format': _percentCell, 'key': 'currentConfidence', 'label': 'Confidence', 'widthClass': 'w-20' },
    { 'format': _percentCell, 'key': 'expectedInformationGain', 'label': 'Info Gain', 'widthClass': 'w-20' },
    { 'format': _currencyCell, 'key': 'expectedDollarImpact', 'label': 'Dollar Impact', 'widthClass': 'w-24' },
    { 'key': 'priorityScore', 'label': 'Priority', 'widthClass': 'w-20' },
    { 'format': _percentCell, 'key': 'estimatedPower', 'label': 'Power', 'widthClass': 'w-16' },
    { 'format': _enumCell, 'key': 'powerReadiness', 'label': 'Readiness', 'widthClass': 'w-24' },
    { 'key': 'recommendedSampleSize', 'label': 'Target N', 'widthClass': 'w-20' },
    { 'key': 'sampleShortfall', 'label': 'N Gap', 'widthClass': 'w-20' },
    { 'format': _percentCell, 'key': 'minimumDetectableEffect', 'label': 'MDE', 'widthClass': 'w-16' },
    { 'format': _enumCell, 'key': 'holdoutDimension', 'label': 'Dimension', 'widthClass': 'w-24' },
    { 'key': 'geoTestDesign', 'label': 'Geo Test', 'widthClass': 'w-72' },
    { 'key': 'rationale', 'label': 'Rationale', 'widthClass': 'w-72' }
  ],
  'landing': [
    { 'key': 'landingPageUrl', 'label': 'Landing Page', 'widthClass': 'w-56' },
    { 'format': _enumCell, 'key': 'shiftDirection', 'label': 'Shift', 'widthClass': 'w-20' },
    { 'format': _percentCell, 'key': 'beforeApprovedLeadRate', 'label': 'Before Rate', 'widthClass': 'w-24' },
    { 'format': _percentCell, 'key': 'afterApprovedLeadRate', 'label': 'After Rate', 'widthClass': 'w-24' },
    { 'format': _percentCell, 'key': 'deltaApprovedLeadRate', 'label': 'Rate Delta', 'widthClass': 'w-24' },
    { 'format': _percentCell, 'key': 'magnitude', 'label': 'Magnitude', 'widthClass': 'w-24' },
    { 'key': 'beforeSampleSize', 'label': 'Before N', 'widthClass': 'w-20' },
    { 'key': 'afterSampleSize', 'label': 'After N', 'widthClass': 'w-20' }
  ]
};

function _cellDisplay(col: ExperimentColumnSpecType, val: null | number | string): string {
  if (col.format !== undefined) { return col.format(val); }
  if (val === null) { return '—'; }
  return String(val);
}

/** The only fields across the 3 analyses' row shapes that are actually
 * numeric — everything else in `_COLUMN_SPECS` (ids, enum labels, free-text
 * rationale) sorts lexicographically as a string. */
const _NUMERIC_SORT_FIELDS: ReadonlySet<string> = new Set([
  'afterApprovedLeadRate', 'afterSampleSize', 'beforeApprovedLeadRate', 'beforeSampleSize',
  'currentConfidence', 'currentScore', 'deltaApprovedLeadRate', 'estimatedPower',
  'expectedInformationGain', 'expectedDollarImpact', 'lift', 'magnitude',
  'minimumDetectableEffect', 'priorityScore', 'rank', 'recommendedSampleSize',
  'sampleShortfall', 'sampleSize', 'signalMean'
]);

function _sortValueOf(row: Protocol.ExperimentRowType, key: string): number | string {
  const val = row[key];
  if (_NUMERIC_SORT_FIELDS.has(key)) {
    return typeof val === 'number' ? val : 0;
  }
  return typeof val === 'string' ? val : '';
}

function _projectionValueOf(row: Protocol.ExperimentRowType, key: string): string | null {
  const value = row[key];
  if (value === null || value === undefined) { return null; }
  if (typeof value === 'number') { return Number.isFinite(value) ? String(value) : null; }
  return value;
}

/** True for any of the 4 known tier keys — `currentTier` on holdout rows is
 * an untyped `Record<string, ...>` value, not narrowed to `LeadTierType` by
 * `ExperimentRowType`, so this guards the value before handing it to
 * `SharedDataFilter`'s tier-keyed accessor. */
function _isLeadTier(value: string): value is Protocol.LeadTierType {
  const result = TierVocab.all().some((t) => { const match = t.tier === value;
    return match; });
  return result;
}

function experimentFieldMap(
  analysis: Protocol.ExperimentAnalysisType,
  pockets: ReadonlyMap<string, Protocol.GeoSegmentMetricsType>
): SharedDataFilterFieldMapType<Protocol.ExperimentRowType> {
  if (analysis === 'holdout') {
    return {
      'country': (row) => {
        const pocketId = row['pocketId'];
        return typeof pocketId === 'string' ? pockets.get(pocketId)?.country ?? null : null;
      },
      'device': (row) => {
        const pocketId = row['pocketId'];
        return typeof pocketId === 'string' ? pockets.get(pocketId)?.device ?? null : null;
      },
      'geo': (row) => {
        const pocketId = row['pocketId'];
        const pocket = typeof pocketId === 'string' ? pockets.get(pocketId) : undefined;
        return pocket === undefined ? null : GeoFilter.resolutionOf(pocket);
      },
      'source': (row) => {
        const pocketId = row['pocketId'];
        return typeof pocketId === 'string' ? pockets.get(pocketId)?.source ?? null : null;
      },
      'tier': (row) => {
        const val = row['currentTier'];
        return typeof val === 'string' && _isLeadTier(val) ? val : null;
      }
    };
  }
  if (analysis === 'creative') {
    return {
      'source': (row) => {
        const dimension = row['dimensionField'];
        const value = row['dimensionValue'];
        return dimension === 'platform' && typeof value === 'string' ? value : null;
      }
    };
  }
  return {};
}

function experimentPocketIdOf(row: Protocol.ExperimentRowType): string | null {
  const value = row['pocketId'];
  return typeof value === 'string' && value !== '' ? value : null;
}

function experimentProjectionAccessors(
  analysis: Protocol.ExperimentAnalysisType
): Record<string, (row: Protocol.ExperimentRowType) => string | null> {
  return {
    'afterApprovedLeadRate': (row) => { const result = _projectionValueOf(row, 'afterApprovedLeadRate');
      return result; },
    'afterSampleSize': (row) => { const result = _projectionValueOf(row, 'afterSampleSize');
      return result; },
    'analysis': () => { const result = analysis;
      return result; },
    'beforeApprovedLeadRate': (row) => { const result = _projectionValueOf(row, 'beforeApprovedLeadRate');
      return result; },
    'beforeSampleSize': (row) => { const result = _projectionValueOf(row, 'beforeSampleSize');
      return result; },
    'currentConfidence': (row) => { const result = _projectionValueOf(row, 'currentConfidence');
      return result; },
    'currentScore': (row) => { const result = _projectionValueOf(row, 'currentScore');
      return result; },
    'currentTier': (row) => { const result = _projectionValueOf(row, 'currentTier');
      return result; },
    'deltaApprovedLeadRate': (row) => { const result = _projectionValueOf(row, 'deltaApprovedLeadRate');
      return result; },
    'dimensionField': (row) => { const result = _projectionValueOf(row, 'dimensionField');
      return result; },
    'dimensionValue': (row) => { const result = _projectionValueOf(row, 'dimensionValue');
      return result; },
    'estimatedPower': (row) => { const result = _projectionValueOf(row, 'estimatedPower');
      return result; },
    'expectedInformationGain': (row) => { const result = _projectionValueOf(row, 'expectedInformationGain');
      return result; },
    'expectedDollarImpact': (row) => { const result = _projectionValueOf(row, 'expectedDollarImpact');
      return result; },
    'geoTestDesign': (row) => { const result = _projectionValueOf(row, 'geoTestDesign');
      return result; },
    'holdoutDimension': (row) => { const result = _projectionValueOf(row, 'holdoutDimension');
      return result; },
    'landingPageUrl': (row) => { const result = _projectionValueOf(row, 'landingPageUrl');
      return result; },
    'lift': (row) => { const result = _projectionValueOf(row, 'lift');
      return result; },
    'magnitude': (row) => { const result = _projectionValueOf(row, 'magnitude');
      return result; },
    'minimumDetectableEffect': (row) => { const result = _projectionValueOf(row, 'minimumDetectableEffect');
      return result; },
    'pocketId': (row) => { const result = _projectionValueOf(row, 'pocketId');
      return result; },
    'powerReadiness': (row) => { const result = _projectionValueOf(row, 'powerReadiness');
      return result; },
    'priorityScore': (row) => { const result = _projectionValueOf(row, 'priorityScore');
      return result; },
    'rank': (row) => { const result = _projectionValueOf(row, 'rank');
      return result; },
    'recommendedSampleSize': (row) => { const result = _projectionValueOf(row, 'recommendedSampleSize');
      return result; },
    'sampleSize': (row) => { const result = _projectionValueOf(row, 'sampleSize');
      return result; },
    'sampleShortfall': (row) => { const result = _projectionValueOf(row, 'sampleShortfall');
      return result; },
    'shiftDirection': (row) => { const result = _projectionValueOf(row, 'shiftDirection');
      return result; },
    'signal': (row) => { const result = _projectionValueOf(row, 'signal');
      return result; },
    'signalMean': (row) => { const result = _projectionValueOf(row, 'signalMean');
      return result; },
    'suggestionCategory': (row) => { const result = _projectionValueOf(row, 'suggestionCategory');
      return result; }
  };
}

function experimentDiscoveryGraphPaths(pocket: Protocol.GeoSegmentMetricsType | undefined): string[] {
  if (pocket === undefined) { return []; }
  return [...ProfitGraphPaths.forPocket(pocket)];
}

function experimentMetricTable(row: Protocol.ExperimentRowType, pocket: Protocol.GeoSegmentMetricsType | undefined): readonly Record<string, number | string | null>[] {
  const metrics = pocket?.profitMetrics;
  return [
    { 'metric': 'expectedInformationGain', 'value': typeof row['expectedInformationGain'] === 'number' ? row['expectedInformationGain'] : null },
    { 'metric': 'expectedDollarImpact', 'value': typeof row['expectedDollarImpact'] === 'number' ? row['expectedDollarImpact'] : null },
    { 'metric': 'priorityScore', 'value': typeof row['priorityScore'] === 'number' ? row['priorityScore'] : null },
    { 'metric': 'estimatedPower', 'value': typeof row['estimatedPower'] === 'number' ? row['estimatedPower'] : null },
    { 'metric': 'recommendedSampleSize', 'value': typeof row['recommendedSampleSize'] === 'number' ? row['recommendedSampleSize'] : null },
    { 'metric': 'sampleShortfall', 'value': typeof row['sampleShortfall'] === 'number' ? row['sampleShortfall'] : null },
    { 'metric': 'spend', 'value': metrics?.spend ?? null },
    { 'metric': 'margin', 'value': metrics?.margin ?? null },
    { 'metric': 'truthGapRate', 'value': metrics?.truthGapRate ?? null },
    { 'metric': 'rejectionRate', 'value': metrics?.rejectionRate ?? null }
  ];
}

function experimentExportPacket(
  analysis: Protocol.ExperimentAnalysisType,
  row: Protocol.ExperimentRowType,
  drilldownConfig: DrillDownConfig.Type,
  drilldownScope: Protocol.DrilldownScopeType | null,
  groupBy: readonly string[],
  pockets: ReadonlyMap<string, Protocol.GeoSegmentMetricsType>
): string | null {
  if (analysis !== 'holdout') { return null; }
  const pocketId = experimentPocketIdOf(row);
  const pocket = pocketId === null ? undefined : pockets.get(pocketId);
  const action = pocket === undefined ? null : ProfitActions.of(pocket);
  const result = JSON.stringify({
    'analysis': analysis,
    'campaignIds': pocket?.campaignIds ?? [],
    'drilldownConfig': drilldownConfig,
    'drilldownScope': drilldownScope,
    'expectedImpact': action?.expectedImpact ?? null,
    'graphPaths': experimentDiscoveryGraphPaths(pocket),
    'groupBy': groupBy,
    'metricTable': experimentMetricTable(row, pocket),
    'packetType': 'experimentPacket',
    'pocketId': pocketId,
    'profitAction': action,
    'profitDiscovery': pocket?.profitDiscovery ?? null,
    'profitMetrics': pocket?.profitMetrics ?? null,
    'recommendation': row,
    'rowEvidence': {
      'campaignIds': pocket?.campaignIds ?? [],
      'sampleIris': pocket?.sampleIris ?? [],
      'sourceRows': pocket?.sourceRows ?? []
    },
    'sampleIris': pocket?.sampleIris ?? [],
    'sourceRows': pocket?.sourceRows ?? [],
    'summaryRecommendation': pocket === undefined
      ? null
      : `Refresh ${analysis} for ${PocketLabel.format(pocket)} (${pocket.pocketId}) before moving budget.`
  });
  return result;
}

function isProjectionColumn(key: string): boolean {
  return experimentProjectionAccessors('holdout')[key] !== undefined;
}

class ExperimentProjection {
  static pocketRows(
    analysis: Protocol.ExperimentAnalysisType,
    field: string,
    value: string,
    rows: readonly Protocol.ExperimentRowType[],
    pockets: ReadonlyMap<string, Protocol.GeoSegmentMetricsType>
  ): Protocol.GeoSegmentMetricsType[] {
    const byDirectPocketId = ProjectionDrilldown.pocketIdsFromRows(rows, experimentPocketIdOf)
      .flatMap((pocketId) => {
        const pocket = pockets.get(pocketId);
        return pocket === undefined ? [] : [pocket];
      });
    if (byDirectPocketId.length > 0) { return byDirectPocketId; }
    const pocketRows = Array.from(pockets.values());
    if (analysis === 'landing' && field === 'landingPageUrl') {
      return pocketRows.filter((pocket) => { return pocket.page === value; });
    }
    if (analysis !== 'creative' || field !== 'dimensionValue') { return []; }
    const dimensionField = rows.find((row) => { return _projectionValueOf(row, 'dimensionValue') === value; })?.['dimensionField'];
    if (dimensionField === 'platform') {
      return pocketRows.filter((pocket) => { return pocket.source === value; });
    }
    if (dimensionField === 'offerId') {
      return pocketRows.filter((pocket) => { return pocket.offer === value; });
    }
    return [];
  }
}

type AnalysisSectionPropsType = {
  'analysis': Protocol.ExperimentAnalysisType;
  'drilldownConfig': DrillDownConfig.Type;
  'drilldownScope': Protocol.DrilldownScopeType | null;
  'groupBy': readonly string[];
  'highlightPocketId': string | null;
  'pockets': ReadonlyMap<string, Protocol.GeoSegmentMetricsType>;
  'rows': readonly Protocol.ExperimentRowType[];
};

/**
 * One analysis's results: heading, optional chart (landing only), and a
 * bounded "show more"-paginated table. Its own component (not inlined in a
 * `.map()`) so `useMemo`/`useState` are called once per analysis instance,
 * not per loop iteration in the parent — satisfies the Rules of Hooks and
 * memoizes the windowed slice + chart series against actual row-set changes
 * (F-PERF-3), not every render.
 */
function _AnalysisSection({ analysis, drilldownConfig, drilldownScope, groupBy, highlightPocketId, pockets, rows }: AnalysisSectionPropsType): React.JSX.Element {
  const [visibleCount, setVisibleCount] = useState(ExperimentsWindow.PAGE_SIZE);
  const [currentSort, setCurrentSort] = useState<SortSpecType | null>(null);
  const highlightRowRef = useRef<HTMLTableRowElement | null>(null);
  const dispatch = useDispatch();

  const sortedRows = useMemo(() => {
    if (currentSort === null) { return rows; }
    const result = DataSort.by(
      rows,
      (row) => { const result2 = _sortValueOf(row, currentSort.key);
        return result2; },
      currentSort.direction
    );
    return result;
  }, [rows, currentSort]);

  const visibleRows = useMemo(
    () => { const result = ExperimentsWindow.visibleRows(sortedRows, visibleCount);
      return result; },
    [sortedRows, visibleCount]
  );

  const columns = _COLUMN_SPECS[analysis];
  const columnKeys = useMemo(() => { const result = columns.map((c) => { const key = c.key;
    return key; });
  return result; }, [columns]);
  const exportColumns = useMemo(() => {
    const result = analysis === 'holdout' ? [...columnKeys, 'experimentPacket'] : columnKeys;
    return result;
  }, [analysis, columnKeys]);
  const exportRows = useMemo(() => {
    const result = sortedRows.map((row): Record<string, unknown> => {
      const packet = experimentExportPacket(analysis, row, drilldownConfig, drilldownScope, groupBy, pockets);
      if (packet === null) { return row; }
      return {
        ...row,
        'experimentPacket': packet
      };
    });
    return result;
  }, [analysis, drilldownConfig, drilldownScope, groupBy, pockets, sortedRows]);

  const hasMore = visibleCount < sortedRows.length;

  useEffect(() => {
    highlightRowRef.current?.scrollIntoView({ 'behavior': 'smooth', 'block': 'center' });
  }, [highlightPocketId]);

  function runProjection(field: string, value: string): void {
    const accessors = experimentProjectionAccessors(analysis);
    const accessor = accessors[field];
    if (accessor === undefined) { return; }
    const selectedRows = rows.filter((row) => { return accessor(row) === value; });
    const projection: Protocol.DrilldownProjectionScopeType = { 'field': field, 'panel': 'experiments', 'values': [value] };
    const exactPockets = ExperimentProjection.pocketRows(analysis, field, value, selectedRows, pockets);
    if (exactPockets.length > 0) {
      ProjectionDrilldown.runPocketSet({
        'config': drilldownConfig,
        'dispatch': dispatch,
        'groupBy': groupBy,
        'pocketIdOf': (pocket) => { const result = pocket.pocketId;
          return result; },
        'projection': projection,
        'queryIdPrefix': `exp-${analysis}-${field}`,
        'rows': exactPockets,
        'sourceScope': drilldownScope
      });
      return;
    }
    ProjectionDrilldown.runFilter({
      'config': drilldownConfig,
      'dispatch': dispatch,
      'groupBy': groupBy,
      'projection': projection,
      'queryIdPrefix': `exp-${analysis}-${field}`,
      'sourceScope': drilldownScope
    });
  }

  return (
    <div>
      <h3 className='type-section mb-1'>
        {analysis === 'holdout'
          ? <><TermHint term='holdout'>Holdout</TermHint> Suggestions</>
          : ExperimentAnalysisVocab.label(analysis)}
        <span className='ml-2 type-label font-normal'>({rows.length} rows)</span>
      </h3>
      <p className='type-label mb-2'>
        {ANALYSIS_DESCRIPTIONS[analysis]}
      </p>
      {rows.length === 0 ? (
        <p className='type-label'>No results.</p>
      ) : (
        <>
          <div className='flex items-center justify-end gap-3 mb-2'>
            <DataExportButton
              rows={exportRows}
              columns={exportColumns}
              filenameBase={`experiments-${analysis}`}
            />
          </div>
          <div className='overflow-x-auto'>
            <table className='w-full table-fixed border-collapse text-left'>
              <thead>
                <tr className='border-b border-[var(--border-subtle)]'>
                  {columns.map((col) => {
                    return (
                      <SortableHeader
                        key={col.key}
                        sortKey={col.key}
                        currentSort={currentSort}
                        onSortChange={setCurrentSort}
                        className={`type-section pb-1 pr-3 ${col.widthClass}`}
                        label={col.label}
                      />
                    );
                  })}
                </tr>
              </thead>
              <tbody className='divide-y divide-[var(--border-subtle)]'>
                {visibleRows.map((row, i) => {
                  const isHighlighted = highlightPocketId !== null && row['pocketId'] === highlightPocketId;
                  return (
                    <tr
                      key={i}
                      ref={isHighlighted ? highlightRowRef : undefined}
                      className={isHighlighted ? 'bg-[var(--primary)]/15' : 'hover:bg-[var(--surface-raised)]'}
                    >
                      {columns.map((col) => {
                        const val = row[col.key] ?? null;
                        if (col.key === 'pocketId' && typeof val === 'string') {
                          const pocket = pockets.get(val);
                          return (
                            <td key={col.key} className={`type-value py-1 pr-3 min-w-0 break-words ${col.widthClass}`}>
                              <HelpTooltip content={val}>
                                <Button
                                  type='button'
                                  variant='link'
                                  aria-label={val}
                                  className='h-auto p-0 type-value hover:!text-[var(--primary)]'
                                  onClick={() => {
                                    dispatch({ 'pocketId': val, 'queryId': `exp-pocket-${Date.now()}`, 'type': 'SELECT_POCKET' });
                                    ProjectionDrilldown.runPocket({
                                      'config': drilldownConfig,
                                      'dispatch': dispatch,
                                      'groupBy': groupBy,
                                      'pocketId': val,
                                      'projection': { 'field': 'pocketId', 'panel': 'experiments', 'values': [val] },
                                      'queryIdPrefix': 'exp-pocket'
                                    });
                                    if (pocket !== undefined) {
                                      dispatch({ 'lat': pocket.lat, 'lng': pocket.lng, 'type': 'FLY_TO', 'zoom': 6 });
                                    }
                                  }}
                                >
                                  {pocket !== undefined ? PocketLabel.format(pocket) : val}
                                </Button>
                              </HelpTooltip>
                            </td>
                          );
                        }
                        const display = _cellDisplay(col, val);
                        const projectionValue = isProjectionColumn(col.key) ? _projectionValueOf(row, col.key) : null;
                        return (
                          <td key={col.key} className={`type-value py-1 pr-3 min-w-0 break-words ${col.widthClass}`}>
                            {projectionValue === null ? display : (
                              <Button
                                type='button'
                                variant='link'
                                className='h-auto p-0 type-value text-left hover:!text-[var(--primary)]'
                                onClick={() => { runProjection(col.key, projectionValue); }}
                              >
                                {display}
                              </Button>
                            )}
                          </td>
                        );
                      })}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <div className='flex items-center gap-2 mt-1'>
            <span className='type-label'>
              Showing {visibleRows.length.toLocaleString()} of {sortedRows.length.toLocaleString()} rows
            </span>
            {hasMore && (
              <Button
                type='button'
                variant='outline'
                size='sm'
                onClick={() => { setVisibleCount((current) => { const result = ExperimentsWindow.nextCount(current, sortedRows.length);
                  return result; }); }}
                className='h-auto type-label px-2 py-0.5 rounded border border-[var(--border)] hover:!text-[var(--foreground)] transition-colors'
              >
                Show more
              </Button>
            )}
          </div>
        </>
      )}
    </div>
  );
}

export function ExperimentsPanel(): React.JSX.Element {
  const { drilldownConfig, drilldownScope, experimentHistory, experimentPending, experimentPreselectPocketId, experimentStatus, groupBy, pockets } = useAppSelector(
    (s) => {return {
      'drilldownConfig': s.drilldownConfig,
      'drilldownScope': s.drilldownScope,
      'experimentHistory': s.experimentHistory,
      'experimentPending': s.experimentPending,
      'experimentPreselectPocketId': s.experimentPreselectPocketId,
      'experimentStatus': s.experimentStatus,
      'groupBy': s.groupBy,
      'pockets': s.pockets
    };},
    shallowEqual
  );
  const dispatch = useDispatch();
  const windowedCells = useDrilldownWindowedCells(drilldownConfig, 400);

  /** Hides the results section locally without touching the shared FSM history. */
  const [dismissed, setDismissed] = useState(false);
  const [highlightPocketId, setHighlightPocketId] = useState<string | null>(null);

  useEffect(() => {
    if (experimentPreselectPocketId !== null) {
      setHighlightPocketId(experimentPreselectPocketId);
      setDismissed(false);
      dispatch({ 'type': 'CLEAR_EXPERIMENT_PRESELECT' });
    }
  }, [experimentPreselectPocketId, dispatch]);

  const latestByAnalysis = useMemo(() => {
    const map = new Map<Protocol.ExperimentAnalysisType, Protocol.ExperimentRowType[]>();
    for (const entry of experimentHistory) {
      if (!map.has(entry.analysis)) {
        map.set(entry.analysis, entry.rows);
      }
    }
    return map;
  }, [experimentHistory]);

  const scopedLatestByAnalysis = useMemo(() => {
    const map = new Map<Protocol.ExperimentAnalysisType, Protocol.ExperimentRowType[]>();
    for (const [analysis, rows] of latestByAnalysis) {
      const fieldMap = experimentFieldMap(analysis, pockets);
      const filtered = DrilldownScope.apply(rows, drilldownScope, fieldMap, (row) => {
        const pocketId = row['pocketId'];
        return typeof pocketId === 'string' ? pocketId : null;
      });
      const windowed = applyDrilldownWindowedCells(filtered, windowedCells.cellIds, (row) => {
        const pocketId = row['pocketId'];
        return typeof pocketId === 'string' ? pockets.get(pocketId) : undefined;
      });
      const projected = ProjectionDrilldown.applyProjection(windowed, drilldownScope, 'experiments', experimentProjectionAccessors(analysis));
      map.set(analysis, projected);
    }
    return map;
  }, [drilldownScope, latestByAnalysis, pockets, windowedCells.cellIds]);

  function runAnalysisProjection(
    analysis: Protocol.ExperimentAnalysisType,
    rows: readonly Protocol.ExperimentRowType[],
    field: string,
    value: string
  ): void {
    const accessors = experimentProjectionAccessors(analysis);
    const accessor = accessors[field];
    if (accessor === undefined) { return; }
    const selectedRows = rows.filter((row) => { return accessor(row) === value; });
    const projection: Protocol.DrilldownProjectionScopeType = { 'field': field, 'panel': 'experiments', 'values': [value] };
    const exactPockets = ExperimentProjection.pocketRows(analysis, field, value, selectedRows, pockets);
    if (exactPockets.length > 0) {
      ProjectionDrilldown.runPocketSet({
        'config': drilldownConfig,
        'dispatch': dispatch,
        'groupBy': groupBy,
        'pocketIdOf': (pocket) => { const result = pocket.pocketId;
          return result; },
        'projection': projection,
        'queryIdPrefix': `exp-${analysis}-${field}`,
        'rows': exactPockets,
        'sourceScope': drilldownScope
      });
      return;
    }
    ProjectionDrilldown.runFilter({
      'config': drilldownConfig,
      'dispatch': dispatch,
      'groupBy': groupBy,
      'projection': projection,
      'queryIdPrefix': `exp-${analysis}-${field}`,
      'sourceScope': drilldownScope
    });
  }

  function refreshExperiment(analysis: Protocol.ExperimentAnalysisType): void {
    setDismissed(false);
    ProjectionDrilldown.runFilter({
      'config': drilldownConfig,
      'dispatch': dispatch,
      'groupBy': groupBy,
      'projection': { 'field': 'analysis', 'panel': 'experiments', 'values': [analysis] },
      'queryIdPrefix': `exp-${analysis}`,
      'sourceScope': drilldownScope
    });
    const queryId = `exp-${String(Date.now())}`;
    dispatch({ 'analysis': analysis, 'params': {}, 'queryId': queryId, 'type': 'RUN_EXPERIMENT' });
  }

  const hasAnyResult = !dismissed && ANALYSIS_ORDER.some((a) => {
    const result = scopedLatestByAnalysis.has(a);
    return result;
  });
  const chartNode = hasAnyResult ? (
    <div className='flex flex-col gap-4'>
      {ANALYSIS_ORDER.map((analysis) => {
        const rows = scopedLatestByAnalysis.get(analysis);
        if (rows === undefined || rows.length === 0) { return null; }
        return (
          <section key={analysis} aria-label={`${ExperimentAnalysisVocab.label(analysis)} chart`} className='space-y-1.5'>
            <h3 className='type-section'>{ExperimentAnalysisVocab.label(analysis)}</h3>
            <ExperimentsChart
              analysis={analysis}
              onProjectionSelect={(field, value) => { runAnalysisProjection(analysis, rows, field, value); }}
              rows={rows}
            />
          </section>
        );
      })}
    </div>
  ) : undefined;

  return (
    <BottomPanelLayout
      header={<h2 className='type-section'>Experiment Enrichments</h2>}
      utility={
        <div className='flex flex-col gap-2'>
          {ANALYSIS_ORDER.map((analysis) => {
            return (
              <Button
                key={analysis}
                type='button'
                variant='outline'
                size='sm'
                disabled={experimentPending !== null}
                onClick={() => { refreshExperiment(analysis); }}
                className='h-auto w-full type-label px-2 py-1 rounded border border-[var(--border)] hover:!text-[var(--foreground)] disabled:opacity-40 transition-colors'
              >
                Refresh {ExperimentAnalysisVocab.label(analysis)}
              </Button>
            );
          })}
          {experimentStatus.status === 'loading' && experimentPending !== null && (
            <Spinner />
          )}
          {experimentStatus.status === 'error' && (
            <span className='type-label !text-[var(--severity-critical)]'>Experiment failed: {experimentStatus.message}</span>
          )}
          {hasAnyResult && (
            <Button
              type='button'
              variant='outline'
              size='sm'
              onClick={() => { setDismissed(true); }}
              className='h-auto w-full type-label px-2 py-1 rounded border border-[var(--border)] hover:!text-[var(--foreground)] transition-colors'
            >
              Clear results
            </Button>
          )}
        </div>
      }
      table={
        hasAnyResult ? (
          <div className='flex flex-col gap-4'>
            {ANALYSIS_ORDER.map((analysis) => {
              const rows = scopedLatestByAnalysis.get(analysis);
              if (rows === undefined) { return null; }
              return (
                <_AnalysisSection
                  key={analysis}
                  analysis={analysis}
                  drilldownConfig={drilldownConfig}
                  drilldownScope={drilldownScope}
                  groupBy={groupBy}
                  highlightPocketId={analysis === 'holdout' ? highlightPocketId : null}
                  pockets={pockets}
                  rows={rows}
                />
              );
            })}
          </div>
        ) : (
          <div className='flex items-center justify-center h-full text-[var(--foreground-muted)] text-[13px]'>
            <p>Experiment enrichments appear here when data is ready.</p>
          </div>
        )
      }
      chart={chartNode}
    />
  );
}
