/**
 * useDispatch — returns a stable fire-and-forget dispatch function.
 *
 * Components call dispatch(event) synchronously; the Promise<void> returned
 * by the runtime is intentionally discarded so callers receive a plain void.
 *
 * @module
 */

import { useCallback } from 'react';

import type { AppEventType } from '../machine/AppEvent.js';

import { useRuntime } from './useRuntime.js';

export function useDispatch(): (event: AppEventType) => void {
  const runtime = useRuntime('useDispatch');
  return useCallback(
    (event: AppEventType) => {
      void runtime.dispatch(event);
    },
    [runtime]
  );
}
