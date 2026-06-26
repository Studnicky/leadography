/**
 * Precompiled regex patterns - compiled once at module load for performance.
 * These patterns are used throughout the codebase for type detection and parsing.
 */

/**
 * Matches ISO 8601 date strings at the start of a value.
 * Format: YYYY-MM-DD (four digit year, two digit month, two digit day)
 *
 * Used in: src/drilldown/modules/utils.ts (detectType)
 *
 * @example
 * datePattern.test('2024-01-15') // true
 * datePattern.test('2024-01-15T10:30:00Z') // true (matches date portion)
 * datePattern.test('01-15-2024') // false (wrong format)
 * datePattern.test('2024-1-5') // false (needs two digits)
 */
export const datePattern = new RegExp('^\\d{4}-\\d{2}-\\d{2}');

/**
 * Captures the date portion from ISO 8601 date strings.
 * Same pattern as datePattern but with capture group for extraction.
 *
 * Used in: src/drilldown/modules/rules/value-discovery.ts (generateDateValues)
 *
 * @example
 * dateCapturePattern.exec('2024-01-15T10:30:00Z') // ['2024-01-15', '2024-01-15']
 * dateCapturePattern.exec('2024-01-15 extra text')?.[1] // '2024-01-15'
 */
export const dateCapturePattern = new RegExp('^(\\d{4}-\\d{2}-\\d{2})');

/**
 * Validates that a string starts with a semver-like numeric pattern.
 * Matches one or more digits, a dot, then one or more digits.
 * Used after stripping 'v' prefix to confirm semver format.
 *
 * Used in: src/drilldown/modules/rules/value-discovery.ts (detectPropertyType)
 *
 * @example
 * semverDigitPattern.test('1.0') // true
 * semverDigitPattern.test('1.0.0') // true
 * semverDigitPattern.test('10.20.30') // true
 * semverDigitPattern.test('1') // false (no dot)
 * semverDigitPattern.test('.1.0') // false (starts with dot)
 */
export const semverDigitPattern = new RegExp('^\\d+\\.\\d+');

/**
 * Matches leading 'v' or 'V' prefix on version strings.
 * Case-insensitive to handle both 'v1.0.0' and 'V1.0.0'.
 *
 * Used in: src/drilldown/modules/utils.ts (parseSemver)
 *
 * @example
 * 'v1.0.0'.replace(leadingVPattern, '') // '1.0.0'
 * 'V2.3.4'.replace(leadingVPattern, '') // '2.3.4'
 * '1.0.0'.replace(leadingVPattern, '') // '1.0.0' (no change)
 */
export const leadingVPattern = new RegExp('^v', 'i');

/**
 * Matches semver range prefixes used in dependency specifications.
 * Strips ^, ~, >=, <=, >, < prefixes for version comparison.
 *
 * Used in: src/drilldown/modules/matchers.ts (semverHandler.compare)
 *
 * @example
 * '^1.0.0'.replace(semverPrefixPattern, '') // '1.0.0'
 * '~2.3.4'.replace(semverPrefixPattern, '') // '2.3.4'
 * '>=1.0.0'.replace(semverPrefixPattern, '') // '1.0.0'
 * '1.0.0'.replace(semverPrefixPattern, '') // '1.0.0' (no change)
 */
export const semverPrefixPattern = new RegExp('^[\\^~>=<]+');

/**
 * Parses sequentially numbered strings into prefix, number, and suffix.
 * Captures: (1) non-greedy prefix, (2) numeric portion, (3) remaining suffix.
 * The non-greedy prefix ensures the last numeric sequence is captured.
 *
 * Used in: src/drilldown/modules/rules/value-discovery.ts (detectSequentialPattern)
 *
 * @example
 * sequentialPattern.exec('server-001') // ['server-001', 'server-', '001', '']
 * sequentialPattern.exec('node-5-prod') // ['node-5-prod', 'node-', '5', '-prod']
 * sequentialPattern.exec('vm123backup') // ['vm123backup', 'vm', '123', 'backup']
 * sequentialPattern.exec('no-numbers') // null
 */
export const sequentialPattern = new RegExp('^(.+?)(\\d+)(.*)$');
