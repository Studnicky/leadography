/**
 * DataGapPanel — lists per-pocket data gaps and global surface warnings.
 *
 * Plain/unstyled. Groups gaps by pocket (default) or by the shared drilldown
 * grouping key, labels low-sample pockets. Reads state via useAppState;
 * never dispatches (read-only panel) beyond the shared drilldown state.
 *
 * @module
 */

import { useMemo } from 'react';

import type { DrillDownConfig } from '../../drilldown/schema/DrillDownConfig.js';
import type { DataGap } from '../../schemas/analysis/DataGap.js';
import type { SharedDataFilterFieldMapType } from '../lib/SharedDataFilterFieldMapType.js';
import type { Protocol } from '../worker/protocol.js';

import { DrilldownScope } from '../drilldown/DrilldownScope.js';
import { ProjectionDrilldown } from '../drilldown/ProjectionDrilldown.js';
import { DataGroup } from '../lib/DataGroup.js';
import { PocketLabel } from '../lib/PocketLabel.js';
import { GeoFilter } from '../map/GeoFilter.js';
import { shallowEqual } from '../react/shallowEqual.js';
import { useAppSelector } from '../react/useAppSelector.js';
import { useDispatch } from '../react/useDispatch.js';
import { Button } from '../ui/button.js';
import { Spinner } from '../ui/Spinner.js';
import { Humanize } from '../vocab/Humanize.js';
import { TermHint } from '../vocab/TermHint.js';
import { BottomPanelLayout } from './BottomPanelLayout.js';
import { DataExportButton } from './DataExportButton.js';
import { DataGapChart } from './DataGapChart.js';
import { IngestLoadState } from './IngestLoadState.js';
import { PanelHeader } from './PanelHeader.js';
import { PanelUtilityBox } from './PanelUtilityBox.js';

type GapRowType = {
  readonly 'gap': DataGap.Type;
  readonly 'pocket': Protocol.GeoSegmentMetricsType | undefined;
};

type GlobalWarningRowType = {
  readonly 'index': number;
  readonly 'warning': string;
};

const GLOBAL_WARNING_FIELD = 'globalWarning';
const GLOBAL_WARNING_ACCESSORS: Record<string, (row: GlobalWarningRowType) => string | null> = {
  'globalWarning': (row) => { const result = row.warning;
    return result; }
};

const GROUP_KEY_FN = {
  'country': (row: GapRowType): string => { const result = row.pocket?.country ?? '';
    return result; },
  'daypart': (row: GapRowType): string => { const result = row.pocket?.daypart ?? '';
    return result; },
  'device': (row: GapRowType): string => { const result = row.pocket?.device ?? '';
    return result; },
  'geo': (row: GapRowType): string => { const result = row.pocket?.geoType ?? '';
    return result; },
  'metric': (row: GapRowType): string => { const result = row.gap.signal;
    return result; },
  'offer': (row: GapRowType): string => { const result = row.pocket?.offer ?? '';
    return result; },
  'offerId': (row: GapRowType): string => { const result = row.pocket?.offer ?? '';
    return result; },
  'page': (row: GapRowType): string => { const result = row.pocket?.page ?? '';
    return result; },
  'platform': (row: GapRowType): string => { const result = row.pocket?.source ?? '';
    return result; },
  'reason': (row: GapRowType): string => { const result = row.gap.reason;
    return result; },
  'signal': (row: GapRowType): string => { const result = row.gap.signal;
    return result; },
  'source': (row: GapRowType): string => { const result = row.pocket?.source ?? '';
    return result; },
  'tier': (row: GapRowType): string => { const result = row.pocket?.tier ?? '';
    return result; }
} as const;

const PROJECTION_ACCESSORS: Record<string, (row: GapRowType) => string | null> = Object.fromEntries(
  Object.entries(GROUP_KEY_FN).map(([key, accessor]) => {
    return [key, (row: GapRowType) => {
      const value = accessor(row);
      return value === '' ? null : value;
    }];
  })
);

function isGroupKey(key: string): key is keyof typeof GROUP_KEY_FN {
  return key in GROUP_KEY_FN;
}

const FIELD_MAP: SharedDataFilterFieldMapType<GapRowType> = {
  'country': (row) => { const result = row.pocket?.country ?? null;
    return result; },
  'device': (row) => { const result = row.pocket?.device ?? null;
    return result; },
  'geo': (row) => { const result = row.pocket === undefined ? null : GeoFilter.resolutionOf(row.pocket);
    return result; },
  'source': (row) => { const result = row.pocket?.source ?? null;
    return result; },
  'tier': (row) => { const result = row.pocket?.tier ?? null;
    return result; }
};

