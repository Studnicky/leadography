import type { Status } from './Status.js';

export type StatusType = (typeof Status)[keyof typeof Status];
