/**
 * useAppState — reactive hook returning the full AppState from the runtime.
 *
 * Prefer `useAppSelector` for any consumer that only reads a slice of state —
 * this hook re-renders its caller on every dispatch, since it always returns
 * the whole state object.
 *
 * @module
 */

import { useContext, useSyncExternalStore } from 'react';

import type { AppStateType } from '../machine/AppStateType.js';

import { AppRuntimeContext } from './AppRuntimeContext.js';

export function useAppState(): AppStateType {
  const runtime = useContext(AppRuntimeContext);
  if (runtime === null) {
    throw new Error('useAppState must be used inside MachineProvider');
  }
  return useSyncExternalStore(
    (onStoreChange) => { const result = runtime.subscribe(onStoreChange); return result; },
    () => { const result = runtime.getState(); return result; }
  );
}
