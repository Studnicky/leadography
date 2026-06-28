/**
 * ExplainerTurn — a single conversation turn in the explainer dialogue.
 *
 * @module
 */

export type ExplainerTurnType = {
  'role': 'assistant' | 'user';
  'text': string;
  'ts': number;
};
