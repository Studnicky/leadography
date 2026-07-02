/**
 * shallowEqual — one-level-deep equality check for plain object selections.
 *
 * Used as the `isEqual` argument to `useAppSelector` when a
 * selector returns a freshly-built object literal (e.g. `{ a: s.a, b: s.b }`)
 * so the comparison is by field, not by the object literal's own identity.
 *
 * @module
 */

export function shallowEqual<T extends Record<string, unknown>>(a: T, b: T): boolean {
  if (Object.is(a, b)) {
    return true;
  }
  const aKeys = Object.keys(a);
  const bKeys = Object.keys(b);
  if (aKeys.length !== bKeys.length) {
    return false;
  }
  for (const key of aKeys) {
    if (!Object.is(a[key], b[key])) {
      return false;
    }
  }
  return true;
}
