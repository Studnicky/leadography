/**
 * MyrmTranscriptEntry — one recorded step in a Myrm ReAct run, paired with
 * the observation that resulted from executing it (when it was an action step).
 *
 * @module
 */

import type { MyrmMemoryType } from './MyrmMemoryType.js';
import type { MyrmStep } from './MyrmStep.js';

export type MyrmIntentTranscriptEntryType = {
  'capabilityNames': string[];
  'kind': 'intent';
  'method': 'lexical' | 'vector';
  'observation': null;
  'thought': string;
};

export type MyrmMemoryTranscriptEntryType = {
  'kind': 'memory';
  'memory': MyrmMemoryType;
  'observation': null;
  'thought': string;
};

export type MyrmStepTranscriptEntryType = {
  'kind': 'step';
  /** The capability's observation string, set after execution. Null for final steps and for action steps not yet executed. */
  'observation': string | null;
  /** The LLM-emitted step this entry records. */
  'step': MyrmStep.Type;
};

export type MyrmTranscriptEntryType = MyrmIntentTranscriptEntryType | MyrmMemoryTranscriptEntryType | MyrmStepTranscriptEntryType;
