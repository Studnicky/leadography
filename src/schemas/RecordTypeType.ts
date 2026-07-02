import type { RecordType } from './RecordType.js';

export type RecordTypeType = (typeof RecordType)[keyof typeof RecordType];
