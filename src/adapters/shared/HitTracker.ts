/**
 * HitTracker — move-to-front priority ordering over a sliding recency window.
 *
 * @module
 */

export class HitTracker {
  readonly #order: number[];
  readonly #recent: number[];
  readonly #scores: number[];
  #cursor = 0;

  constructor(length: number, windowSize: number) {
    this.#order = Array.from({ 'length': length }, (_value, index) => {
      const result = index;
      return result;
    });
    this.#recent = new Array<number>(windowSize).fill(-1);
    this.#scores = new Array<number>(length).fill(0);
  }

  get order(): readonly number[] {
    return this.#order;
  }

  recordHit(index: number): void {
    const previous = this.#recent[this.#cursor];
    if (previous !== undefined && previous >= 0) {
      this.#scores[previous] = Math.max(0, (this.#scores[previous] ?? 0) - 1);
    }
    this.#recent[this.#cursor] = index;
    this.#scores[index] = (this.#scores[index] ?? 0) + 1;
    this.#cursor = (this.#cursor + 1) % this.#recent.length;

    let orderIndex = this.#order.indexOf(index);
    while (orderIndex > 0) {
      const priorIndex = this.#order[orderIndex - 1];
      if (priorIndex === undefined || (this.#scores[index] ?? 0) <= (this.#scores[priorIndex] ?? 0)) {
        return;
      }
      this.#order[orderIndex - 1] = index;
      this.#order[orderIndex] = priorIndex;
      orderIndex -= 1;
    }
  }
}
