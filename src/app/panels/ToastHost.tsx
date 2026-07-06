/**
 * ToastHost — renders transient toast popups from FSM state.
 *
 * Anomaly detection (ANOMALIES_DETECTED) pushes a toast into `state.toasts`;
 * this host renders each as a popup and auto-dismisses it after a TTL by
 * dispatching DISMISS_TOAST (RT-3: the timer is local presentation, the dismiss
 * is an FSM event). No external delivery — replaces the former Slack/Discord sink.
 *
 * @module
 */

import { useEffect } from 'react';

import type { ToastType } from '../machine/ToastType.js';

import { DrilldownScope } from '../drilldown/DrilldownScope.js';
import { shallowEqual } from '../react/shallowEqual.js';
import { useAppSelector } from '../react/useAppSelector.js';
import { useDispatch } from '../react/useDispatch.js';
import { Button } from '../ui/button.js';

const TOAST_TTL_MS = 6000;

// Severity is expressed only as a left accent border stripe, never as
// background or text color — the toast surface/text always resolves to the
// declared `surface-raised`/`foreground` contrast pair (leadographyRoleSchema's
// contrastPairs), so severity coloring can never break AAA text contrast.
function severityAccentBorderClass(severity: string | undefined): string {
  if (severity === 'critical') {
    return 'border-l-[var(--severity-critical)]';
  }
  if (severity === 'high') {
    return 'border-l-[var(--severity-high)]';
  }
  return 'border-l-transparent';
}

export function ToastHost(): React.JSX.Element {
  const { anomalies, drilldownConfig, groupBy, pockets, toasts } = useAppSelector(
    (s) => {return { 'anomalies': s.anomalies, 'drilldownConfig': s.drilldownConfig, 'groupBy': s.groupBy, 'pockets': s.pockets, 'toasts': s.toasts };},
    shallowEqual
  );
  const dispatch = useDispatch();

  useEffect(() => {
    // Each toast auto-dismisses after the TTL (empty list → no-op cleanup).
    const timers = toasts.map((toast) => {
      const result = globalThis.setTimeout(() => {
        dispatch({ 'id': toast.id, 'type': 'DISMISS_TOAST' });
      }, TOAST_TTL_MS);
      return result;
    });
    return () => {
      for (const timer of timers) {
        globalThis.clearTimeout(timer);
      }
    };
  }, [toasts, dispatch]);

  function handleToastClick(toast: ToastType): void {
    if (toast.severity !== 'critical' && toast.severity !== 'high') { return; }
    if (toast.target !== undefined) {
      const queryId = `toast-pocket-${Date.now()}`;
      dispatch({ 'pocketId': toast.target.pocketId, 'queryId': queryId, 'type': 'SELECT_POCKET' });
      const pocket = pockets.get(toast.target.pocketId);
      if (pocket !== undefined) {
        dispatch({
          'drilldownConfig': DrilldownScope.configForGrouping(groupBy, drilldownConfig),
          'queryId': queryId,
          'scope': DrilldownScope.pocket(toast.target.pocketId, { 'projection': { 'field': 'pocketId', 'panel': toast.target.tab, 'values': [toast.target.pocketId] } }),
          'type': 'RUN_DRILLDOWN'
        });
        dispatch({ 'lat': pocket.lat, 'lng': pocket.lng, 'type': 'FLY_TO', 'zoom': 6 });
      }
      dispatch({ 'tab': toast.target.tab, 'type': 'SET_BOTTOM_TAB' });
      return;
    }
    const sorted = [...anomalies].sort((a, b) => {
      const order = (s: string): number => { return s === 'critical' ? 0 : 1; };
      return order(a.severity) - order(b.severity);
    });
    const anomaly = sorted[0];
    if (anomaly !== undefined) {
      const queryId = `toast-an-${Date.now()}`;
      dispatch({ 'pocketId': anomaly.pocketId, 'queryId': queryId, 'type': 'SELECT_POCKET' });
      dispatch({
        'drilldownConfig': DrilldownScope.configForGrouping(groupBy, drilldownConfig),
        'queryId': queryId,
        'scope': DrilldownScope.pocket(anomaly.pocketId, { 'projection': { 'field': 'pocketId', 'panel': 'anomalies', 'values': [anomaly.pocketId] } }),
        'type': 'RUN_DRILLDOWN'
      });
      const pocket = pockets.get(anomaly.pocketId);
      if (pocket !== undefined) {
        dispatch({ 'lat': pocket.lat, 'lng': pocket.lng, 'type': 'FLY_TO', 'zoom': 6 });
      }
    }
    dispatch({ 'tab': 'anomalies', 'type': 'SET_BOTTOM_TAB' });
  }

  if (toasts.length === 0) {
    return <></>;
  }

  return (
    <div
      aria-label='Notifications'
      aria-live='polite'
      role='status'
      className='fixed top-4 left-1/2 -translate-x-1/2 z-50 flex flex-col gap-2 min-w-[320px] max-w-sm'
    >
      {toasts.map((toast) => {
        const isNavigable = toast.severity === 'critical' || toast.severity === 'high';
        return (
          <div
            key={toast.id}
            data-severity={toast.severity}
            role='alert'
            className={[
              'flex items-center justify-between gap-3 px-4 py-3 rounded-lg shadow-lg border border-l-4 text-[13px]',
              'bg-[var(--surface-raised)] border-[var(--border)] text-[var(--foreground)]',
              severityAccentBorderClass(toast.severity)
            ].join(' ')}
          >
            <Button
              type='button'
              variant='ghost'
              className={['flex-1 justify-start h-auto p-0 min-w-0 whitespace-normal break-words text-left hover:bg-transparent hover:text-[var(--foreground)]', isNavigable ? 'cursor-pointer' : 'cursor-default'].join(' ')}
              onClick={() => { handleToastClick(toast); }}
            >
              {toast.message}
            </Button>
            <Button
              type='button'
              variant='ghost'
              size='icon'
              className='h-auto w-auto p-0 ml-2 shrink-0 text-[var(--foreground-muted)] hover:text-[var(--foreground)] hover:bg-transparent'
              onClick={() => { dispatch({ 'id': toast.id, 'type': 'DISMISS_TOAST' }); }}
            >×</Button>
          </div>
        );
      })}
    </div>
  );
}
