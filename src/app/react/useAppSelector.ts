/**
 * useAppSelector — reactive hook returning a narrowed slice of AppState.
 *
 * Backed by `useSyncExternalStoreWithSelector` so a component that selects a
 * narrow slice only re-renders when that slice actually changes (per
 * `isEqual`, defaulting to `Object.is`), instead of on every dispatch.
 *
 * @module
 */

import { useSyncExternalStoreWithSelector } from 'use-sync-external-store/with-selector.js';

import type { AppStateType } from '../machine/AppStateType.js';

import { useRuntime } from './useRuntime.js';

export function useAppSelector<T>(
  selector: (state: AppStateType) => T,
  isEqual?: (a: T, b: T) => boolean
): T {
  const runtime = useRuntime('useAppSelector');
  return useSyncExternalStoreWithSelector(
    (onStoreChange) => { const result = runtime.subscribe(onStoreChange); return result; },
    () => { const result = runtime.getState(); return result; },
    undefined,
    selector,
    isEqual
  );
}
