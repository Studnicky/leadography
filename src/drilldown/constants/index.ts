/**
 * Maximum number of values to sample when detecting property types.
 * Limits processing overhead for large datasets.
 */
export const typeDetectionSampleSize = 100;

/**
 * Minimum ratio of values matching a type for property type detection.
 * Values above this threshold classify the property as that type.
 */
export const typeDetectionThreshold = 0.8;

/**
 * Minimum number of values required to detect a sequential string pattern.
 * Prevents false positives on small value sets.
 */
export const minSequentialValues = 5;

/**
 * Default maximum number of unique string values before switching to range grouping.
 * Limits discrete value groups for high-cardinality string properties.
 */
export const defaultMaxStringValues = 50;

/**
 * Default number of groups to create when auto-generating group values.
 * Applies to numeric ranges, date periods, and alphabetic ranges.
 */
export const defaultGroupCount = 5;

/**
 * Default minimum density threshold for sequential pattern detection.
 * Ratio of actual values to expected range size.
 */
export const defaultDensityThreshold = 0.8;

/**
 * Minimum score threshold for property selection in auto-grouping.
 * Properties below this score are excluded from automatic rule generation.
 */
export const minPropertyScore = 20;

/**
 * Multiplier applied to target group count when selecting properties.
 * Allows early termination when estimated groups approach the target.
 */
export const targetGroupMultiplier = 0.8;

/**
 * Maximum number of parsed paths to cache for property lookups.
 * Provides bounded memory usage while maintaining performance for typical schemas.
 */
export const maxPathCacheSize = 1000;
