/**
 * MyrmTranscriptEntry — one recorded step in a Myrm ReAct run, paired with
 * the observation that resulted from executing it (when it was an action step).
 *
 * @module
 */

import type { MyrmMemoryType } from './MyrmMemoryType.js';
import type { MyrmStep } from './MyrmStep.js';

export type MyrmIntentTranscriptEntryType = {
  readonly 'capabilityNames': readonly string[];
  readonly 'kind': 'intent';
  readonly 'method': 'lexical' | 'vector';
  readonly 'observation': null;
  readonly 'thought': string;
};

export type MyrmMemoryTranscriptEntryType = {
  readonly 'kind': 'memory';
  readonly 'memory': MyrmMemoryType;
  readonly 'observation': null;
  readonly 'thought': string;
};

export type MyrmStepTranscriptEntryType = {
  readonly 'kind': 'step';
  /** The capability's observation string, set after execution. Null for final steps and for action steps not yet executed. */
  'observation': string | null;
  /** The LLM-emitted step this entry records. */
  readonly 'step': MyrmStep.Type;
};

export type MyrmTranscriptEntryType = MyrmIntentTranscriptEntryType | MyrmMemoryTranscriptEntryType | MyrmStepTranscriptEntryType;
