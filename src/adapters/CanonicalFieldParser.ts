/**
 * CanonicalFieldParser - shared scalar parsing for affiliate adapters.
 *
 * @module
 */

export class CanonicalFieldParser {
  static readonly timestampNormalizers = {
    'adaptive': (raw: unknown): string | null => {
      return ADAPTIVE_TIMESTAMP_NORMALIZER.normalize(raw);
    },
    'adDate': (raw: unknown): string | null => {
      return AD_DATE_TIMESTAMP_NORMALIZER.normalize(raw);
    },
    'affiliateMixed': (raw: unknown): string | null => {
      return AFFILIATE_MIXED_TIMESTAMP_NORMALIZER.normalize(raw);
    },
    'highlevelCreated': (raw: unknown): string | null => {
      return HIGHLEVEL_CREATED_TIMESTAMP_NORMALIZER.normalize(raw);
    },
    'hubspotCreateDate': (raw: unknown): string | null => {
      return HUBSPOT_CREATE_DATE_TIMESTAMP_NORMALIZER.normalize(raw);
    },
    'isoDate': (raw: unknown): string | null => {
      return normalizeTimestamp(raw, parseIsoDate);
    },
    'isoInstant': (raw: unknown): string | null => {
      return normalizeTimestamp(raw, parseIsoInstant);
    },
    'redtrackDateTime': (raw: unknown): string | null => {
      return REDTRACK_TIMESTAMP_NORMALIZER.normalize(raw);
    },
    'sqlDateTime': (raw: unknown): string | null => {
      return normalizeTimestamp(raw, parseSqlDateTime);
    },
    'tuneDateTime': (raw: unknown): string | null => {
      return TUNE_TIMESTAMP_NORMALIZER.normalize(raw);
    },
    'usSlashDate': (raw: unknown): string | null => {
      return normalizeTimestamp(raw, parseUsSlashDate);
    }
  } as const;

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
    return ADAPTIVE_TIMESTAMP_NORMALIZER.normalize(raw);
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

type TimestampParser = (text: string) => string | null;

type TimestampParserEntry = {
  readonly 'key': string;
  readonly 'parse': TimestampParser;
};

class TimestampNormalizerChain {
  readonly #entries: TimestampParserEntry[];

  constructor(entries: readonly TimestampParserEntry[]) {
    this.#entries = entries.map((entry) => {
      return { 'key': entry.key, 'parse': entry.parse };
    });
  }

  normalize(raw: unknown): string | null {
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

    for (const entry of this.#entries) {
      const value = entry.parse(text);
      if (value !== null) {
        return value;
      }
    }
    return null;
  }
}

class TimestampNormalizerLoop {
  readonly #entries: TimestampParserEntry[];
  readonly #order: number[];
  readonly #recent: number[];
  readonly #scores: number[];
  #cursor = 0;

  constructor(entries: readonly TimestampParserEntry[], windowSize: number) {
    this.#entries = entries.map((entry) => {
      return { 'key': entry.key, 'parse': entry.parse };
    });
    this.#order = this.#entries.map((_entry, index) => {
      return index;
    });
    this.#recent = new Array<number>(windowSize).fill(-1);
    this.#scores = new Array<number>(this.#entries.length).fill(0);
  }

  normalize(raw: unknown): string | null {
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

    const preferredIndex = this.#order[0];
    if (preferredIndex !== undefined) {
      const value = this.#entries[preferredIndex]?.parse(text) ?? null;
      if (value !== null) {
        return value;
      }
    }

    for (let orderIndex = 1; orderIndex < this.#order.length; orderIndex += 1) {
      const parserIndex = this.#order[orderIndex];
      if (parserIndex === undefined) {
        continue;
      }
      const value = this.#entries[parserIndex]?.parse(text) ?? null;
      if (value !== null) {
        this.#recordHit(parserIndex);
        return value;
      }
    }
    return null;
  }

  #recordHit(index: number): void {
    const previous = this.#recent[this.#cursor];
    if (previous !== undefined && previous >= 0) {
      this.#scores[previous] = Math.max(0, (this.#scores[previous] ?? 0) - 1);
    }
    this.#recent[this.#cursor] = index;
    this.#scores[index] = (this.#scores[index] ?? 0) + 1;
    this.#cursor = (this.#cursor + 1) % this.#recent.length;

    let orderIndex = this.#order.indexOf(index);
    while (orderIndex > 0) {
      const priorIndex = this.#order[orderIndex - 1];
      if (priorIndex === undefined || (this.#scores[index] ?? 0) <= (this.#scores[priorIndex] ?? 0)) {
        return;
      }
      this.#order[orderIndex - 1] = index;
      this.#order[orderIndex] = priorIndex;
      orderIndex -= 1;
    }
  }
}

