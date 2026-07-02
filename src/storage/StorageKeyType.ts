/**
 * StorageKeyType — union of all localStorage key values registered in
 * StorageKeys.
 *
 * @module
 */

import type { StorageKeys } from './StorageKeys.js';

export type StorageKeyType = (typeof StorageKeys)[keyof typeof StorageKeys];
