/**
 * Union type of valid `ConfigurationError` codes.
 *
 * @module
 */

import type { ConfigurationErrorCodes } from '../constants/ConfigurationErrorCodes.js';

/**
 * Derived from `ConfigurationErrorCodes` to keep type and constant in sync.
 */
export type ConfigurationErrorCodeType
  = typeof ConfigurationErrorCodes[keyof typeof ConfigurationErrorCodes];
