/**
 * ReasonCategory — extracts a short category label from a reject reason
 * string. The category is everything before the first colon when the colon
 * falls within 60 chars; reasons over 60 chars with no early colon are
 * truncated at 60 chars, using the given `ellipsis` marker.
 *
 * @module
 */

export class ReasonCategory {
  static of(reason: string, ellipsis: '...' | '…' = '...'): string {
    const colonIdx = reason.indexOf(':');
    if (colonIdx > 0 && colonIdx < 60) {
      return reason.slice(0, colonIdx).trim();
    }
    if (reason.length > 60) {
      return `${reason.slice(0, 57).trimEnd()}${ellipsis}`;
    }
    return reason;
  }
}
