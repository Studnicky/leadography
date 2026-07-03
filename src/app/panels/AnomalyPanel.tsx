/**
 * AnomalyPanel — lists statistical z-score anomalies grouped by severity.
 *
 * Surfaces the z-score detection method via TermHint, makes each pocketId a
 * navigation target (SELECT_POCKET + FLY_TO), and exposes per-anomaly Myrm
 * explanation via MYRM_EXPLAIN.
 *
 * @module
 */

import { useMemo, useState } from 'react';

import type { Anomaly } from '../../alerts/Anomaly.js';
import type { AppEventType } from '../machine/AppEvent.js';
import type { Protocol } from '../worker/protocol.js';

import { shallowEqual } from '../react/shallowEqual.js';
import { useAppSelector } from '../react/useAppSelector.js';
import { useDispatch } from '../react/useDispatch.js';
import { Badge } from '../ui/badge.js';
import { Button } from '../ui/button.js';
import { Spinner } from '../ui/Spinner.js';
import { Humanize } from '../vocab/Humanize.js';
import { TermHint } from '../vocab/TermHint.js';
import { BottomPanelLayout } from './BottomPanelLayout.js';
import { IngestLoadState } from './IngestLoadState.js';

const SEVERITY_ORDER: readonly Anomaly.Type['severity'][] = ['critical', 'high', 'medium'];

const SEVERITY_TEXT_CLASS: Record<Anomaly.Type['severity'], string> = {
  'critical': 'text-[var(--severity-critical)]!',
  'high': 'text-[var(--severity-high)]!',
  'medium': 'text-[var(--severity-medium)]!'
};

const SEVERITY_BADGE_CLASS: Record<Anomaly.Type['severity'], string> = {
  'critical': 'type-value text-[var(--severity-critical)]! border-[var(--severity-critical)]/30',
  'high': 'type-value text-[var(--severity-high)]! border-[var(--severity-high)]/30',
  'medium': 'type-value text-[var(--severity-medium)]! border-[var(--severity-medium)]/30'
};

// ── SeveritySummary — the left utility bar (mirrors RejectPanel's ── ────────
// ReasonSummary click-to-filter pattern, applied to the one other bottom
// panel with a natural category breakdown to filter by).

type SeveritySummaryPropsType = {
  'activeFilter': Anomaly.Type['severity'] | null;
  'counts': Record<Anomaly.Type['severity'], number>;
  'onSelect': (severity: Anomaly.Type['severity']) => void;
};

