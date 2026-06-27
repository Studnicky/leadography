/**
 * useDispatch — returns a stable fire-and-forget dispatch function.
 *
 * Components call dispatch(event) synchronously; the Promise<void> returned
 * by the runtime is intentionally discarded so callers receive a plain void.
 *
 * @module
 */

import { useCallback, useContext } from 'react';

import type { AppEventType } from '../machine/AppEvent.js';

import { AppRuntimeContext } from './AppRuntimeContext.js';

export function useDispatch(): (event: AppEventType) => void {
  const runtime = useContext(AppRuntimeContext);
  if (runtime === null) {
    throw new Error('useDispatch must be used inside MachineProvider');
  }
  return useCallback(
    (event: AppEventType) => {
      void runtime.dispatch(event);
    },
    [runtime]
  );
}
