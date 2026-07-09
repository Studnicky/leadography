/**
 * CanonicalFieldParser - shared scalar parsing for affiliate adapters.
 *
 * @module
 */

import { CanonicalDate } from '../time/CanonicalDate.js';
import { HitTracker } from './shared/HitTracker.js';

export class CanonicalFieldParser {
  static readonly scalarNormalizers = {
    'amount': normalizeAmount,
    'commonBool': normalizeCommonBool,
    'coord': normalizeCoord,
    'googleDevice': normalizeGoogleDevice,
    'isoCurrency': normalizeIsoCurrency,
    'nonNegativeNumber': normalizeNonNegativeNumber,
    'nullableString': normalizeNullableString,
    'number': normalizeNumber,
    'numericString': normalizeNumericString,
    'status': normalizeStatus,
    'trimmedString': normalizeTrimmedString,
    'truthFlag': normalizeTruthFlag
  } as const;

  static readonly timestampNormalizers = {
    'adaptive': normalizeAdaptiveTimestamp,
    'adDate': normalizeAdDateTimestamp,
    'affiliateMixed': normalizeAffiliateMixedTimestamp,
    'highlevelCreated': normalizeHighlevelCreatedTimestamp,
    'hubspotCreateDate': normalizeHubspotCreateDateTimestamp,
    'isoDate': normalizeIsoDateTimestamp,
    'isoInstant': normalizeIsoInstantTimestamp,
    'redtrackDateTime': normalizeRedtrackDateTimeTimestamp,
    'sqlDateTime': normalizeSqlDateTimeTimestamp,
    'tuneDateTime': normalizeTuneDateTimeTimestamp,
    'usSlashDate': normalizeUsSlashDateTimestamp
  } as const;

  static amount(raw: string | number | null | undefined): number | null {
    const result = normalizeAmount(raw);
    return result;
  }

  static epochMs(raw: unknown): number | null {
    const result = normalizeEpochMs(raw);
    return result;
  }

  static status(raw: string | undefined): string | null {
    const result = normalizeStatus(raw);
    return result;
  }

  static timestamp(raw: unknown): string | null {
    const result = ADAPTIVE_TIMESTAMP_NORMALIZER.normalize(raw);
    return result;
  }

  static nullable(raw: string | undefined): string | null {
    const result = normalizeNullableString(raw);
    return result;
  }

  static coord(raw: number | string | null | undefined): number | null {
    const result = normalizeCoord(raw);
    return result;
  }
}

const AMOUNT_STRIP_PATTERN = /[$,\s]/g;
const NUMERIC_STRIP_PATTERN = /[^0-9.-]/g;
const SQL_DATETIME_PATTERN = /^(\d{4}-\d{2}-\d{2}) (\d{2}:\d{2}:\d{2})(?:\.(\d+))?$/;
const US_SLASH_PATTERN = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/;
const VALID_CURRENCIES = new Set(['AUD', 'CAD', 'CHF', 'DKK', 'EUR', 'GBP', 'NOK', 'NZD', 'SEK', 'USD']);
const COMMON_BOOL_BY_VALUE: Readonly<Record<string, boolean>> = {
  '0': false,
  '1': true,
  'false': false,
  'no': false,
  'true': true,
  'yes': true
};
const GOOGLE_DEVICE_BY_VALUE: Readonly<Record<string, string>> = {
  'Desktop': 'desktop',
  'Mobile': 'mobile',
  'Tablet': 'tablet'
};
const STATUS_BY_VALUE: Readonly<Record<string, string>> = {
  'approved': 'approved',
  'declined': 'rejected',
  'pending': 'pending',
  'rejected': 'rejected'
};

function normalizeAmount(raw: string | number | null | undefined): number | null {
  if (raw === undefined || raw === null || raw === '') {
    return null;
  }
  if (typeof raw === 'number') {
    return Number.isFinite(raw) && raw >= 0 ? raw : null;
  }
  const result = Number(raw.replace(AMOUNT_STRIP_PATTERN, ''));
  return Number.isFinite(result) && result >= 0 ? result : null;
}

