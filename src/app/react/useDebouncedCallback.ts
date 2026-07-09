/**
 * useDebouncedCallback — returns a stable function that delays invoking
 * `callback` until `delayMs` has elapsed since the last call, discarding any
 * call superseded within that window. For actions triggered repeatedly in
 * quick succession (e.g. reordering a list one click at a time) where only
 * the settled end-state's side effect should fire.
 *
 * @module
 */

import { useCallback, useRef } from 'react';

import { useTimerCleanup } from './useTimerCleanup.js';

export function useDebouncedCallback<Args extends unknown[]>(
  callback: (...args: Args) => void,
  delayMs: number
): (...args: Args) => void {
  const callbackRef = useRef(callback);
  callbackRef.current = callback;
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useTimerCleanup(timerRef);

  return useCallback((...args: Args) => {
    if (timerRef.current !== null) { clearTimeout(timerRef.current); }
    timerRef.current = setTimeout(() => {
      timerRef.current = null;
      callbackRef.current(...args);
    }, delayMs);
  }, [delayMs]);
}
