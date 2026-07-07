/**
 * CanonicalFieldParser - shared scalar parsing for affiliate adapters.
 *
 * @module
 */

import { CanonicalDate } from '../time/CanonicalDate.js';

export class CanonicalFieldParser {
  static readonly scalarNormalizers = {
    'amount': normalizeAmount,
    'commonBool': normalizeCommonBool,
    'coord': normalizeCoord,
    'googleDevice': normalizeGoogleDevice,
    'isoCurrency': normalizeIsoCurrency,
    'nullableString': normalizeNullableString,
    'nonNegativeNumber': normalizeNonNegativeNumber,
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
    return normalizeAmount(raw);
  }

  static epochMs(raw: unknown): number | null {
    return normalizeEpochMs(raw);
  }

  static status(raw: string | undefined): string | null {
    return normalizeStatus(raw);
  }

  static timestamp(raw: unknown): string | null {
    return ADAPTIVE_TIMESTAMP_NORMALIZER.normalize(raw);
  }

  static nullable(raw: string | undefined): string | null {
    return normalizeNullableString(raw);
  }

  static coord(raw: number | string | null | undefined): number | null {
    return normalizeCoord(raw);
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
  return CanonicalDate.epochMs(raw);
}

function normalizeAdaptiveTimestamp(raw: unknown): string | null {
  return ADAPTIVE_TIMESTAMP_NORMALIZER.normalize(raw);
}

function normalizeAdDateTimestamp(raw: unknown): string | null {
  return AD_DATE_TIMESTAMP_NORMALIZER.normalize(raw);
}

function normalizeAffiliateMixedTimestamp(raw: unknown): string | null {
  return AFFILIATE_MIXED_TIMESTAMP_NORMALIZER.normalize(raw);
}

function normalizeHighlevelCreatedTimestamp(raw: unknown): string | null {
  return HIGHLEVEL_CREATED_TIMESTAMP_NORMALIZER.normalize(raw);
}

function normalizeHubspotCreateDateTimestamp(raw: unknown): string | null {
  return HUBSPOT_CREATE_DATE_TIMESTAMP_NORMALIZER.normalize(raw);
}

function normalizeIsoDateTimestamp(raw: unknown): string | null {
  return normalizeTimestamp(raw, parseIsoDate);
}

function normalizeIsoInstantTimestamp(raw: unknown): string | null {
  return normalizeTimestamp(raw, parseIsoInstant);
}

function normalizeRedtrackDateTimeTimestamp(raw: unknown): string | null {
  return REDTRACK_TIMESTAMP_NORMALIZER.normalize(raw);
}

function normalizeSqlDateTimeTimestamp(raw: unknown): string | null {
  return normalizeTimestamp(raw, parseSqlDateTime);
}

function normalizeTuneDateTimeTimestamp(raw: unknown): string | null {
  return TUNE_TIMESTAMP_NORMALIZER.normalize(raw);
}

function normalizeUsSlashDateTimestamp(raw: unknown): string | null {
  return normalizeTimestamp(raw, parseUsSlashDate);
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
  if (!hasIsoDateShape(text) || !hasValidDateParts(readFixedNumber(text, 0, 4), readFixedNumber(text, 5, 7), readFixedNumber(text, 8, 10))) {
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

function hasIsoDateShape(text: string): boolean {
  return text.length === 10 && hasIsoDatePrefix(text);
}

function hasIsoDatePrefix(text: string): boolean {
  return text.charCodeAt(4) === 45
    && text.charCodeAt(7) === 45
    && isDigitAt(text, 0)
    && isDigitAt(text, 1)
    && isDigitAt(text, 2)
    && isDigitAt(text, 3)
    && isDigitAt(text, 5)
    && isDigitAt(text, 6)
    && isDigitAt(text, 8)
    && isDigitAt(text, 9);
}

function isDigitAt(text: string, index: number): boolean {
  const code = text.charCodeAt(index);
  return code >= 48 && code <= 57;
}

function digitAt(text: string, index: number): number {
  return text.charCodeAt(index) - 48;
}

function readFixedNumber(text: string, start: number, end: number): number {
  const width = end - start;
  if (width === 2) {
    return read2(text, start);
  }
  if (width === 4) {
    return read4(text, start);
  }

  let result = 0;
  for (let index = start; index < end; index += 1) {
    if (!isDigitAt(text, index)) {
      return -1;
    }
    result = result * 10 + digitAt(text, index);
  }
  return result;
}

function read2(text: string, start: number): number {
  const tens = text.charCodeAt(start) - 48;
  const ones = text.charCodeAt(start + 1) - 48;
  return ((tens | ones) >>> 0) <= 9 ? tens * 10 + ones : -1;
}

function read4(text: string, start: number): number {
  const thousands = text.charCodeAt(start) - 48;
  const hundreds = text.charCodeAt(start + 1) - 48;
  const tens = text.charCodeAt(start + 2) - 48;
  const ones = text.charCodeAt(start + 3) - 48;
  return ((thousands | hundreds | tens | ones) >>> 0) <= 9
    ? ((thousands * 10 + hundreds) * 10 + tens) * 10 + ones
    : -1;
}

function hasValidDateParts(year: number, month: number, day: number): boolean {
  return year >= 0 && month >= 1 && month <= 12 && day >= 1 && day <= daysInMonth(year, month);
}

function daysInMonth(year: number, month: number): number {
  if (month === 2) {
    return isLeapYear(year) ? 29 : 28;
  }
  return month === 4 || month === 6 || month === 9 || month === 11 ? 30 : 31;
}

function isLeapYear(year: number): boolean {
  return year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
}

function padSlashPart(value: string): string {
  return value.length === 1 ? `0${value}` : value;
}
