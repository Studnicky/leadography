/**
 * ToastHost — renders transient toast popups from FSM state.
 *
 * Anomaly detection (ANOMALIES_DETECTED) pushes a toast into `state.toasts`;
 * this host renders each as a popup and auto-dismisses it after a TTL by
 * dispatching DISMISS_TOAST (RT-3: the timer is local presentation, the dismiss
 * is an FSM event). No external delivery — replaces the former Slack/Discord sink.
 *
 * Plain/unstyled.
 *
 * @module
 */

import { useEffect } from 'react';

import { useAppState } from '../react/useAppState.js';
import { useDispatch } from '../react/useDispatch.js';

const TOAST_TTL_MS = 6000;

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

  if (toasts.length === 0) {
    return <></>;
  }

  return (
    <div aria-label='Notifications' aria-live='polite' role='status'>
      {toasts.map((toast) => {
        return (
          <div key={toast.id} data-severity={toast.severity} role='alert'>
            <span>{toast.message}</span>
            <button onClick={() => { dispatch({ 'id': toast.id, 'type': 'DISMISS_TOAST' }); }} type='button'>×</button>
          </div>
        );
      })}
    </div>
  );
}
