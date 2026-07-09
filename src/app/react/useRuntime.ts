/**
 * useRuntime — internal helper resolving AppRuntime from context, throwing a
 * hook-specific error when used outside a MachineProvider.
 *
 * @module
 */

import { useContext } from 'react';

import type { AppRuntime } from '../runtime/AppRuntime.js';

import { AppRuntimeContext } from './AppRuntimeContext.js';

export function useRuntime(hookName: string): AppRuntime {
  const runtime = useContext(AppRuntimeContext);
  if (runtime === null) {
    throw new Error(`${hookName} must be used inside MachineProvider`);
  }
  return runtime;
}
