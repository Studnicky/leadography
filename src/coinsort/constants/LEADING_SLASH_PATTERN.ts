/**
 * Pattern that matches a leading forward-slash in AJV instance paths.
 *
 * AJV prefixes every `instancePath` with `/`; this pattern strips it so
 * field names like `/metadata/version` become `metadata/version`.
 *
 * @module
 */

/**
 * Matches a single leading `/` at the start of a string.
 */
export const LEADING_SLASH_PATTERN = /^\//u;
