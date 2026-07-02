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

import { useAppState } from '../react/useAppState.js';
import { useDispatch } from '../react/useDispatch.js';

const TOAST_TTL_MS = 6000;

function severityClass(severity: string | undefined): string {
  if (severity === 'critical') {
    return 'bg-[var(--severity-critical)]/15 border-[var(--severity-critical)]/40 text-[var(--foreground)]';
  }
  if (severity === 'high') {
    return 'bg-[var(--severity-high)]/15 border-[var(--severity-high)]/40 text-[var(--foreground)]';
  }
  return 'bg-[var(--surface-raised)] border-[var(--border)] text-[var(--foreground)]';
}

export function ToastHost(): React.JSX.Element {
  const state = useAppState();
  const dispatch = useDispatch();
  const toasts = state.toasts;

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
    const sorted = [...state.anomalies].sort((a, b) => {
      const order = (s: string): number => { return s === 'critical' ? 0 : 1; };
      return order(a.severity) - order(b.severity);
    });
    const anomaly = sorted[0];
    if (anomaly !== undefined) {
      const pocket = state.pockets.get(anomaly.pocketId);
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
              'flex items-center justify-between gap-3 px-4 py-3 rounded-lg shadow-lg border text-[13px]',
              severityClass(toast.severity)
            ].join(' ')}
          >
            <button
              type='button'
              className={['flex-1 text-left', isNavigable ? 'cursor-pointer' : 'cursor-default'].join(' ')}
              onClick={() => { handleToastClick(toast); }}
            >
              {toast.message}
            </button>
            <button
              className='text-[var(--foreground-muted)] hover:text-[var(--foreground)] ml-2 shrink-0'
              onClick={() => { dispatch({ 'id': toast.id, 'type': 'DISMISS_TOAST' }); }}
              type='button'
            >×</button>
          </div>
        );
      })}
    </div>
  );
}