const POCKET_FIELD_MAP: SharedDataFilterFieldMapType<Protocol.GeoSegmentMetricsType> = {
  'country': (pocket) => { const result = pocket.country;
    return result; },
  'device': (pocket) => { const result = pocket.device;
    return result; },
  'geo': (pocket) => { const result = GeoFilter.resolutionOf(pocket);
    return result; },
  'source': (pocket) => { const result = pocket.source;
    return result; },
  'tier': (pocket) => { const result = pocket.tier;
    return result; }
};

function LowSampleBadge({ lowSamplePocketIds, pocketId }: {
  readonly 'lowSamplePocketIds': Set<string>;
  readonly 'pocketId': string;
}): React.JSX.Element | null {
  if (!lowSamplePocketIds.has(pocketId)) { return null; }
  return (
    <span className='text-[10px] px-1.5 py-0.5 rounded bg-[var(--severity-medium)]/20 text-[var(--severity-medium)]'>
      low-sample
    </span>
  );
}

function PocketGroupedGaps({ drilldownConfig, groupBy, lowSamplePocketIds, rows }: {
  readonly 'drilldownConfig': DrillDownConfig.Type;
  readonly 'groupBy': readonly string[];
  readonly 'lowSamplePocketIds': Set<string>;
  readonly 'rows': readonly GapRowType[];
}): React.JSX.Element {
  const dispatch = useDispatch();
  const sections = DataGroup.flatten(DataGroup.by(rows, (row) => { const result = row.gap.pocketId;
    return result; }));
  return (
    <ul className='divide-y divide-[var(--border-subtle)]'>
      {sections.map((section) => {
        const pocket = section.rows[0]?.pocket;
        return (
          <li key={section.key} className='py-1.5 text-[12px]'>
            <div className='flex items-center gap-2 mb-1'>
              <Button
                type='button'
                variant='link'
                className='h-auto p-0 type-value font-semibold hover:text-[var(--primary)]!'
                title={`${section.key} — run drilldown for this pocket`}
                onClick={() => {
                  ProjectionDrilldown.runPocket({
                    'config': drilldownConfig,
                    'dispatch': dispatch,
                    'groupBy': groupBy,
                    'pocketId': section.key,
                    'projection': { 'field': 'pocketId', 'panel': 'data-gaps', 'values': [section.key] },
                    'queryIdPrefix': 'gap-pocket'
                  });
                }}
              >
                {pocket !== undefined ? PocketLabel.format(pocket) : section.key}
              </Button>
              <LowSampleBadge lowSamplePocketIds={lowSamplePocketIds} pocketId={section.key} />
            </div>
            <ul className='pl-3 divide-y divide-[var(--border-subtle)]'>
              {section.rows.map((row, i) => {return (
                <li key={i} className='py-1 text-[var(--foreground-muted)]'>
                  <span className='font-medium'><TermHint term={row.gap.signal}>{Humanize.label(row.gap.signal)}</TermHint></span>
                  {': '}
                  {row.gap.reason}
                </li>
              );})}
            </ul>
          </li>
        );
      })}
    </ul>
  );
}

function projectionForGroup(group: keyof typeof GROUP_KEY_FN, value: string): Protocol.DrilldownProjectionScopeType {
  return { 'field': group, 'panel': 'data-gaps', 'values': [value] };
}

function GenericGroupedGaps({ drilldownConfig, group, lowSamplePocketIds, rows, sourceScope }: {
  readonly 'drilldownConfig': DrillDownConfig.Type;
  readonly 'group': keyof typeof GROUP_KEY_FN;
  readonly 'lowSamplePocketIds': Set<string>;
  readonly 'rows': readonly GapRowType[];
  readonly 'sourceScope': Protocol.DrilldownScopeType | null;
}): React.JSX.Element {
  const dispatch = useDispatch();
  const sections = DataGroup.flatten(DataGroup.by(rows, (row) => { const result = GROUP_KEY_FN[group](row);
    return result; }));
  return (
    <ul className='divide-y divide-[var(--border-subtle)]'>
      {sections.map((section) => {return (
        <li key={section.key} className='py-1.5 text-[12px]'>
          <Button
            type='button'
            variant='link'
            className='h-auto p-0 type-section mb-1 hover:text-[var(--primary)]!'
            onClick={() => {
              ProjectionDrilldown.runPocketSet({
                'config': drilldownConfig,
                'dispatch': dispatch,
                'groupBy': [group],
                'pocketIdOf': (row) => { const result = row.gap.pocketId;
                  return result; },
                'projection': projectionForGroup(group, section.key),
                'queryIdPrefix': `gap-${group}`,
                'rows': section.rows,
                'sourceScope': sourceScope
              });
            }}
          >
            <TermHint term={section.key}>{Humanize.label(section.key)}</TermHint>
          </Button>
          <ul className='pl-3 divide-y divide-[var(--border-subtle)]'>
            {section.rows.map((row, i) => {return (
              <li key={i} className='py-1'>
                <div className='flex items-center gap-2'>
                  <span className='type-value font-semibold' title={row.gap.pocketId}>
                    {row.pocket !== undefined ? PocketLabel.format(row.pocket) : row.gap.pocketId}
                  </span>
                  <LowSampleBadge lowSamplePocketIds={lowSamplePocketIds} pocketId={row.gap.pocketId} />
                </div>
                <div className='text-[var(--foreground-muted)]'>{row.gap.reason}</div>
              </li>
            );})}
          </ul>
        </li>
      );})}
    </ul>
  );
}

