import type { Platform } from './Platform.js';

export type PlatformType = (typeof Platform)[keyof typeof Platform];
