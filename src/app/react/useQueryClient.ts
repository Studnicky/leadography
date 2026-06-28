/**
 * useQueryClient — returns the WorkerQueryClient from the runtime.
 *
 * @module
 */

import { useContext } from 'react';

import type { WorkerQueryClient } from '../runtime/WorkerQueryClient.js';

import { AppRuntimeContext } from './AppRuntimeContext.js';

export function useQueryClient(): WorkerQueryClient {
  const runtime = useContext(AppRuntimeContext);
  if (runtime === null) {
    throw new Error('useQueryClient must be used inside MachineProvider');
  }
  return runtime.queryClient;
}