function SeveritySummary({ activeFilter, counts, onSelect }: SeveritySummaryPropsType): React.JSX.Element {
  return (
    <div className='rounded border border-[var(--border-subtle)] bg-[var(--surface-raised)] p-2'>
      <div className='flex items-center justify-between mb-1.5'>
        <h3 className='type-section'>By severity</h3>
        {activeFilter !== null && (
          <Button type='button' variant='link' onClick={() => { onSelect(activeFilter); }} className='h-auto p-0 text-[10px]'>
            Clear filter
          </Button>
        )}
      </div>
      <ul className='space-y-0.5'>
        {SEVERITY_ORDER.filter(s => { return counts[s] > 0; }).map(severity => {
          const isActive = activeFilter === severity;
          return (
            <li key={severity}>
              <Button
                type='button'
                variant='ghost'
                onClick={() => { onSelect(severity); }}
                aria-pressed={isActive}
                className={[
                  'w-full h-auto justify-between gap-2 rounded px-1 py-0.5 text-left font-normal',
                  isActive ? 'bg-[var(--primary)]/15 hover:bg-[var(--primary)]/15' : 'hover:bg-[var(--border-subtle)]'
                ].join(' ')}
              >
                <span className={`type-label capitalize ${SEVERITY_TEXT_CLASS[severity]}`}>{severity}</span>
                <Badge variant='outline' className={SEVERITY_BADGE_CLASS[severity]}>{counts[severity]}</Badge>
              </Button>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

type AnomalyRowProps = {
  readonly 'anomaly': Anomaly.Type;
  readonly 'dispatch': (event: AppEventType) => void;
  readonly 'pocket': Protocol.GeoSegmentMetricsType | undefined;
};

function AnomalyRow({ anomaly, dispatch, pocket }: AnomalyRowProps): React.JSX.Element {
  const handleSelectPocket = (): void => {
    dispatch({ 'pocketId': anomaly.pocketId, 'queryId': `an-${Date.now()}`, 'type': 'SELECT_POCKET' });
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
          <Badge variant='outline' className={SEVERITY_BADGE_CLASS[anomaly.severity]}>{anomaly.severity}</Badge>
          <Button
            type='button'
            variant='link'
            onClick={handleSelectPocket}
            className='h-auto p-0 type-value font-semibold hover:text-[var(--primary)]!'
            title='Select pocket and fly to on map'
          >
            {anomaly.pocketId}
          </Button>
        </div>
        <Button
          type='button'
          variant='link'
          onClick={handleExplain}
          className='h-auto p-0 type-label hover:text-[var(--primary)]! hover:no-underline shrink-0'
          title='Ask Myrm to explain this anomaly'
        >
          Explain
        </Button>
      </div>
      <span className='type-label'>{Humanize.label(anomaly.metric)} ({anomaly.category})</span>
      <div className='type-label mt-0.5'>{anomaly.reason}</div>
    </li>
  );
}

export function AnomalyPanel(): React.JSX.Element {
  const { anomalies, phase, pockets } = useAppSelector(
    (s) => {return { 'anomalies': s.anomalies, 'phase': s.stage.phase, 'pockets': s.pockets };},
    shallowEqual
  );
  const dispatch = useDispatch();
  const [severityFilter, setSeverityFilter] = useState<Anomaly.Type['severity'] | null>(null);

  // Memoized on `anomalies` (only a new reference on genuine ANOMALIES_DETECTED
  // updates) so this doesn't re-run every render (F-PERF-3). Called
  // unconditionally, before the empty-state early return, per the Rules of Hooks.
  const counts = useMemo(() => {
    const result: Record<Anomaly.Type['severity'], number> = { 'critical': 0, 'high': 0, 'medium': 0 };
    for (const a of anomalies) { result[a.severity] += 1; }
    return result;
  }, [anomalies]);

  const visible = useMemo(() => {
    const bySeverity = severityFilter === null ? anomalies : anomalies.filter(a => { return a.severity === severityFilter; });
    const rank: Record<Anomaly.Type['severity'], number> = { 'critical': 0, 'high': 1, 'medium': 2 };
    return [...bySeverity].sort((a, b) => { return rank[a.severity] - rank[b.severity]; });
  }, [anomalies, severityFilter]);

  function handleSeveritySelect(severity: Anomaly.Type['severity']): void {
    setSeverityFilter(prev => { return prev === severity ? null : severity; });
  }

  const header = (
    <div className='flex flex-col gap-1'>
      <h2 className='type-section flex items-center gap-2'>
        Anomalies
        <Badge variant='outline' className='type-value'>{anomalies.length}</Badge>
      </h2>
      <p className='type-label'>
        Flagged by <TermHint term='z-score' /> analysis — <TermHint term='pocket'>pockets</TermHint> whose metric deviates from the session cohort.
      </p>
    </div>
  );

  if (anomalies.length === 0) {
    const isLoading = IngestLoadState.isLoading(phase);
    return (
      <BottomPanelLayout
        header={header}
        utility={<span className='type-label'>{isLoading ? 'Watching for anomalies…' : 'No anomalies to group by yet.'}</span>}
        table={
          <div className='flex items-center justify-center h-full text-[var(--foreground-muted)] text-[13px]'>
            {isLoading ? <Spinner label="Loading anomalies…" /> : <p>No anomalies detected.</p>}
          </div>
        }
      />
    );
  }

  return (
    <BottomPanelLayout
      header={header}
      utility={<SeveritySummary activeFilter={severityFilter} counts={counts} onSelect={handleSeveritySelect} />}
      table={
        <ul className='divide-y divide-[var(--border-subtle)]'>
          {visible.map((a, i) => { return (
            <AnomalyRow
              key={`${a.pocketId}-${a.metric}-${String(i)}`}
              anomaly={a}
              dispatch={dispatch}
              pocket={pockets.get(a.pocketId)}
            />
          ); })}
        </ul>
      }
    />
  );
}
