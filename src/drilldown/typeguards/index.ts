import type {
  AlphabeticGroupValueType,
  AlphabeticRangeType,
  CidrGroupValueType,
  CidrRangeType,
  DateGroupValueType,
  DateRangeType,
  GroupValueUnionType,
  OutlierMarkerType,
  RangeGroupValueType,
  RangeType,
  SemverGroupValueType,
  SemverRangeType,
  SequentialGroupValueType,
  SequentialRangeType,
  StringGroupValueType
} from '../types/index.js';

/**
 * Type guard for AlphabeticGroupValueType.
 */
export function isAlphabeticGroupValue(value: GroupValueUnionType): value is AlphabeticGroupValueType {
  return 'start' in value && 'end' in value;
}

/**
 * Type guard for AlphabeticRangeType node values.
 */
export function isAlphabeticRange(value: unknown): value is AlphabeticRangeType {
  return value !== null
    && typeof value === 'object'
    && 'start' in value
    && 'end' in value
    && !('after' in value)
    && !('before' in value);
}

/**
 * Type guard for CidrGroupValueType.
 */
export function isCidrGroupValue(value: GroupValueUnionType): value is CidrGroupValueType {
  return 'cidr' in value;
}

/**
 * Type guard for CidrRangeType node values.
 */
export function isCidrRange(value: unknown): value is CidrRangeType {
  return value !== null && typeof value === 'object' && 'cidr' in value;
}

/**
 * Type guard for DateGroupValueType.
 */
export function isDateGroupValue(value: GroupValueUnionType): value is DateGroupValueType {
  return 'after' in value && 'before' in value;
}

/**
 * Type guard for DateRangeType node values.
 */
export function isDateRange(value: unknown): value is DateRangeType {
  return value !== null && typeof value === 'object' && 'after' in value && 'before' in value;
}

/**
 * Type guard for OutlierMarkerType node values.
 */
export function isOutlierMarker(value: unknown): value is OutlierMarkerType {
  return value !== null && typeof value === 'object' && 'outliers' in value;
}

/**
 * Type guard for numeric RangeType node values.
 */
export function isRange(value: unknown): value is RangeType {
  return value !== null
    && typeof value === 'object'
    && 'min' in value
    && 'max' in value
    && !('cidr' in value)
    && !('semver' in value)
    && !('prefix' in value);
}

/**
 * Type guard for RangeGroupValueType.
 */
export function isRangeGroupValue(value: GroupValueUnionType): value is RangeGroupValueType {
  return 'min' in value && 'max' in value && !('sequential' in value);
}

/**
 * Type guard for SemverGroupValueType.
 */
export function isSemverGroupValue(value: GroupValueUnionType): value is SemverGroupValueType {
  return 'semver' in value;
}

/**
 * Type guard for SemverRangeType node values.
 */
export function isSemverRange(value: unknown): value is SemverRangeType {
  return value !== null && typeof value === 'object' && 'semver' in value;
}

/**
 * Type guard for SequentialGroupValueType.
 */
export function isSequentialGroupValue(value: GroupValueUnionType): value is SequentialGroupValueType {
  return 'sequential' in value;
}

/**
 * Type guard for SequentialRangeType node values.
 */
export function isSequentialRange(value: unknown): value is SequentialRangeType {
  return value !== null
    && typeof value === 'object'
    && 'prefix' in value
    && 'min' in value
    && 'max' in value
    && 'padding' in value;
}

/**
 * Type guard for StringGroupValueType.
 */
export function isStringGroupValue(value: GroupValueUnionType): value is StringGroupValueType {
  return 'match' in value;
}
