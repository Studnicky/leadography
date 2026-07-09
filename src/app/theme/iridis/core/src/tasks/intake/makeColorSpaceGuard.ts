/**
 * Builds a structural type guard for a color-space intake object: all
 * `requiredNumberKeys` must be numbers, and all `forbiddenNumberKeys` must
 * NOT be numbers (used to disambiguate from sibling color-space shapes
 * that share some key names, e.g. Lab's `l` vs OKLCH's `l`).
 */
export function makeColorSpaceGuard<T>(
  requiredNumberKeys: readonly string[],
  forbiddenNumberKeys: readonly string[]
): (v: unknown) => v is T {
  return (v: unknown): v is T => {
    if (typeof v !== 'object' || v === null) {return false;}
    const o = v as Record<string, unknown>;
    return requiredNumberKeys.every((k) => typeof o[k] === 'number')
      && forbiddenNumberKeys.every((k) => typeof o[k] !== 'number');
  };
}
