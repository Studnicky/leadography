/**
 * CanonicalFieldParser - shared scalar parsing for affiliate adapters.
 *
 * @module
 */

export class CanonicalFieldParser {
  static amount(raw: string | number | null | undefined): number | null {
    if (raw === undefined || raw === null || raw === '') {
      return null;
    }
    if (typeof raw === 'number') {
      return Number.isFinite(raw) && raw >= 0 ? raw : null;
    }
    const result = Number(raw.replace(/[$,\s]/g, ''));
    return Number.isFinite(result) && result >= 0 ? result : null;
  }

  static epochMs(raw: unknown): number | null {
    if (raw === undefined || raw === null || raw === '') {
      return null;
    }
    if (typeof raw === 'number') {
      return Number.isFinite(raw) ? raw : null;
    }
    if (raw instanceof Date) {
      const ms = raw.getTime();
      return Number.isFinite(ms) ? ms : null;
    }
    if (typeof raw !== 'string') {
      return null;
    }
    const date = new Date(raw);
    const ms = date.getTime();
    return Number.isFinite(ms) ? ms : null;
  }

  static status(raw: string | undefined): string | null {
    if (raw === undefined || raw === '') {
      return null;
    }
    const lower = raw.toLowerCase();
    if (lower === 'approved') {
      return 'approved';
    }
    if (lower === 'rejected' || lower === 'declined') {
      return 'rejected';
    }
    if (lower === 'pending') {
      return 'pending';
    }
    return 'unknown';
  }

  static timestamp(raw: unknown): string | null {
    if (raw === undefined || raw === null || raw === '') {
      return null;
    }
    if (raw instanceof Date) {
      const ms = raw.getTime();
      return Number.isFinite(ms) ? new Date(ms).toISOString() : null;
    }
    if (typeof raw === 'number') {
      return Number.isFinite(raw) ? new Date(raw).toISOString() : null;
    }

    if (typeof raw !== 'string') {
      return null;
    }
    const text = raw.trim();
    if (text === '') {
      return null;
    }

    if (ISO_DATE_PATTERN.test(text)) {
      return `${text}T00:00:00.000Z`;
    }

    const sqlMatch = SQL_DATETIME_PATTERN.exec(text);
    if (sqlMatch !== null) {
      const datePart = sqlMatch[1];
      const timePart = sqlMatch[2];
      const fractionPart = sqlMatch[3] ?? '000';
      if (datePart !== undefined && timePart !== undefined) {
        return `${datePart}T${timePart}.${fractionPart.padEnd(3, '0').slice(0, 3)}Z`;
      }
      return null;
    }

    const slashMatch = US_SLASH_PATTERN.exec(text);
    if (slashMatch !== null) {
      const month = slashMatch[1];
      const day = slashMatch[2];
      const year = slashMatch[3];
      if (month !== undefined && day !== undefined && year !== undefined) {
        return `${year}-${month.padStart(2, '0')}-${day.padStart(2, '0')}T00:00:00.000Z`;
      }
    }

    const fallback = new Date(text);
    const ms = fallback.getTime();
    return Number.isFinite(ms) ? fallback.toISOString() : null;
  }

  static nullable(raw: string | undefined): string | null {
    if (raw === undefined || raw === '') {
      return null;
    }
    return raw;
  }

  static coord(raw: number | string | null | undefined): number | null {
    if (raw === undefined || raw === null || raw === '') {
      return null;
    }
    const result = typeof raw === 'number' ? raw : Number(String(raw).trim());
    return Number.isFinite(result) ? result : null;
  }
}

const ISO_DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
const SQL_DATETIME_PATTERN = /^(\d{4}-\d{2}-\d{2}) (\d{2}:\d{2}:\d{2})(?:\.(\d+))?$/;
const US_SLASH_PATTERN = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/;
