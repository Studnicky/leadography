/**
 * AnomalyPanel — lists statistical z-score anomalies grouped by severity.
 *
 * Surfaces the z-score detection method via TermHint, makes each pocketId a
 * navigation target (SELECT_POCKET + FLY_TO), and exposes per-anomaly Myrm
 * explanation via MYRM_EXPLAIN.
 *
 * @module
 */

import { useMemo } from 'react';

import type { Anomaly } from '../../alerts/Anomaly.js';
import type { DrillDownConfig } from '../../drilldown/schema/DrillDownConfig.js';
import type { SharedDataFilterFieldMapType } from '../lib/SharedDataFilterFieldMapType.js';
import type { AppEventType } from '../machine/AppEvent.js';
import type { SummaryBadgeItemType } from '../vocab/SummaryBadgeItemType.js';
import type { Protocol } from '../worker/protocol.js';

import { DrilldownScope } from '../drilldown/DrilldownScope.js';
import { ProjectionDrilldown } from '../drilldown/ProjectionDrilldown.js';
import { applyDrilldownWindowedCells, useDrilldownWindowedCells } from '../drilldown/useDrilldownWindowedCells.js';
import { DataGroup } from '../lib/DataGroup.js';
import { DataSort } from '../lib/DataSort.js';
import { PocketLabel } from '../lib/PocketLabel.js';
import { ProjectionSelect } from '../lib/ProjectionSelect.js';
import { GeoFilter } from '../map/GeoFilter.js';
import { shallowEqual } from '../react/shallowEqual.js';
import { useAppSelector } from '../react/useAppSelector.js';
import { useDispatch } from '../react/useDispatch.js';
import { TaxonomyBadge } from '../templates/vocab/TaxonomyBadge.js';
import { Button } from '../ui/button.js';
import { HelpTooltip } from '../ui/HelpTooltip.js';
import { Spinner } from '../ui/Spinner.js';
import { Humanize } from '../vocab/Humanize.js';
import { SummaryBadgeList } from '../vocab/SummaryBadgeList.js';
import { TermHint } from '../vocab/TermHint.js';
import { AnomalyChart } from './AnomalyChart.js';
import { BottomPanelLayout } from './BottomPanelLayout.js';
import { DataExportButton } from './DataExportButton.js';
import { IngestLoadState } from './IngestLoadState.js';
import { PanelHeader } from './PanelHeader.js';

const SEVERITY_ORDER: readonly Anomaly.Type['severity'][] = ['critical', 'high', 'medium'];

const SEVERITY_RANK: Record<Anomaly.Type['severity'], number> = { 'critical': 0, 'high': 1, 'medium': 2 };

const SORT_KEY_FN = {
  'category': (a: Anomaly.Type): string => { const result = a.category;
    return result; },
  'metric': (a: Anomaly.Type): string => { const result = a.metric;
    return result; },
  'severity': (a: Anomaly.Type): number => { const result = SEVERITY_RANK[a.severity];
    return result; },
  'zScore': (a: Anomaly.Type): number => { const result = a.zScore;
    return result; }
} as const;

const GROUP_KEY_FN = {
  'country': (a: Anomaly.Type, pockets: Map<string, Protocol.GeoSegmentMetricsType>): string => { const result = pockets.get(a.pocketId)?.country ?? '';
    return result; },
  'daypart': (a: Anomaly.Type, pockets: Map<string, Protocol.GeoSegmentMetricsType>): string => { const result = pockets.get(a.pocketId)?.daypart ?? '';
    return result; },
  'device': (a: Anomaly.Type, pockets: Map<string, Protocol.GeoSegmentMetricsType>): string => { const result = pockets.get(a.pocketId)?.device ?? '';
    return result; },
  'geo': (a: Anomaly.Type, pockets: Map<string, Protocol.GeoSegmentMetricsType>): string => {
    const pocket = pockets.get(a.pocketId);
    const result = pocket !== undefined ? GeoFilter.resolutionOf(pocket) : '';
    return result;
  },
  'metric': (a: Anomaly.Type, _pockets: Map<string, Protocol.GeoSegmentMetricsType>): string => { const result = a.metric;
    return result; },
  'offer': (a: Anomaly.Type, pockets: Map<string, Protocol.GeoSegmentMetricsType>): string => { const result = pockets.get(a.pocketId)?.offer ?? '';
    return result; },
  'offerId': (a: Anomaly.Type, pockets: Map<string, Protocol.GeoSegmentMetricsType>): string => { const result = pockets.get(a.pocketId)?.offer ?? '';
    return result; },
  'page': (a: Anomaly.Type, pockets: Map<string, Protocol.GeoSegmentMetricsType>): string => { const result = pockets.get(a.pocketId)?.page ?? '';
    return result; },
  'platform': (a: Anomaly.Type, pockets: Map<string, Protocol.GeoSegmentMetricsType>): string => { const result = pockets.get(a.pocketId)?.source ?? '';
    return result; },
  'severity': (a: Anomaly.Type, _pockets: Map<string, Protocol.GeoSegmentMetricsType>): string => { const result = a.severity;
    return result; },
  'source': (a: Anomaly.Type, pockets: Map<string, Protocol.GeoSegmentMetricsType>): string => { const result = pockets.get(a.pocketId)?.source ?? '';
    return result; }
} as const;

