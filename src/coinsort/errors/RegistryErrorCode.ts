/**
 * Union type of valid `RegistryError` codes.
 *
 * @module
 */

import type { RegistryErrorCodes } from '../constants/RegistryErrorCodes.js';

/**
 * Derived from `RegistryErrorCodes` to keep type and constant in sync.
 */
export type RegistryErrorCodeType
  = typeof RegistryErrorCodes[keyof typeof RegistryErrorCodes];