function normalizeCommonBool(raw: string | undefined): boolean | null {
  if (raw === undefined || raw === '') {
    return null;
  }
  const exact = COMMON_BOOL_BY_VALUE[raw];
  if (exact !== undefined) {
    return exact;
  }
  const trimmed = raw.trim();
  if (trimmed === '') {
    return null;
  }
  return COMMON_BOOL_BY_VALUE[trimmed.toLowerCase()] ?? null;
}

function normalizeCoord(raw: number | string | null | undefined): number | null {
  if (raw === undefined || raw === null || raw === '') {
    return null;
  }
  const result = typeof raw === 'number' ? raw : Number(String(raw).trim());
  return Number.isFinite(result) ? result : null;
}

function normalizeGoogleDevice(raw: string | undefined): string | null {
  if (raw === undefined || raw === '') {
    return null;
  }
  const value = raw.trim();
  return GOOGLE_DEVICE_BY_VALUE[value] ?? null;
}

function normalizeIsoCurrency(raw: string | undefined): string | null {
  if (raw === undefined || raw === '') {
    return null;
  }
  if (VALID_CURRENCIES.has(raw)) {
    return raw;
  }
  const upper = raw.trim().toUpperCase();
  return VALID_CURRENCIES.has(upper) ? upper : null;
}

function normalizeNullableString(raw: string | undefined): string | null {
  if (raw === undefined || raw === '') {
    return null;
  }
  return raw;
}

function normalizeNonNegativeNumber(raw: string | undefined): number | null {
  const result = normalizeNumber(raw);
  return result !== null && result >= 0 ? result : null;
}

function normalizeNumericString(raw: unknown): string {
  return raw !== null && raw !== undefined ? String(raw) : '';
}

function normalizeNumber(raw: string | undefined): number | null {
  if (raw === undefined || raw === '') {
    return null;
  }
  const stripped = raw.replace(NUMERIC_STRIP_PATTERN, '');
  if (stripped === '' || stripped === '-') {
    return null;
  }
  const result = parseFloat(stripped);
  return Number.isFinite(result) ? result : null;
}

function normalizeStatus(raw: string | undefined): string | null {
  if (raw === undefined || raw === '') {
    return null;
  }
  const exact = STATUS_BY_VALUE[raw];
  if (exact !== undefined) {
    return exact;
  }
  return STATUS_BY_VALUE[raw.toLowerCase()] ?? 'unknown';
}

function normalizeTruthFlag(raw: unknown): string {
  return raw === true ? 'true' : raw === false ? 'false' : '';
}

function normalizeTrimmedString(raw: string | undefined): string | null {
  if (raw === undefined) {
    return null;
  }
  const trimmed = raw.trim();
  if (trimmed === '') {
    return null;
  }
  return trimmed;
}

function normalizeEpochMs(raw: unknown): number | null {
  const result = CanonicalDate.epochMs(raw);
  return result;
}

function normalizeAdaptiveTimestamp(raw: unknown): string | null {
  const result = ADAPTIVE_TIMESTAMP_NORMALIZER.normalize(raw);
  return result;
}

function normalizeAdDateTimestamp(raw: unknown): string | null {
  const result = AD_DATE_TIMESTAMP_NORMALIZER.normalize(raw);
  return result;
}

function normalizeAffiliateMixedTimestamp(raw: unknown): string | null {
  const result = AFFILIATE_MIXED_TIMESTAMP_NORMALIZER.normalize(raw);
  return result;
}

function normalizeHighlevelCreatedTimestamp(raw: unknown): string | null {
  const result = HIGHLEVEL_CREATED_TIMESTAMP_NORMALIZER.normalize(raw);
  return result;
}

function normalizeHubspotCreateDateTimestamp(raw: unknown): string | null {
  const result = HUBSPOT_CREATE_DATE_TIMESTAMP_NORMALIZER.normalize(raw);
  return result;
}

function normalizeIsoDateTimestamp(raw: unknown): string | null {
  const result = normalizeTimestamp(raw, parseIsoDate);
  return result;
}

