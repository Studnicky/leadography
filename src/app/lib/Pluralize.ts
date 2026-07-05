/**
 * Pluralize — grammatically correct singular/plural word selection for
 * count-driven narration and labels (Myrm narration, evidence pane, pocket
 * rows), so a count of 1 never renders as "1 leads" or "1 records".
 *
 * @module
 */

export class Pluralize {
  /** Returns `singular` when `count` is exactly 1, otherwise `plural` (defaults to `${singular}s`). */
  static word(count: number, singular: string, plural?: string): string {
    return count === 1 ? singular : (plural ?? `${singular}s`);
  }

  /** Returns "`count` `word`" with the word pluralized to agree with `count`, e.g. `Pluralize.of(1, 'lead')` → "1 lead". */
  static of(count: number, singular: string, plural?: string): string {
    const result = `${count} ${Pluralize.word(count, singular, plural)}`;
    return result;
  }
}
