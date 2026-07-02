/**
 * useAppSelector — reactive hook returning a narrowed slice of AppState.
 *
 * Backed by `useSyncExternalStoreWithSelector` so a component that selects a
 * narrow slice only re-renders when that slice actually changes (per
 * `isEqual`, defaulting to `Object.is`), instead of on every dispatch.
 *
 * @module
 */

import { useContext } from 'react';
import { useSyncExternalStoreWithSelector } from 'use-sync-external-store/with-selector.js';

import type { AppStateType } from '../machine/AppStateType.js';

import { AppRuntimeContext } from './AppRuntimeContext.js';

export function useAppSelector<T>(
  selector: (state: AppStateType) => T,
  isEqual?: (a: T, b: T) => boolean
): T {
  const runtime = useContext(AppRuntimeContext);
  if (runtime === null) {
    throw new Error('useAppSelector must be used inside MachineProvider');
  }
  return useSyncExternalStoreWithSelector(
    (onStoreChange) => { const result = runtime.subscribe(onStoreChange); return result; },
    () => { const result = runtime.getState(); return result; },
    undefined,
    selector,
    isEqual
  );
}
