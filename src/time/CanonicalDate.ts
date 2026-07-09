/**
 * CanonicalDate — UTC epoch and ISO helpers without Date object allocation.
 *
 * @module
 */

const PAD2_TABLE = Array.from({ 'length': 100 }, (_value, index) => {
  return index < 10 ? `0${index}` : String(index);
});
const PAD3_TABLE = Array.from({ 'length': 1_000 }, (_value, index) => {
  if (index < 10) {
    return `00${index}`;
  }
  return index < 100 ? `0${index}` : String(index);
});

export class CanonicalDate {
  static epochMs(raw: unknown): number | null {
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

    const isoInstantMs = CanonicalDate.isoInstantEpochMs(text);
    if (isoInstantMs !== null) {
      return isoInstantMs;
    }
    const isoDateMs = CanonicalDate.isoDateEpochMs(text);
    if (isoDateMs !== null) {
      return isoDateMs;
    }
    const sqlDateTimeMs = CanonicalDate.sqlDateTimeEpochMs(text);
    if (sqlDateTimeMs !== null) {
      return sqlDateTimeMs;
    }
    return CanonicalDate.usSlashDateEpochMs(text);
  }

  static hasIsoDateShape(text: string): boolean {
    return text.length === 10 && hasIsoDatePrefix(text);
  }

  static hasValidDateParts(year: number, month: number, day: number): boolean {
    return year >= 0 && month >= 1 && month <= 12 && day >= 1 && day <= daysInMonth(year, month);
  }

  static isoDateEpochMs(text: string): number | null {
    if (!CanonicalDate.hasIsoDateShape(text)) {
      return null;
    }
    const year = CanonicalDate.readFixedNumber(text, 0, 4);
    const month = CanonicalDate.readFixedNumber(text, 5, 7);
    const day = CanonicalDate.readFixedNumber(text, 8, 10);
    return CanonicalDate.hasValidDateParts(year, month, day) ? epochMsFromParts(year, month, day, 0, 0, 0, 0) : null;
  }

  static isoFromEpochMs(raw: number): string | null {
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

  static isoInstantEpochMs(text: string): number | null {
    if (text.length < 20 || text.charCodeAt(10) !== 84 || !hasIsoDatePrefix(text)) {
      return null;
    }

    const year = CanonicalDate.readFixedNumber(text, 0, 4);
    const month = CanonicalDate.readFixedNumber(text, 5, 7);
    const day = CanonicalDate.readFixedNumber(text, 8, 10);
    const hour = CanonicalDate.readFixedNumber(text, 11, 13);
    const minute = CanonicalDate.readFixedNumber(text, 14, 16);
    const second = CanonicalDate.readFixedNumber(text, 17, 19);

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

  static sqlDateTimeEpochMs(text: string): number | null {
    if (!hasSqlDateTimePrefix(text)) {
      return null;
    }
    const year = CanonicalDate.readFixedNumber(text, 0, 4);
    const month = CanonicalDate.readFixedNumber(text, 5, 7);
    const day = CanonicalDate.readFixedNumber(text, 8, 10);
    const hour = CanonicalDate.readFixedNumber(text, 11, 13);
    const minute = CanonicalDate.readFixedNumber(text, 14, 16);
    const second = CanonicalDate.readFixedNumber(text, 17, 19);
    const fractionMs = readSqlFractionMs(text);
    return hasValidDateTimeParts(year, month, day, hour, minute, second) && fractionMs !== null
      ? epochMsFromParts(year, month, day, hour, minute, second, fractionMs)
      : null;
  }

  static usSlashDateEpochMs(text: string): number | null {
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

    const month = CanonicalDate.readFixedNumber(text, 0, firstSlash);
    const day = CanonicalDate.readFixedNumber(text, firstSlash + 1, secondSlash);
    const year = CanonicalDate.readFixedNumber(text, secondSlash + 1, text.length);
    return CanonicalDate.hasValidDateParts(year, month, day) ? epochMsFromParts(year, month, day, 0, 0, 0, 0) : null;
  }

  static readFixedNumber(text: string, start: number, end: number): number {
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

  const hours = CanonicalDate.readFixedNumber(text, index + 1, index + 3);
  const minutes = CanonicalDate.readFixedNumber(text, index + 4, index + 6);
  if (hours < 0 || hours > 23 || minutes < 0 || minutes > 59) {
    return null;
  }

  const offset = hours * 60 + minutes;
  return signCode === 43 ? offset : -offset;
}

function hasValidDateTimeParts(year: number, month: number, day: number, hour: number, minute: number, second: number): boolean {
  return CanonicalDate.hasValidDateParts(year, month, day)
    && hour >= 0
    && hour <= 23
    && minute >= 0
    && minute <= 59
    && second >= 0
    && second <= 59;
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
