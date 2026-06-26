import { LruCache } from '@studnicky/cache';

import type { RangeIndicesType } from '../types/index.js';

import {
  datePattern, leadingVPattern
} from '../config/index.js';
import { maxPathCacheSize } from '../constants/index.js';

type NumericGroupType = {
  'label': string
  'max': number
  'min': number
};

type ParsedSemverType = {
  'major': number
  'minor': number
  'patch': number
  'prerelease': string
};

/**
 * Utility class providing helper methods for data analysis, type detection, value parsing,
 * and range calculations used throughout the grouping operations.
 */
export class Utils {
  private static readonly pathCache: LruCache<string, (number | string)[]> = LruCache
    .builder<string, (number | string)[]>()
    .withCapacity(maxPathCacheSize)
    .build();

  /**
   * Calculates how evenly distributed a set of values are, returning a score from 0 to 1.
   */
  static calculateDistributionBalance(values: number[]): number {
    if (values.length === 0) {
      return 0;
    }

    let total = 0;

    for (const val of values) {
      total += val;
    }

    const mean = total / values.length;
    let varianceSum = 0;

    for (const val of values) {
      varianceSum += (val - mean) * (val - mean);
    }

    const variance = varianceSum / values.length;
    const stdDev = Math.sqrt(variance);
    const cv = stdDev / mean;

    return Math.max(0, 1 - cv);
  }

  /**
   * Divides a collection into evenly sized ranges and returns the start/end indices for each.
   */
  static calculateRangeIndices(itemCount: number, targetCount: number): RangeIndicesType[] {
    if (itemCount === 0 || targetCount <= 0) {
      return [];
    }

    const effectiveCount = Math.min(targetCount, itemCount);
    const itemsPerRange = Math.ceil(itemCount / effectiveCount);
    const ranges: RangeIndicesType[] = [];

    for (let idx = 0; idx < effectiveCount; idx++) {
      const start = idx * itemsPerRange;

      if (start >= itemCount) {
        break;
      }

      ranges.push({
        'end': Math.min(start + itemsPerRange - 1, itemCount - 1),
        'start': start
      });
    }

    return ranges;
  }

  /**
   * Compares two semantic version strings.
   */
  static compareSemver(first: string, second: string): number {
    const parsedA = Utils.parseSemver(first);
    const parsedB = Utils.parseSemver(second);

    if (parsedA === null && parsedB === null) {
      return 0;
    }
    if (parsedA === null) {
      return 1;
    }
    if (parsedB === null) {
      return -1;
    }

    const coreResult = Utils.compareParsedSemver(parsedA, parsedB);

    if (coreResult !== 0) {
      return coreResult;
    }

    if (parsedA.prerelease !== '' && parsedB.prerelease === '') {
      return -1;
    }
    if (parsedA.prerelease === '' && parsedB.prerelease !== '') {
      return 1;
    }
    if (parsedA.prerelease !== '' && parsedB.prerelease !== '') {
      return parsedA.prerelease.localeCompare(parsedB.prerelease);
    }

    return 0;
  }

  /**
   * Creates numeric range groups that evenly span the min/max of the provided values.
   */
  static createGroups(values: number[], groupCount: number): NumericGroupType[] {
    if (values.length === 0) {
      return [];
    }

    let min = values[0]!;
    let max = values[0]!;

    for (let i = 1; i < values.length; i++) {
      const val = values[i]!;

      if (val < min) {
        min = val;
      }
      if (val > max) {
        max = val;
      }
    }

    if (min === max) {
      return [{
        'label': `${min}`,
        'max': max,
        'min': min
      }];
    }

    const groupSize = (max - min) / groupCount;
    const precision = 10;
    const groups: NumericGroupType[] = [];

    for (let i = 0; i < groupCount; i++) {
      const groupMin = Utils.roundToPrecision(min + (i * groupSize), precision);
      const groupMax = i === groupCount - 1 ? max : Utils.roundToPrecision(min + ((i + 1) * groupSize), precision);

      groups.push({
        'label': `${groupMin.toFixed(2)}-${groupMax.toFixed(2)}`,
        'max': groupMax,
        'min': groupMin
      });
    }

    return groups;
  }

