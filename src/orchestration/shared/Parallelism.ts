export class Parallelism {
  static compute(opts: { 'base'?: number; 'floor'?: number; 'max'?: number } = {}): number {
    const base = opts.base ?? 2;
    const max = opts.max ?? 4;
    const floor = opts.floor ?? base;
    // `navigator` is ambient here (no DOM lib) via @types/node's web-globals declaration.
    if (typeof navigator === 'undefined' || !('hardwareConcurrency' in navigator)) {
      return base;
    }
    const cpus = typeof navigator.hardwareConcurrency === 'number' ? navigator.hardwareConcurrency : base;
    return Math.min(max, Math.max(floor, Math.floor(cpus / 2)));
  }
}