function normalizeIsoInstantTimestamp(raw: unknown): string | null {
  const result = normalizeTimestamp(raw, parseIsoInstant);
  return result;
}

function normalizeRedtrackDateTimeTimestamp(raw: unknown): string | null {
  const result = REDTRACK_TIMESTAMP_NORMALIZER.normalize(raw);
  return result;
}

function normalizeSqlDateTimeTimestamp(raw: unknown): string | null {
  const result = normalizeTimestamp(raw, parseSqlDateTime);
  return result;
}

function normalizeTuneDateTimeTimestamp(raw: unknown): string | null {
  const result = TUNE_TIMESTAMP_NORMALIZER.normalize(raw);
  return result;
}

function normalizeUsSlashDateTimestamp(raw: unknown): string | null {
  const result = normalizeTimestamp(raw, parseUsSlashDate);
  return result;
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
    if (typeof raw === 'number') {
      return CanonicalDate.isoFromEpochMs(raw);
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
  readonly #hits: HitTracker;

  constructor(entries: readonly TimestampParserEntry[], windowSize: number) {
    this.#entries = entries.map((entry) => {
      return { 'key': entry.key, 'parse': entry.parse };
    });
    this.#hits = new HitTracker(this.#entries.length, windowSize);
  }

  normalize(raw: unknown): string | null {
    if (raw === undefined || raw === null || raw === '') {
      return null;
    }
    if (typeof raw === 'number') {
      return CanonicalDate.isoFromEpochMs(raw);
    }
    if (typeof raw !== 'string') {
      return null;
    }
    const text = raw.trim();
    if (text === '') {
      return null;
    }

    const preferredIndex = this.#hits.order[0];
    if (preferredIndex !== undefined) {
      const value = this.#entries[preferredIndex]?.parse(text) ?? null;
      if (value !== null) {
        return value;
      }
    }

    for (let orderIndex = 1; orderIndex < this.#hits.order.length; orderIndex += 1) {
      const parserIndex = this.#hits.order[orderIndex];
      if (parserIndex === undefined) {
        continue;
      }
      const value = this.#entries[parserIndex]?.parse(text) ?? null;
      if (value !== null) {
        this.#hits.recordHit(parserIndex);
        return value;
      }
    }
    return null;
  }
}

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
  if (typeof raw === 'number') {
    return CanonicalDate.isoFromEpochMs(raw);
  }
  if (typeof raw !== 'string') {
    return null;
  }
  const text = raw.trim();
  return text === '' ? null : parse(text);
}

function parseIsoDate(text: string): string | null {
  if (!CanonicalDate.hasIsoDateShape(text) || !CanonicalDate.hasValidDateParts(CanonicalDate.readFixedNumber(text, 0, 4), CanonicalDate.readFixedNumber(text, 5, 7), CanonicalDate.readFixedNumber(text, 8, 10))) {
    return null;
  }
  return `${text}T00:00:00.000Z`;
}

function parseIsoInstant(text: string): string | null {
  const epochMs = CanonicalDate.isoInstantEpochMs(text);
  return epochMs === null ? null : CanonicalDate.isoFromEpochMs(epochMs);
}

function parseSqlDateTime(text: string): string | null {
  const match = SQL_DATETIME_PATTERN.exec(text);
  if (match === null) {
    return null;
  }
  const date = match[1];
  const time = match[2];
  const fraction = match[3] ?? '000';
  if (date === undefined || time === undefined) {
    return null;
  }
  return `${date}T${time}.${fraction.padEnd(3, '0').slice(0, 3)}Z`;
}

function parseUsSlashDate(text: string): string | null {
  const match = US_SLASH_PATTERN.exec(text);
  if (match === null) {
    return null;
  }
  const month = match[1];
  const day = match[2];
  const year = match[3];
  if (month === undefined || day === undefined || year === undefined) {
    return null;
  }
  return `${year}-${padSlashPart(month)}-${padSlashPart(day)}T00:00:00.000Z`;
}

function padSlashPart(value: string): string {
  return value.length === 1 ? `0${value}` : value;
}
