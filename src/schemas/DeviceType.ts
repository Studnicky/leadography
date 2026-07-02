import type { Device } from './Device.js';

export type DeviceType = (typeof Device)[keyof typeof Device];
