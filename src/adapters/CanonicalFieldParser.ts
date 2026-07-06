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

  static timestamp(raw: string | null | undefined): string | null {
    if (raw === undefined || raw === null || raw === '') {
      return null;
    }
    let date = new Date(raw);
    if (!Number.isNaN(date.getTime())) {
      return date.toISOString();
    }
    date = new Date(raw.replace(' ', 'T'));
    if (!Number.isNaN(date.getTime())) {
      return date.toISOString();
    }
    const parts = raw.split('/');
    if (parts.length === 3) {
      const [mm, dd, yyyy] = parts;
      if (mm !== undefined && dd !== undefined && yyyy !== undefined) {
        date = new Date(`${yyyy}-${mm.padStart(2, '0')}-${dd.padStart(2, '0')}`);
        if (!Number.isNaN(date.getTime())) {
          return date.toISOString();
        }
      }
    }
    return null;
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
