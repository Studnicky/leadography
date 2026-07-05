/**
 * MyrmMemoryType — durable MYRM recall shape.
 *
 * Stored in localStorage and rendered into the MYRM prompt as bounded context.
 *
 * @module
 */

import type { MyrmTurnType } from './MyrmTurn.js';

export type MyrmMemoryEventType = {
  'summary': string;
  'ts': number;
  'type': string;
};

export type MyrmMemoryReasoningType = {
  'kind': 'action' | 'final' | 'intent';
  'observation': string | null;
  'text': string;
  'ts': number;
};

export type MyrmMemoryType = {
  'conversation': MyrmTurnType[];
  'enabled': boolean;
  'events': MyrmMemoryEventType[];
  'maxEntries': number;
  'reasoning': MyrmMemoryReasoningType[];
  'version': 1;
};
