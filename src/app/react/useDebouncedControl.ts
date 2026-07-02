/**
 * useDebouncedControl — local, instantly-updating display value for a
 * high-frequency control (a drag slider) paired with a debounced commit.
 *
 * The returned value updates on every call to the returned setter — so a
 * slider stays visually responsive during a drag — while `onCommit` only
 * fires `delayMs` after the last call settles, so a control that would
 * otherwise dispatch on every drag tick (flooding the FSM/worker with a full
 * recompute) instead commits once per pause. The display value re-syncs to
 * `externalValue` whenever it changes with no edit in flight (e.g. a Reset
 * elsewhere in the app).
 *
 * @module
 */

import { useCallback, useEffect, useRef, useState } from 'react';

export function useDebouncedControl<T>(
  externalValue: T,
  onCommit: (value: T) => void,
  delayMs: number
): [T, (next: T) => void] {
  const [local, setLocal] = useState(externalValue);
  const pendingRef = useRef(false);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastExternalRef = useRef(externalValue);

  useEffect(() => {
    if (!pendingRef.current && externalValue !== lastExternalRef.current) {
      setLocal(externalValue);
    }
    lastExternalRef.current = externalValue;
  }, [externalValue]);

  useEffect(() => {
    return () => {
      if (timerRef.current !== null) { clearTimeout(timerRef.current); }
    };
  }, []);

  const setValue = useCallback((next: T) => {
    setLocal(next);
    pendingRef.current = true;
    if (timerRef.current !== null) { clearTimeout(timerRef.current); }
    timerRef.current = setTimeout(() => {
      pendingRef.current = false;
      timerRef.current = null;
      onCommit(next);
    }, delayMs);
  }, [onCommit, delayMs]);

  return [local, setValue];
}