  /**
   * Detects the data type of a value.
   */
  static detectType(value: unknown): string {
    if (value === null) {
      return 'null';
    }
    if (value === undefined) {
      return 'null';
    }
    if (Array.isArray(value)) {
      return 'array';
    }
    if (value instanceof Date) {
      return 'date';
    }
    if (typeof value === 'object') {
      return 'object';
    }
    if (typeof value === 'number') {
      return 'number';
    }
    if (typeof value === 'boolean') {
      return 'boolean';
    }
    if (typeof value === 'string') {
      const trimmed = value.trim();

      if (trimmed === '') {
        return 'string';
      }
      if (datePattern.test(trimmed)) {
        return 'date';
      }
      if (!isNaN(Number(trimmed))) {
        return 'number';
      }
    }

    return 'string';
  }

  /**
   * Finds which numeric group a value belongs to and returns that group's label.
   */
  static getNumericGroup(value: number, groups: NumericGroupType[]): string {
    for (const group of groups) {
      if (value >= group.min && value <= group.max) {
        return group.label;
      }
    }

    return 'unknown';
  }

  /**
   * Retrieves a nested property value from an object using dot notation or bracket syntax.
   */
  static getPropertyValue(obj: unknown, path: string): unknown {
    if (obj === null || obj === undefined) {
      return undefined;
    }

    if (!path.includes('.') && !path.includes('[')) {
      return (obj as Record<string, unknown>)[path];
    }

    let parts = Utils.pathCache.get(path);

    if (parts === undefined) {
      parts = Utils.parsePath(path);
      Utils.pathCache.set(path, parts);
    }

    let current: unknown = obj;

    for (const part of parts) {
      if (current === null || current === undefined) {
        return undefined;
      }
      current = (current as Record<number | string, unknown>)[part];
    }

    return current;
  }

  /**
   * Determines if an IPv4 address falls within a CIDR range.
   */
  static ipInCidr(ip: string, cidr: string): boolean {
    const ipNum = Utils.ipToNumber(ip);

    if (ipNum === null) {
      return false;
    }

    const range = Utils.parseCidr(cidr);

    if (range === null) {
      return false;
    }

    return ipNum >= range.start && ipNum <= range.end;
  }

  /**
   * Converts an IPv4 address string to its 32-bit unsigned integer representation.
   */
  static ipToNumber(ip: string): null | number {
    const parts = ip.trim().split('.');

    if (parts.length !== 4) {
      return null;
    }

    let result = 0;

    for (const part of parts) {
      const num = parseInt(part, 10);

      if (isNaN(num) || num < 0 || num > 255) {
        return null;
      }
      result = (result << 8) + num;
    }

    return result >>> 0;
  }

  /**
   * Parses a CIDR notation string into its numeric IP range.
   */
  static parseCidr(cidr: string): null | { 'end': number, 'start': number } {
    const parts = cidr.trim().split('/');

    if (parts.length !== 2) {
      return null;
    }

    const ipPart = parts[0];
    const prefixPart = parts[1];

    if (ipPart === undefined || prefixPart === undefined) {
      return null;
    }

    const ip = Utils.ipToNumber(ipPart);

    if (ip === null) {
      return null;
    }

    const prefix = parseInt(prefixPart, 10);

    if (isNaN(prefix) || prefix < 0 || prefix > 32) {
      return null;
    }

    const mask = prefix === 0 ? 0 : (~0 << (32 - prefix)) >>> 0;
    const start = (ip & mask) >>> 0;
    const end = (start | (~mask >>> 0)) >>> 0;

    return {
      'end': end,
      'start': start
    };
  }

  /**
   * Parses a semantic version string into its major, minor, patch, and prerelease components.
   */
  static parseSemver(version: string): null | ParsedSemverType {
    const trimmed = version.trim().replace(leadingVPattern, '');
    const prereleaseIdx = trimmed.indexOf('-');
    const versionPart = prereleaseIdx >= 0 ? trimmed.slice(0, prereleaseIdx) : trimmed;
    const prerelease = prereleaseIdx >= 0 ? trimmed.slice(prereleaseIdx + 1) : '';
    const parts = versionPart.split('.');

    if (parts.length < 1 || parts.length > 3) {
      return null;
    }

    const majorPart = parts[0];
    const minorPart = parts[1];
    const patchPart = parts[2];

    if (majorPart === undefined) {
      return null;
    }

    const major = parseInt(majorPart, 10);
    const minor = minorPart !== undefined ? parseInt(minorPart, 10) : 0;
    const patch = patchPart !== undefined ? parseInt(patchPart, 10) : 0;

    if (isNaN(major) || isNaN(minor) || isNaN(patch)) {
      return null;
    }

    if (major < 0 || minor < 0 || patch < 0) {
      return null;
    }

    return {
      'major': major,
      'minor': minor,
      'patch': patch,
      'prerelease': prerelease
    };
  }

