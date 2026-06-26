/**
 * A query result item with a cosine similarity score.
 *
 * @module
 */

export type ScoredItemType = {
  'id': string;
  'metadata': Readonly<Record<string, boolean | number | string>> | undefined;
  'score': number;
  'text': string | undefined;
};
