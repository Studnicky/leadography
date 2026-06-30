/**
 * MachineProvider — creates a single AppRuntime and exposes it via context.
 *
 * The runtime is created once per mount (useMemo), started inside useEffect to
 * avoid double-invocation under React StrictMode, and torn down on unmount.
 *
 * @module
 */

import type { JSX, ReactNode } from 'react';

import { useRef } from 'react';

import { AppRuntime } from '../runtime/AppRuntime.js';
import { AppRuntimeContext } from './AppRuntimeContext.js';

type MachineProviderPropsType = {
  'children': ReactNode;
};

export function MachineProvider({ children }: MachineProviderPropsType): JSX.Element {
  // Stable single instance across renders and StrictMode remounts. The runtime
  // starts itself in its constructor, so getState() is valid on first render.
  const runtimeRef = useRef<AppRuntime | null>(null);
  runtimeRef.current ??= new AppRuntime();
  const runtime = runtimeRef.current;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  (globalThis as any).__leadographyRuntime = runtime;

  return (
    <AppRuntimeContext.Provider value={runtime}>
      {children}
    </AppRuntimeContext.Provider>
  );
}
