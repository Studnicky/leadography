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

import type React from 'react';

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

function severitySurfaceStyle(severity: string | undefined): React.CSSProperties {
  if (severity === 'critical') {
    return {
      'background': 'color-mix(in srgb, var(--severity-critical) 16%, var(--surface-raised) 84%)',
      'boxShadow': '0 18px 48px rgb(0 0 0 / 0.26), inset 0 1px 0 rgb(255 255 255 / 0.08)'
    };
  }
  if (severity === 'high') {
    return {
      'background': 'color-mix(in srgb, var(--severity-high) 16%, var(--surface-raised) 84%)',
      'boxShadow': '0 18px 48px rgb(0 0 0 / 0.24), inset 0 1px 0 rgb(255 255 255 / 0.08)'
    };
  }
  return {
    'background': 'color-mix(in srgb, var(--foreground) 5%, var(--surface-raised) 95%)',
    'boxShadow': '0 18px 48px rgb(0 0 0 / 0.22), inset 0 1px 0 rgb(255 255 255 / 0.08)'
  };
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
      className='layout-toast-viewport pointer-events-none'
    >
      {toasts.map((toast) => {
        const isNavigable = toast.severity === 'critical' || toast.severity === 'high';
        return (
          <div
            key={toast.id}
            data-severity={toast.severity}
            role='alert'
            className={[
              'pointer-events-auto flex items-start justify-between gap-3 rounded-xl border border-l-4 px-4 py-3 text-[13px] backdrop-blur-md',
              'min-h-[4.5rem] w-full border-[color:var(--border)] text-[var(--foreground)]',
              severityAccentBorderClass(toast.severity)
            ].join(' ')}
            style={severitySurfaceStyle(toast.severity)}
          >
            <div className='min-w-0 flex-1'>
              <div className='mb-1 flex items-center gap-2'>
                <span className='inline-flex h-2.5 w-2.5 rounded-full' style={{ 'background': 'var(--foreground)', 'opacity': toast.severity === 'critical' ? 1 : toast.severity === 'high' ? 0.78 : 0.45 }} />
                <span className='text-[11px] uppercase tracking-[0.22em] text-[var(--foreground-muted)]'>
                  {toast.severity}
                </span>
              </div>
              <Button
                type='button'
                variant='ghost'
                className={['h-auto w-full justify-start p-0 min-w-0 whitespace-normal break-words text-left hover:bg-transparent hover:text-[var(--foreground)]', isNavigable ? 'cursor-pointer' : 'cursor-default'].join(' ')}
                onClick={() => { handleToastClick(toast); }}
              >
                {toast.message}
              </Button>
            </div>
            <Button
              type='button'
              variant='ghost'
              size='icon'
              className='h-7 w-7 shrink-0 rounded-full p-0 text-[var(--foreground-muted)] hover:bg-[rgb(255_255_255_/_0.08)] hover:text-[var(--foreground)]'
              onClick={() => { dispatch({ 'id': toast.id, 'type': 'DISMISS_TOAST' }); }}
            >×</Button>
          </div>
        );
      })}
    </div>
  );
}