function exportRowOf(row: GapRowType): Record<string, unknown> {
  return {
    'country': row.pocket?.country ?? null,
    'device': row.pocket?.device ?? null,
    'pocketId': row.gap.pocketId,
    'reason': row.gap.reason,
    'signal': row.gap.signal,
    'source': row.pocket?.source ?? null,
    'tier': row.pocket?.tier ?? null
  };
}

const EXPORT_COLUMNS = ['pocketId', 'signal', 'reason', 'tier', 'source', 'country', 'device'];

function GapsTableBody({ drilldownConfig, group, groupBy, lowSamplePocketIds, rows, sourceScope }: {
  readonly 'drilldownConfig': DrillDownConfig.Type;
  readonly 'group': string | null;
  readonly 'groupBy': readonly string[];
  readonly 'lowSamplePocketIds': Set<string>;
  readonly 'rows': readonly GapRowType[];
  readonly 'sourceScope': Protocol.DrilldownScopeType | null;
}): React.JSX.Element {
  if (rows.length === 0) {
    return (
      <p className='flex items-center justify-center h-full text-[var(--foreground-muted)] text-[12px]'>
        No <TermHint term="pocket">pocket</TermHint> gaps match the current filter.
      </p>
    );
  }
  return (
    <div>
      <h3 className='type-section mb-1'>{group === null ? 'Per-' : 'Grouped '}<TermHint term="pocket">Pocket</TermHint> Gaps</h3>
      {group !== null
        ? <GenericGroupedGaps drilldownConfig={drilldownConfig} group={group as keyof typeof GROUP_KEY_FN} rows={rows} lowSamplePocketIds={lowSamplePocketIds} sourceScope={sourceScope} />
        : <PocketGroupedGaps drilldownConfig={drilldownConfig} groupBy={groupBy} rows={rows} lowSamplePocketIds={lowSamplePocketIds} />}
    </div>
  );
}

function globalWarningProjection(warning: string): Protocol.DrilldownProjectionScopeType {
  return { 'field': GLOBAL_WARNING_FIELD, 'panel': 'data-gaps', 'values': [warning] };
}

