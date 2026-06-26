/**
 * Minimal ambient declaration for tz-lookup (no upstream @types package).
 * The package exports a single CJS function as its default export.
 */
declare module 'tz-lookup' {
  function tzlookup(lat: number, lon: number): string;
  export default tzlookup;
}
