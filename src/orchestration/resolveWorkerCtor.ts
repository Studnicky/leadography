export function resolveWorkerCtor<T>(): T | null {
  const globalValue = globalThis as unknown as { 'Worker'?: unknown };
  if (typeof globalValue.Worker !== 'function') {
    return null;
  }
  return globalValue.Worker as T;
}