export function DataGapPanel(): React.JSX.Element {
  const { dataGaps, dataGlobalWarnings, drilldownConfig, drilldownScope, groupBy, lowSamplePocketIds, phase, pockets } = useAppSelector(
    (s) => {return {
      'dataGaps': s.dataGaps,
      'dataGlobalWarnings': s.dataGlobalWarnings,
      'drilldownConfig': s.drilldownConfig,
      'drilldownScope': s.drilldownScope,
      'groupBy': s.groupBy,
      'lowSamplePocketIds': s.lowSamplePocketIds,
      'phase': s.stage.phase,
      'pockets': s.pockets
    };},
    shallowEqual
  );
  const dispatch = useDispatch();
  const group = groupBy.find(isGroupKey) ?? null;

  const globalWarningRows = useMemo(() => {
    const rows = dataGlobalWarnings.map((warning, index): GlobalWarningRowType => { return { 'index': index, 'warning': warning }; });
    return rows;
  }, [dataGlobalWarnings]);

  const visibleGlobalWarningRows = ProjectionDrilldown.applyProjection(
    globalWarningRows,
    drilldownScope,
    'data-gaps',
    GLOBAL_WARNING_ACCESSORS
  );

  const gapRows = useMemo(() => {
    const rows: GapRowType[] = [];
    for (const gaps of dataGaps.values()) {
      for (const gap of gaps) {
        rows.push({ 'gap': gap, 'pocket': pockets.get(gap.pocketId) });
      }
    }
    return rows;
  }, [dataGaps, pockets]);

  const scopeFilteredRows = DrilldownScope.apply(gapRows, drilldownScope, FIELD_MAP, (row) => { const result = row.gap.pocketId;
    return result; });
  const filteredRows = ProjectionDrilldown.applyProjection(scopeFilteredRows, drilldownScope, 'data-gaps', PROJECTION_ACCESSORS);
  const sortedRows = filteredRows;
  const chartGaps = sortedRows.map((row) => { const result = row.gap;
    return result; });
  const scopeFilteredPockets = DrilldownScope.apply(
    [...pockets.values()],
    drilldownScope,
    POCKET_FIELD_MAP,
    (pocket) => { const result = pocket.pocketId;
      return result; }
  );

  function handleSignalSelect(signal: DataGap.SignalType): void {
    const rows = scopeFilteredRows.filter((row) => { return row.gap.signal === signal; });
    ProjectionDrilldown.runPocketSet({
      'config': drilldownConfig,
      'dispatch': dispatch,
      'groupBy': groupBy,
      'pocketIdOf': (row) => { const result = row.gap.pocketId;
        return result; },
      'projection': { 'field': 'signal', 'panel': 'data-gaps', 'values': [signal] },
      'queryIdPrefix': `gap-${signal}`,
      'rows': rows,
      'sourceScope': drilldownScope
    });
  }

  function handleGlobalWarningSelect(warning: string): void {
    ProjectionDrilldown.runPocketSet({
      'config': drilldownConfig,
      'dispatch': dispatch,
      'groupBy': groupBy,
      'pocketIdOf': (pocket) => { const result = pocket.pocketId;
        return result; },
      'projection': globalWarningProjection(warning),
      'queryIdPrefix': 'gap-global',
      'rows': scopeFilteredPockets,
      'sourceScope': drilldownScope
    });
  }

  const hasWarnings = dataGlobalWarnings.length > 0;
  const hasRawGaps = dataGaps.size > 0;

  const header = (
    <PanelHeader
      title="Data Gaps"
      count={gapRows.length}
      description={<>Per-<TermHint term="pocket">pocket</TermHint> completeness gaps and dataset-wide surface warnings.</>}
    />
  );

  if (!hasWarnings && !hasRawGaps) {
    const isLoading = IngestLoadState.isLoading(phase);
    return (
      <BottomPanelLayout
        header={header}
        utility={<span className='type-label'>No surface warnings.</span>}
        table={
          <div className='flex items-center justify-center h-full text-[var(--foreground-muted)] text-[12px]'>
            {isLoading ? <Spinner /> : <p>No data gaps detected.</p>}
          </div>
        }
      />
    );
  }

  return (
    <BottomPanelLayout
      header={header}
      filterBar={hasRawGaps ? <DataExportButton rows={sortedRows.map(exportRowOf)} columns={EXPORT_COLUMNS} filenameBase='data-gaps' /> : undefined}
      utility={
        <PanelUtilityBox title="Surface Warnings">
          {visibleGlobalWarningRows.length > 0 ? (
            <ul className='divide-y divide-[var(--border-subtle)]'>
              {visibleGlobalWarningRows.map((row) => {return (
                <li key={row.index} className='py-1.5 text-[12px] text-[var(--foreground-muted)] flex items-start gap-2'>
                  <span className='text-[var(--severity-medium)] shrink-0'>⚠</span>
                  <Button
                    type='button'
                    variant='link'
                    className='h-auto p-0 text-left whitespace-normal justify-start text-[12px] text-[var(--foreground-muted)] hover:text-[var(--primary)]!'
                    onClick={() => { handleGlobalWarningSelect(row.warning); }}
                  >
                    {row.warning}
                  </Button>
                </li>
              );})}
            </ul>
          ) : (
            <span className='type-label'>None.</span>
          )}
        </PanelUtilityBox>
      }
      table={
        hasRawGaps ? (
          <GapsTableBody drilldownConfig={drilldownConfig} group={group} groupBy={groupBy} lowSamplePocketIds={lowSamplePocketIds} rows={sortedRows} sourceScope={drilldownScope} />
        ) : (
          <p className='flex items-center justify-center h-full text-[var(--foreground-muted)] text-[12px]'>
            No per-<TermHint term="pocket">pocket</TermHint> data gaps.
          </p>
        )
      }
      chart={chartGaps.length > 0 ? <DataGapChart gaps={chartGaps} onSignalSelect={handleSignalSelect} /> : undefined}
    />
  );
}
