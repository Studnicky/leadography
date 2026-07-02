/**
 * MachineProvider — exposes a single, page-lifetime AppRuntime via context.
 *
 * The runtime is a module-level singleton, not component (ref/state) hook
 * state. React 18 `<StrictMode>` deliberately mounts, unmounts, and remounts
 * components in dev to surface missing-cleanup bugs — that simulated
 * unmount/remount discards a component's hook state (`useRef`/`useState`
 * included), so any "construct once" guard living in hook state can still be
 * bypassed and construct a second instance. A module-level binding is not
 * part of any fiber's hook state, so it survives that simulation untouched:
 * `AppRuntime` is constructed exactly once per page load, in every
 * environment, dev and production alike — not "eventually torn down to one,"
 * never more than one to begin with.
 *
 * The runtime starts itself in its constructor, so `getState()` is valid
 * immediately — `_singleton()` only needs to guard against double
 * construction, not defer it.
 *
 * @module
 */

import type { JSX, ReactNode } from 'react';

import { AppRuntime } from '../runtime/AppRuntime.js';
import { AppRuntimeContext } from './AppRuntimeContext.js';

type MachineProviderPropsType = {
  'children': ReactNode;
};

let _runtime: AppRuntime | null = null;

function _singleton(): AppRuntime {
  _runtime ??= new AppRuntime();
  return _runtime;
}

export function MachineProvider({ children }: MachineProviderPropsType): JSX.Element {
  const runtime = _singleton();

  return (
    <AppRuntimeContext.Provider value={runtime}>
      {children}
    </AppRuntimeContext.Provider>
  );
}