function isSortKey(key: string): key is keyof typeof SORT_KEY_FN {
  return key in SORT_KEY_FN;
}

function isGroupKey(key: string): key is keyof typeof GROUP_KEY_FN {
  return key in GROUP_KEY_FN;
}

function isSeverity(value: string): value is Anomaly.Type['severity'] {
  return value in SEVERITY_RANK;
}

const SEVERITY_TEXT_CLASS: Record<Anomaly.Type['severity'], string> = {
  'critical': '!text-[var(--severity-critical)]',
  'high': '!text-[var(--severity-high)]',
  'medium': '!text-[var(--severity-medium)]'
};

const SEVERITY_BADGE_CLASS: Record<Anomaly.Type['severity'], string> = {
  'critical': 'type-value !text-[var(--severity-critical)] border-[var(--severity-critical)]/30',
  'high': 'type-value !text-[var(--severity-high)] border-[var(--severity-high)]/30',
  'medium': 'type-value !text-[var(--severity-medium)] border-[var(--severity-medium)]/30'
};

type AnomalyRowProps = {
  readonly 'anomaly': Anomaly.Type;
  readonly 'dispatch': (event: AppEventType) => void;
  readonly 'drilldownConfig': DrillDownConfig.Type;
  readonly 'groupBy': readonly string[];
  readonly 'pocket': Protocol.GeoSegmentMetricsType | undefined;
};

function AnomalyRow({ anomaly, dispatch, drilldownConfig, groupBy, pocket }: AnomalyRowProps): React.JSX.Element {
  const handleSelectPocket = (): void => {
    dispatch({ 'pocketId': anomaly.pocketId, 'queryId': `an-${Date.now()}`, 'type': 'SELECT_POCKET' });
    ProjectionDrilldown.runPocket({
      'config': drilldownConfig,
      'dispatch': dispatch,
      'groupBy': groupBy,
      'pocketId': anomaly.pocketId,
      'projection': { 'field': 'pocketId', 'panel': 'anomalies', 'values': [anomaly.pocketId] },
      'queryIdPrefix': 'an-pocket'
    });
    if (pocket !== undefined) {
      dispatch({ 'lat': pocket.lat, 'lng': pocket.lng, 'type': 'FLY_TO', 'zoom': 6 });
    }
  };

  const handleExplain = (): void => {
    const context = `Pocket ${anomaly.pocketId} was flagged: ${Humanize.label(anomaly.metric)} (${anomaly.category}) has a z-score of ${anomaly.zScore.toFixed(2)}. ${anomaly.reason}`;
    dispatch({ 'context': context, 'type': 'MYRM_EXPLAIN' });
  };

  return (
    <li className='py-1.5 text-[12px]'>
      <div className='flex items-center justify-between gap-2'>
        <div className='flex items-center gap-2'>
          <TaxonomyBadge className={SEVERITY_BADGE_CLASS[anomaly.severity]} label={anomaly.severity} />
          <HelpTooltip content={`${anomaly.pocketId} — select pocket and fly to on map`}>
            <Button
              type='button'
              variant='link'
              onClick={handleSelectPocket}
              aria-label={`${anomaly.pocketId} — select pocket and fly to on map`}
              className='h-auto p-0 type-value font-semibold hover:!text-[var(--primary)]'
            >
              {pocket !== undefined ? PocketLabel.format(pocket) : anomaly.pocketId}
            </Button>
          </HelpTooltip>
        </div>
        <HelpTooltip content='Ask Myrm to explain this anomaly'>
          <Button
            type='button'
            variant='link'
            onClick={handleExplain}
            aria-label='Ask Myrm to explain this anomaly'
            className='h-auto p-0 type-label hover:!text-[var(--primary)] hover:no-underline shrink-0'
          >
            Explain
          </Button>
        </HelpTooltip>
      </div>
      <span className='type-label'>{Humanize.label(anomaly.metric)} ({anomaly.category})</span>
      <div className='type-label mt-0.5'>{anomaly.reason}</div>
    </li>
  );
}

