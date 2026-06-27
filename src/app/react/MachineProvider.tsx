/**
 * MachineProvider — creates a single AppRuntime and exposes it via context.
 *
 * The runtime is created once per mount (useMemo), started inside useEffect to
 * avoid double-invocation under React StrictMode, and torn down on unmount.
 *
 * @module
 */

import type { JSX, ReactNode } from 'react';

import { useEffect, useMemo } from 'react';

import { AppRuntime } from '../runtime/AppRuntime.js';
import { AppRuntimeContext } from './AppRuntimeContext.js';

type MachineProviderPropsType = {
  'children': ReactNode;
};

export function MachineProvider({ children }: MachineProviderPropsType): JSX.Element {
  const runtime = useMemo(() => {return new AppRuntime();}, []);

  useEffect(() => {
    runtime.start();
    return () => {
      runtime.stop();
    };
  }, [runtime]);

  return (
    <AppRuntimeContext.Provider value={runtime}>
      {children}
    </AppRuntimeContext.Provider>
  );
}
