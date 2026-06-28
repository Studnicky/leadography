/**
 * MyrmTurn — a single conversation turn in the Myrm dialogue.
 *
 * @module
 */

export type MyrmTurnType = {
  'role': 'assistant' | 'user';
  'text': string;
  'ts': number;
};
