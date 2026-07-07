/**
 * CanonicalFieldParser - shared scalar parsing for affiliate adapters.
 *
 * @module
 */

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
const PAD2_TABLE = Array.from({ 'length': 100 }, (_value, index) => {
  return index < 10 ? `0${index}` : String(index);
});
const PAD3_TABLE = Array.from({ 'length': 1_000 }, (_value, index) => {
  if (index < 10) {
    return `00${index}`;
  }
  return index < 100 ? `0${index}` : String(index);
});
const SQL_DATETIME_PATTERN = /^(\d{4}-\d{2}-\d{2}) (\d{2}:\d{2}:\d{2})(?:\.(\d+))?$/;
const US_SLASH_PATTERN = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/;
const VALID_CURRENCIES = new Set(['AUD', 'CAD', 'CHF', 'DKK', 'EUR', 'GBP', 'NOK', 'NZD', 'SEK', 'USD']);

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
  if (raw === 'true' || raw === 'yes' || raw === '1') {
    return true;
  }
  if (raw === 'false' || raw === 'no' || raw === '0') {
    return false;
  }
  const trimmed = raw.trim();
  if (trimmed === '') {
    return null;
  }
  const value = trimmed.toLowerCase();
  if (value === 'true' || value === 'yes' || value === '1') {
    return true;
  }
  if (value === 'false' || value === 'no' || value === '0') {
    return false;
  }
  return null;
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
  if (value === 'Mobile') {
    return 'mobile';
  }
  if (value === 'Desktop') {
    return 'desktop';
  }
  if (value === 'Tablet') {
    return 'tablet';
  }
  return null;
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
  if (raw === 'approved') {
    return 'approved';
  }
  if (raw === 'rejected' || raw === 'declined') {
    return 'rejected';
  }
  if (raw === 'pending') {
    return 'pending';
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
  if (raw === undefined || raw === null || raw === '') {
    return null;
  }
  if (typeof raw === 'number') {
    return Number.isFinite(raw) ? Math.trunc(raw) : null;
  }
  if (typeof raw !== 'string') {
    return null;
  }
  const text = raw.trim();
  if (text === '') {
    return null;
  }

  const isoInstantMs = parseIsoInstantEpochMs(text);
  if (isoInstantMs !== null) {
    return isoInstantMs;
  }
  const isoDateMs = parseIsoDateEpochMs(text);
  if (isoDateMs !== null) {
    return isoDateMs;
  }
  const sqlDateTimeMs = parseSqlDateTimeEpochMs(text);
  if (sqlDateTimeMs !== null) {
    return sqlDateTimeMs;
  }
  return parseUsSlashDateEpochMs(text);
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
      return isoFromEpochMs(raw);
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
      return isoFromEpochMs(raw);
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
    return isoFromEpochMs(raw);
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
  const epochMs = parseIsoInstantEpochMs(text);
  return epochMs === null ? null : isoFromEpochMs(epochMs);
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

function parseIsoInstantEpochMs(text: string): number | null {
  if (text.length < 20 || text.charCodeAt(10) !== 84 || !hasIsoDatePrefix(text)) {
    return null;
  }

  const year = readFixedNumber(text, 0, 4);
  const month = readFixedNumber(text, 5, 7);
  const day = readFixedNumber(text, 8, 10);
  const hour = readFixedNumber(text, 11, 13);
  const minute = readFixedNumber(text, 14, 16);
  const second = readFixedNumber(text, 17, 19);

  if (!hasValidDateTimeParts(year, month, day, hour, minute, second)) {
    return null;
  }

  let fractionMs = 0;
  let zoneIndex = 19;
  if (text.charCodeAt(zoneIndex) === 46) {
    zoneIndex += 1;
    const fractionStart = zoneIndex;
    while (zoneIndex < text.length && isDigitAt(text, zoneIndex)) {
      if (zoneIndex - fractionStart < 3) {
        fractionMs = fractionMs * 10 + digitAt(text, zoneIndex);
      }
      zoneIndex += 1;
    }
    if (zoneIndex === fractionStart) {
      return null;
    }
    for (let digitCount = zoneIndex - fractionStart; digitCount < 3; digitCount += 1) {
      fractionMs *= 10;
    }
  }

  const offsetMinutes = readTimezoneOffsetMinutes(text, zoneIndex);
  if (offsetMinutes === null) {
    return null;
  }

  return epochMsFromParts(year, month, day, hour, minute, second, fractionMs) - offsetMinutes * 60_000;
}

function parseIsoDateEpochMs(text: string): number | null {
  if (!hasIsoDateShape(text)) {
    return null;
  }
  const year = readFixedNumber(text, 0, 4);
  const month = readFixedNumber(text, 5, 7);
  const day = readFixedNumber(text, 8, 10);
  return hasValidDateParts(year, month, day) ? epochMsFromParts(year, month, day, 0, 0, 0, 0) : null;
}

function parseSqlDateTimeEpochMs(text: string): number | null {
  if (!hasSqlDateTimePrefix(text)) {
    return null;
  }
  const year = readFixedNumber(text, 0, 4);
  const month = readFixedNumber(text, 5, 7);
  const day = readFixedNumber(text, 8, 10);
  const hour = readFixedNumber(text, 11, 13);
  const minute = readFixedNumber(text, 14, 16);
  const second = readFixedNumber(text, 17, 19);
  const fractionMs = readSqlFractionMs(text);
  return hasValidDateTimeParts(year, month, day, hour, minute, second) && fractionMs !== null
    ? epochMsFromParts(year, month, day, hour, minute, second, fractionMs)
    : null;
}

function parseUsSlashDateEpochMs(text: string): number | null {
  const firstSlash = text.indexOf('/');
  if (firstSlash < 1 || firstSlash > 2) {
    return null;
  }

  const secondSlash = text.indexOf('/', firstSlash + 1);
  if (secondSlash < firstSlash + 2 || secondSlash > firstSlash + 3 || secondSlash + 5 !== text.length) {
    return null;
  }

  for (let index = 0; index < text.length; index += 1) {
    if (index !== firstSlash && index !== secondSlash && !isDigitAt(text, index)) {
      return null;
    }
  }

  const month = readFixedNumber(text, 0, firstSlash);
  const day = readFixedNumber(text, firstSlash + 1, secondSlash);
  const year = readFixedNumber(text, secondSlash + 1, text.length);
  return hasValidDateParts(year, month, day) ? epochMsFromParts(year, month, day, 0, 0, 0, 0) : null;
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

function hasSqlDateTimePrefix(text: string): boolean {
  if (text.length < 19) {
    return false;
  }
  return text.charCodeAt(4) === 45
    && text.charCodeAt(7) === 45
    && text.charCodeAt(10) === 32
    && text.charCodeAt(13) === 58
    && text.charCodeAt(16) === 58
    && isDigitAt(text, 0)
    && isDigitAt(text, 1)
    && isDigitAt(text, 2)
    && isDigitAt(text, 3)
    && isDigitAt(text, 5)
    && isDigitAt(text, 6)
    && isDigitAt(text, 8)
    && isDigitAt(text, 9)
    && isDigitAt(text, 11)
    && isDigitAt(text, 12)
    && isDigitAt(text, 14)
    && isDigitAt(text, 15)
    && isDigitAt(text, 17)
    && isDigitAt(text, 18);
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

function readSqlFractionMs(text: string): number | null {
  if (text.length === 19) {
    return 0;
  }
  if (text.charCodeAt(19) !== 46 || text.length === 20) {
    return null;
  }
  for (let index = 20; index < text.length; index += 1) {
    if (!isDigitAt(text, index)) {
      return null;
    }
  }
  let result = 0;
  let digitCount = 0;
  for (let index = 20; index < text.length && digitCount < 3; index += 1) {
    result = result * 10 + digitAt(text, index);
    digitCount += 1;
  }
  while (digitCount < 3) {
    result *= 10;
    digitCount += 1;
  }
  return result;
}

function readTimezoneOffsetMinutes(text: string, index: number): number | null {
  if (index === text.length - 1 && text.charCodeAt(index) === 90) {
    return 0;
  }
  if (index + 6 !== text.length || text.charCodeAt(index + 3) !== 58) {
    return null;
  }

  const signCode = text.charCodeAt(index);
  if (signCode !== 43 && signCode !== 45) {
    return null;
  }

  const hours = readFixedNumber(text, index + 1, index + 3);
  const minutes = readFixedNumber(text, index + 4, index + 6);
  if (hours < 0 || hours > 23 || minutes < 0 || minutes > 59) {
    return null;
  }

  const offset = hours * 60 + minutes;
  return signCode === 43 ? offset : -offset;
}

function hasValidDateTimeParts(year: number, month: number, day: number, hour: number, minute: number, second: number): boolean {
  return hasValidDateParts(year, month, day)
    && hour >= 0
    && hour <= 23
    && minute >= 0
    && minute <= 59
    && second >= 0
    && second <= 59;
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

function epochMsFromParts(year: number, month: number, day: number, hour: number, minute: number, second: number, millisecond: number): number {
  return daysFromCivil(year, month, day) * 86_400_000
    + hour * 3_600_000
    + minute * 60_000
    + second * 1_000
    + millisecond;
}

function isoFromEpochMs(raw: number): string | null {
  if (!Number.isFinite(raw)) {
    return null;
  }

  const epochMs = Math.trunc(raw);
  const day = Math.floor(epochMs / 86_400_000);
  const timeMs = epochMs - day * 86_400_000;
  const date = civilFromDays(day);
  const hour = Math.floor(timeMs / 3_600_000);
  const minute = Math.floor((timeMs % 3_600_000) / 60_000);
  const second = Math.floor((timeMs % 60_000) / 1_000);
  const millisecond = timeMs % 1_000;

  return `${pad4(date.year)}-${pad2(date.month)}-${pad2(date.day)}T${pad2(hour)}:${pad2(minute)}:${pad2(second)}.${pad3(millisecond)}Z`;
}

function daysFromCivil(year: number, month: number, day: number): number {
  const adjustedYear = year - (month <= 2 ? 1 : 0);
  const era = Math.floor(adjustedYear / 400);
  const yearOfEra = adjustedYear - era * 400;
  const monthPrime = month + (month > 2 ? -3 : 9);
  const dayOfYear = Math.floor((153 * monthPrime + 2) / 5) + day - 1;
  const dayOfEra = yearOfEra * 365 + Math.floor(yearOfEra / 4) - Math.floor(yearOfEra / 100) + dayOfYear;
  return era * 146_097 + dayOfEra - 719_468;
}

function civilFromDays(days: number): { readonly 'day': number; readonly 'month': number; readonly 'year': number } {
  const shiftedDays = days + 719_468;
  const era = Math.floor(shiftedDays / 146_097);
  const dayOfEra = shiftedDays - era * 146_097;
  const yearOfEra = Math.floor((dayOfEra - Math.floor(dayOfEra / 1_460) + Math.floor(dayOfEra / 36_524) - Math.floor(dayOfEra / 146_096)) / 365);
  const yearBase = yearOfEra + era * 400;
  const dayOfYear = dayOfEra - (365 * yearOfEra + Math.floor(yearOfEra / 4) - Math.floor(yearOfEra / 100));
  const monthPrime = Math.floor((5 * dayOfYear + 2) / 153);
  const day = dayOfYear - Math.floor((153 * monthPrime + 2) / 5) + 1;
  const month = monthPrime + (monthPrime < 10 ? 3 : -9);
  const year = yearBase + (month <= 2 ? 1 : 0);

  return { 'day': day, 'month': month, 'year': year };
}

function pad2(value: number): string {
  return PAD2_TABLE[value] ?? String(value);
}

function pad3(value: number): string {
  return PAD3_TABLE[value] ?? String(value);
}

function pad4(value: number): string {
  if (value < 10) {
    return `000${value}`;
  }
  if (value < 100) {
    return `00${value}`;
  }
  return value < 1_000 ? `0${value}` : String(value);
}

function padSlashPart(value: string): string {
  return value.length === 1 ? `0${value}` : value;
}
