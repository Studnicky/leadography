/**
 * useAppState — reactive hook returning the current AppState from the runtime.
 *
 * Uses useSyncExternalStore so React schedules re-renders on every state
 * transition without tearing.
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
    (notify) => { const result = runtime.subscribe(() => { const result = notify(); return result; }); return result; },
    () => { const result = runtime.getState(); return result; }
  );
}