const ISO_DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
const ISO_INSTANT_PATTERN = /^\d{4}-\d{2}-\d{2}T/;
const SQL_DATETIME_PATTERN = /^(\d{4}-\d{2}-\d{2}) (\d{2}:\d{2}:\d{2})(?:\.(\d+))?$/;
const US_SLASH_PATTERN = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/;

const ADAPTIVE_TIMESTAMP_NORMALIZER = new TimestampNormalizerLoop([
  { 'key': 'isoInstant', 'parse': parseIsoInstant },
  { 'key': 'isoDate', 'parse': parseIsoDate },
  { 'key': 'sqlDateTime', 'parse': parseSqlDateTime },
  { 'key': 'usSlashDate', 'parse': parseUsSlashDate }
], 32);

const AD_DATE_TIMESTAMP_NORMALIZER = new TimestampNormalizerChain([
  { 'key': 'isoDate', 'parse': parseIsoDate },
  { 'key': 'usSlashDate', 'parse': parseUsSlashDate }
]);

const AFFILIATE_MIXED_TIMESTAMP_NORMALIZER = new TimestampNormalizerChain([
  { 'key': 'isoInstant', 'parse': parseIsoInstant },
  { 'key': 'sqlDateTime', 'parse': parseSqlDateTime },
  { 'key': 'usSlashDate', 'parse': parseUsSlashDate }
]);

const HIGHLEVEL_CREATED_TIMESTAMP_NORMALIZER = new TimestampNormalizerChain([
  { 'key': 'isoInstant', 'parse': parseIsoInstant },
  { 'key': 'sqlDateTime', 'parse': parseSqlDateTime },
  { 'key': 'usSlashDate', 'parse': parseUsSlashDate }
]);

const HUBSPOT_CREATE_DATE_TIMESTAMP_NORMALIZER = new TimestampNormalizerChain([
  { 'key': 'isoInstant', 'parse': parseIsoInstant },
  { 'key': 'isoDate', 'parse': parseIsoDate },
  { 'key': 'sqlDateTime', 'parse': parseSqlDateTime }
]);

const REDTRACK_TIMESTAMP_NORMALIZER = new TimestampNormalizerChain([
  { 'key': 'isoInstant', 'parse': parseIsoInstant },
  { 'key': 'sqlDateTime', 'parse': parseSqlDateTime }
]);

const TUNE_TIMESTAMP_NORMALIZER = new TimestampNormalizerChain([
  { 'key': 'isoInstant', 'parse': parseIsoInstant },
  { 'key': 'sqlDateTime', 'parse': parseSqlDateTime }
]);

function normalizeTimestamp(raw: unknown, parse: TimestampParser): string | null {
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
  return text === '' ? null : parse(text);
}

function parseIsoDate(text: string): string | null {
  return ISO_DATE_PATTERN.test(text) ? `${text}T00:00:00.000Z` : null;
}

function parseIsoInstant(text: string): string | null {
  if (!ISO_INSTANT_PATTERN.test(text)) {
    return null;
  }
  const date = new Date(text);
  const ms = date.getTime();
  return Number.isFinite(ms) ? date.toISOString() : null;
}

function parseSqlDateTime(text: string): string | null {
  const sqlMatch = SQL_DATETIME_PATTERN.exec(text);
  if (sqlMatch === null) {
    return null;
  }
  const datePart = sqlMatch[1];
  const timePart = sqlMatch[2];
  const fractionPart = sqlMatch[3] ?? '000';
  if (datePart === undefined || timePart === undefined) {
    return null;
  }
  return `${datePart}T${timePart}.${fractionPart.padEnd(3, '0').slice(0, 3)}Z`;
}

function parseUsSlashDate(text: string): string | null {
  const slashMatch = US_SLASH_PATTERN.exec(text);
  if (slashMatch === null) {
    return null;
  }
  const month = slashMatch[1];
  const day = slashMatch[2];
  const year = slashMatch[3];
  if (month === undefined || day === undefined || year === undefined) {
    return null;
  }
  return `${year}-${month.padStart(2, '0')}-${day.padStart(2, '0')}T00:00:00.000Z`;
}
