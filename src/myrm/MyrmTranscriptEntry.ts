/**
 * MyrmTranscriptEntry — one recorded step in a Myrm ReAct run, paired with
 * the observation that resulted from executing it (when it was an action step).
 *
 * @module
 */

import type { MyrmStep } from './MyrmStep.js';

export type MyrmTranscriptEntryType = {
  /** The capability's observation string, set after execution. Null for final steps and for action steps not yet executed. */
  'observation': string | null;
  /** The LLM-emitted step this entry records. */
  'step': MyrmStep.Type;
};