export function AnomalyPanel(): React.JSX.Element {
  const { anomalies, drilldownConfig, drilldownScope, groupBy, phase, pockets } = useAppSelector(
    (s) => {return {
      'anomalies': s.anomalies,
      'drilldownConfig': s.drilldownConfig,
      'drilldownScope': s.drilldownScope,
      'groupBy': s.groupBy,
      'phase': s.stage.phase,
      'pockets': s.pockets
    };},
    shallowEqual
  );
  const dispatch = useDispatch();
  const currentSort = { 'direction': 'asc', 'key': 'severity' } as const;
  const currentGroup = groupBy.find(isGroupKey) ?? null;
  const windowedCells = useDrilldownWindowedCells(drilldownConfig, 400);

  const anomalyFieldMap: SharedDataFilterFieldMapType<Anomaly.Type> = useMemo(() => { return {
    'country': (a) => { return pockets.get(a.pocketId)?.country ?? null; },
    'device': (a) => { return pockets.get(a.pocketId)?.device ?? null; },
    'geo': (a) => { const pocket = pockets.get(a.pocketId);
      return pocket === undefined ? null : GeoFilter.resolutionOf(pocket); },
    'source': (a) => { return pockets.get(a.pocketId)?.source ?? null; },
    'tier': (a) => { return pockets.get(a.pocketId)?.tier ?? null; }
  }; }, [pockets]);

  // Filtered by the active drilldown projection, then narrowed by
  // `severityFilter` — the badge counts and the severity-narrowed rows both
  // derive from the same drilldown-driven base.
  const scopeFiltered = useMemo(() => {
    const scoped = DrilldownScope.apply(anomalies, drilldownScope, anomalyFieldMap, (a) => { const result = a.pocketId;
      return result; });
    const result = applyDrilldownWindowedCells(scoped, windowedCells.cellIds, (anomaly) => { const result = pockets.get(anomaly.pocketId);
      return result; });
    return result;
  }, [anomalies, drilldownScope, anomalyFieldMap, pockets, windowedCells.cellIds]);

  const baseFiltered = useMemo(() => {
    const result = ProjectionDrilldown.applyProjection(scopeFiltered, drilldownScope, 'anomalies', {
      'metric': (anomaly) => { const result = anomaly.metric;
        return result; },
      'severity': (anomaly) => { const result = anomaly.severity;
        return result; }
    });
    return result;
  }, [drilldownScope, scopeFiltered]);

  const counts = useMemo(() => {
    const result: Record<Anomaly.Type['severity'], number> = { 'critical': 0, 'high': 0, 'medium': 0 };
    for (const a of baseFiltered) { result[a.severity] += 1; }
    return result;
  }, [baseFiltered]);

  const visible = useMemo(() => {
    if (currentSort === null) { return baseFiltered; }
    const keyFn = isSortKey(currentSort.key) ? SORT_KEY_FN[currentSort.key] : SORT_KEY_FN.severity;
    const result = DataSort.by(baseFiltered, keyFn, currentSort.direction);
    return result;
  }, [baseFiltered, currentSort]);

  const groupedSections = useMemo(() => {
    if (currentGroup === null) { return null; }
    const keyFn = isGroupKey(currentGroup) ? GROUP_KEY_FN[currentGroup] : GROUP_KEY_FN.severity;
    const groups = DataGroup.by(visible, (a) => { const result = keyFn(a, pockets);
      return result; });
    return DataGroup.flatten(groups);
  }, [pockets, visible, currentGroup]);

  function handleSeveritySelect(severity: string): void {
    if (!isSeverity(severity)) { return; }
    const rows = scopeFiltered.filter((anomaly) => { return anomaly.severity === severity; });
    ProjectionDrilldown.runPocketSet({
      'config': drilldownConfig,
      'dispatch': dispatch,
      'groupBy': groupBy,
      'pocketIdOf': (anomaly) => { const result = anomaly.pocketId;
        return result; },
      'projection': { 'field': 'severity', 'panel': 'anomalies', 'values': [severity] },
      'queryIdPrefix': `an-${severity}`,
      'rows': rows,
      'sourceScope': drilldownScope
    });
  }

  function handleMetricSelect(metric: Anomaly.Type['metric']): void {
    ProjectionSelect.runFiltered({
      'allRows': scopeFiltered,
      'config': drilldownConfig,
      'dispatch': dispatch,
      'field': 'metric',
      'groupBy': groupBy,
      'matches': (anomaly) => { return anomaly.metric === metric; },
      'panel': 'anomalies',
      'pocketIdOf': (anomaly) => { const result = anomaly.pocketId;
        return result; },
      'queryIdPrefix': `an-${metric}`,
      'sourceScope': drilldownScope,
      'value': metric
    });
  }

  const header = (
    <PanelHeader
      title="Anomalies"
      count={anomalies.length}
      description={<>Flagged by <TermHint term='z-score' /> analysis — <TermHint term='pocket'>pockets</TermHint> whose metric deviates from the session cohort.</>}
    />
  );

  if (anomalies.length === 0) {
    const isLoading = IngestLoadState.isLoading(phase);
    return (
      <BottomPanelLayout
        header={header}
        utility={<span className='type-label'>No anomalies to group by yet.</span>}
        table={
          <div className='flex items-center justify-center h-full text-[var(--foreground-muted)] text-[13px]'>
            {isLoading ? <Spinner /> : <p>No anomalies detected.</p>}
          </div>
        }
      />
    );
  }

  return (
    <BottomPanelLayout
      header={header}
      filterBar={<DataExportButton rows={visible} filenameBase='anomalies' />}
      utility={
        <SummaryBadgeList
          title='By severity'
          items={SEVERITY_ORDER.map((severity): SummaryBadgeItemType => {return {
            'badgeClassName': SEVERITY_BADGE_CLASS[severity],
            'count': counts[severity],
            'key': severity,
            'label': <span className={`capitalize ${SEVERITY_TEXT_CLASS[severity]}`}>{severity}</span>
          };})}
          onSelect={handleSeveritySelect}
        />
      }
      table={
        groupedSections === null ? (
          <ul className='divide-y divide-[var(--border-subtle)]'>
            {visible.map((a, i) => { return (
              <AnomalyRow
                key={`${a.pocketId}-${a.metric}-${String(i)}`}
                anomaly={a}
                dispatch={dispatch}
                drilldownConfig={drilldownConfig}
                groupBy={groupBy}
                pocket={pockets.get(a.pocketId)}
              />
            ); })}
          </ul>
        ) : (
          <div className='flex flex-col gap-3'>
            {groupedSections.map((section) => { return (
              <div key={section.key} className='flex flex-col gap-1'>
                <h4 className='type-label text-[var(--foreground-muted)] capitalize'>{section.key} · {section.rows.length}</h4>
                <ul className='divide-y divide-[var(--border-subtle)]'>
                  {section.rows.map((a, i) => { return (
                    <AnomalyRow
                      key={`${a.pocketId}-${a.metric}-${String(i)}`}
                      anomaly={a}
                      dispatch={dispatch}
                      drilldownConfig={drilldownConfig}
                      groupBy={groupBy}
                      pocket={pockets.get(a.pocketId)}
                    />
                  ); })}
                </ul>
              </div>
            ); })}
          </div>
        )
      }
      chart={visible.length > 0 ? <AnomalyChart anomalies={visible} onMetricSelect={handleMetricSelect} /> : undefined}
    />
  );
}
