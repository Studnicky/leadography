/**
 * AnomalyPanel — lists statistical z-score anomalies grouped by severity.
 *
 * Surfaces the z-score detection method via TermHint, makes each pocketId a
 * navigation target (SELECT_POCKET + FLY_TO), and exposes per-anomaly Myrm
 * explanation via MYRM_EXPLAIN.
 *
 * @module
 */

import type { Anomaly } from '../../alerts/Anomaly.js';
import type { AppEventType } from '../machine/AppEvent.js';
import type { Protocol } from '../worker/protocol.js';

import { useAppState } from '../react/useAppState.js';
import { useDispatch } from '../react/useDispatch.js';
import { Badge } from '../ui/badge.js';
import { Humanize } from '../vocab/Humanize.js';
import { TermHint } from '../vocab/TermHint.js';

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
        <button
          type='button'
          onClick={handleSelectPocket}
          className='font-mono font-semibold text-[var(--foreground)] hover:text-[var(--primary)] hover:underline text-left'
          title='Select pocket and fly to on map'
        >
          {anomaly.pocketId}
        </button>
        <button
          type='button'
          onClick={handleExplain}
          className='text-[11px] text-[var(--foreground-muted)] hover:text-[var(--primary)] shrink-0'
          title='Ask Myrm to explain this anomaly'
        >
          Explain
        </button>
      </div>
      <span className='text-[var(--foreground-muted)]'>{Humanize.label(anomaly.metric)} ({anomaly.category})</span>
      <div className='text-[var(--foreground-muted)] text-[11px] mt-0.5'>{anomaly.reason}</div>
    </li>
  );
}

export function AnomalyPanel(): React.JSX.Element {
  const state = useAppState();
  const dispatch = useDispatch();
  const { anomalies } = state;

  if (anomalies.length === 0) {
    return (
      <section aria-label='Anomalies' className='p-3 h-full flex flex-col'>
        <h3 className='text-[13px] font-semibold text-[var(--foreground)] mb-2'>Anomalies</h3>
        <p className='flex-1 flex items-center justify-center text-[var(--foreground-muted)] text-[13px]'>
          No anomalies detected.
        </p>
      </section>
    );
  }

  const critical = anomalies.filter(a => { return a.severity === 'critical'; });
  const high = anomalies.filter(a => { return a.severity === 'high'; });
  const medium = anomalies.filter(a => { return a.severity === 'medium'; });

  return (
    <section aria-label='Anomalies' className='p-3 h-full overflow-y-auto'>
      <h3 className='text-[13px] font-semibold text-[var(--foreground)] flex items-center gap-2 mb-1'>
        Anomalies
        <Badge variant='outline' className='font-mono text-[11px]'>{anomalies.length}</Badge>
      </h3>
      <p className='text-[var(--foreground-muted)] text-[11px] mb-3'>
        Flagged by <TermHint term='z-score' /> analysis — pockets whose metric deviates from the session cohort.
      </p>

      {critical.length > 0 && (
        <div className='mb-3'>
          <h4 className='text-[12px] font-semibold flex items-center gap-2 mb-1'>
            <span className='text-[var(--severity-critical)]'>Critical</span>
            <Badge variant='outline' className='font-mono text-[10px] text-[var(--severity-critical)] border-[var(--severity-critical)]/30'>
              {critical.length}
            </Badge>
          </h4>
          <ul className='divide-y divide-[var(--border-subtle)]'>
            {critical.map((a, i) => { return (
              <AnomalyRow
                key={`${a.pocketId}-${a.metric}-${String(i)}`}
                anomaly={a}
                dispatch={dispatch}
                pocket={state.pockets.get(a.pocketId)}
              />
            ); })}
          </ul>
        </div>
      )}

      {high.length > 0 && (
        <div className='mb-3'>
          <h4 className='text-[12px] font-semibold flex items-center gap-2 mb-1'>
            <span className='text-[var(--severity-high)]'>High</span>
            <Badge variant='outline' className='font-mono text-[10px] text-[var(--severity-high)] border-[var(--severity-high)]/30'>
              {high.length}
            </Badge>
          </h4>
          <ul className='divide-y divide-[var(--border-subtle)]'>
            {high.map((a, i) => { return (
              <AnomalyRow
                key={`${a.pocketId}-${a.metric}-${String(i)}`}
                anomaly={a}
                dispatch={dispatch}
                pocket={state.pockets.get(a.pocketId)}
              />
            ); })}
          </ul>
        </div>
      )}

      {medium.length > 0 && (
        <div className='mb-3'>
          <h4 className='text-[12px] font-semibold flex items-center gap-2 mb-1'>
            <span className='text-[var(--severity-medium)]'>Medium</span>
            <Badge variant='outline' className='font-mono text-[10px] text-[var(--severity-medium)] border-[var(--severity-medium)]/30'>
              {medium.length}
            </Badge>
          </h4>
          <ul className='divide-y divide-[var(--border-subtle)]'>
            {medium.map((a, i) => { return (
              <AnomalyRow
                key={`${a.pocketId}-${a.metric}-${String(i)}`}
                anomaly={a}
                dispatch={dispatch}
                pocket={state.pockets.get(a.pocketId)}
              />
            ); })}
          </ul>
        </div>
      )}
    </section>
  );
}
