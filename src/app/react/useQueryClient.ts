/**
 * useQueryClient — returns the WorkerQueryClient from the runtime.
 *
 * @module
 */

import type { WorkerQueryClient } from '../runtime/WorkerQueryClient.js';

import { useRuntime } from './useRuntime.js';

export function useQueryClient(): WorkerQueryClient {
  const runtime = useRuntime('useQueryClient');
  return runtime.queryClient;
}
