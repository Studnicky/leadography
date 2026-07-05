/**
 * Humanize — centralized label and duration formatting.
 *
 * Consolidates camelCase-to-Title-Case logic that was previously duplicated
 * across EvidenceView (humanizeKey), LeftPanel (_humanizeGroupKey), and
 * TuningPanel (_humanizeGroupKey). Downstream panels should import this module
 * and remove their local helpers in the swap wave.
 *
 * @module
 */

/**
 * Domain terms that must render fully uppercase regardless of position.
 * Checked case-insensitively against each word after tokenization.
 */
const ACRONYMS: ReadonlySet<string> = new Set<string>([
  'CPA', 'CPL', 'CV', 'ID', 'IRI', 'LLM', 'ROAS', 'RPL', 'SPARQL', 'URL'
]);

/**
 * Overrides for predicate IRI segments whose raw field name isn't a
 * camelCase word — mirrors SchemaMappingPanel's own predicate-label lookup
 * for the same `urn:leadography:predicate:*` IRI space.
 */
const PREDICATE_LABEL_OVERRIDES: ReadonlyMap<string, string> = new Map<string, string>([
  ['fbclid', 'Facebook Click ID'],
  ['gclid', 'Google Click ID']
]);

/**
 * Split a camelCase, snake_case, or kebab-case key into lowercase word tokens.
 * Consecutive uppercase letters are treated as a single token so that
 * acronym-prefix keys (e.g. "roasThreshold") tokenize cleanly.
 */
function tokenize(key: string): string[] {
  const result = key
    .replace(/[_-]/g, ' ')
    .replace(/([A-Z])/g, ' $1')
    .trim()
    .split(/\s+/)
    .filter(t => { return t.length > 0; });
  return result;
}

/**
 * Domain object for human-readable label and duration formatting.
 */
export class Humanize {
  /** Format a single token: uppercase if it is a known acronym, else Title Case. */
  private static formatToken(token: string): string {
    const upper = token.toUpperCase();
    if (ACRONYMS.has(upper)) { return upper; }
    return `${token.charAt(0).toUpperCase()}${token.slice(1).toLowerCase()}`;
  }

  /**
   * Convert a camelCase or snake_case key to a human-readable Title Case label.
   * Known domain acronyms (CPL, RPL, ROAS, CPA, CV, ID, URL, IRI) are
   * rendered fully uppercase wherever they appear.
   *
   * Examples:
   *   "cpl"              → "CPL"
   *   "approvedLeadRate" → "Approved Lead Rate"
   *   "pocketId"         → "Pocket ID"
   *   "revenuePerLead"   → "Revenue Per Lead"
   */
  static label(key: string): string {
    if (key.length === 0) { return key; }
    const tokens = tokenize(key);
    return tokens.map(Humanize.formatToken).join(' ');
  }

  /**
   * Convert a leadography predicate IRI (e.g.
   * "urn:leadography:predicate:platform") to its human-readable field label
   * by humanizing the IRI's final `:`-segment.
   */
  static predicateLabel(iri: string): string {
    const segments = iri.split(':');
    const segment = segments[segments.length - 1] ?? iri;
    const override = PREDICATE_LABEL_OVERRIDES.get(segment);
    if (override !== undefined) { return override; }
    return Humanize.label(segment);
  }

  /**
   * Format a millisecond duration into a compact human-readable string.
   *
   * Examples:
   *   300000 → "5 min"
   *   90000  → "1.5 min"
   *   1500   → "1.5 s"
   *   1000   → "1 s"
   *   500    → "500 ms"
   */
  static duration(ms: number): string {
    if (ms >= 60_000) {
      const mins = ms / 60_000;
      const formatted = mins % 1 === 0 ? mins.toFixed(0) : mins.toFixed(1);
      return `${formatted} min`;
    }
    if (ms >= 1_000) {
      const secs = ms / 1_000;
      const formatted = secs % 1 === 0 ? secs.toFixed(0) : secs.toFixed(1);
      return `${formatted} s`;
    }
    return `${Math.round(ms)} ms`;
  }
}