  /**
   * Checks if a version string satisfies a semver range expression.
   */
  static semverSatisfies(version: string, range: string): boolean {
    const parsed = Utils.parseSemver(version);

    if (parsed === null) {
      return false;
    }

    const trimmedRange = range.trim();

    if (trimmedRange === '*') {
      return true;
    }

    if (trimmedRange.startsWith('^')) {
      const target = Utils.parseSemver(trimmedRange.slice(1));

      if (target === null) {
        return false;
      }

      if (parsed.major !== target.major) {
        return false;
      }

      if (target.major === 0 && parsed.minor !== target.minor) {
        return false;
      }

      return Utils.compareParsedSemver(parsed, target) >= 0;
    }

    if (trimmedRange.startsWith('~')) {
      const target = Utils.parseSemver(trimmedRange.slice(1));

      if (target === null) {
        return false;
      }

      if (parsed.major !== target.major || parsed.minor !== target.minor) {
        return false;
      }

      return Utils.compareParsedSemver(parsed, target) >= 0;
    }

    if (trimmedRange.startsWith('>=')) {
      const target = Utils.parseSemver(trimmedRange.slice(2).trim());

      if (target === null) {
        return false;
      }

      return Utils.compareParsedSemver(parsed, target) >= 0;
    }
    if (trimmedRange.startsWith('<=')) {
      return Utils.compareSemver(version, trimmedRange.slice(2).trim()) <= 0;
    }
    if (trimmedRange.startsWith('>')) {
      return Utils.compareSemver(version, trimmedRange.slice(1).trim()) > 0;
    }
    if (trimmedRange.startsWith('<')) {
      return Utils.compareSemver(version, trimmedRange.slice(1).trim()) < 0;
    }
    if (trimmedRange.startsWith('=')) {
      return Utils.compareSemver(version, trimmedRange.slice(1).trim()) === 0;
    }

    return Utils.compareSemver(version, trimmedRange) === 0;
  }

  /**
   * Determines if a string falls within an alphabetic range (case-insensitive).
   */
  static stringInAlphabeticRange(value: string, start: string, end: string): boolean {
    const lowerValue = value.toLowerCase();
    const lowerStart = start.toLowerCase();
    const lowerEnd = end.toLowerCase();

    return lowerValue.localeCompare(lowerStart) >= 0 && lowerValue.localeCompare(lowerEnd) <= 0;
  }

  private static compareParsedSemver(first: ParsedSemverType, second: ParsedSemverType): number {
    if (first.major !== second.major) {
      return first.major - second.major;
    }
    if (first.minor !== second.minor) {
      return first.minor - second.minor;
    }
    if (first.patch !== second.patch) {
      return first.patch - second.patch;
    }

    return 0;
  }

  private static parsePath(path: string): (number | string)[] {
    const parts: (number | string)[] = [];
    let current = '';
    let i = 0;

    while (i < path.length) {
      const char = path[i];

      if (char === '.') {
        if (current !== '') {
          parts.push(current);
          current = '';
        }
        i++;
      }
      else if (char === '[') {
        if (current !== '') {
          parts.push(current);
          current = '';
        }
        i++;
        let indexStr = '';

        while (i < path.length && path[i] !== ']') {
          indexStr += path[i];
          i++;
        }
        const index = parseInt(indexStr, 10);

        if (!isNaN(index)) {
          parts.push(index);
        }
        i++;
      }
      else {
        current += char;
        i++;
      }
    }

    if (current !== '') {
      parts.push(current);
    }

    return parts;
  }

  private static roundToPrecision(value: number, precision: number): number {
    const factor = Math.pow(10, precision);

    return Math.round(value * factor) / factor;
  }
}
