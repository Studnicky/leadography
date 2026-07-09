export function resolveWorkerCtor<TWorkerCtorType>(): TWorkerCtorType | null {
  const globalValue = globalThis as unknown as { 'Worker'?: unknown };
  if (typeof globalValue.Worker !== 'function') {
    return null;
  }
  return globalValue.Worker as TWorkerCtorType;
}
