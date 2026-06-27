/**
 * RecordRegistry — FIFO record IRI registry with configurable cap.
 *
 * Tracks settled record IRIs in ingest order. After each upload, the worker
 * calls `add(iri)` for each new record, then `excess()` to determine how many
 * to evict, then `evictOldest()` for each eviction. The graph store and vector
 * store remove the IRI's triples/vectors; then `deriveFoldFromGraph` rebuilds
 * the fold accumulator to reflect the evictions.
 *
 * Default cap: 10 000. Override via `setCap(n)` (triggered by the `set-cap`
 * worker protocol message).
 *
 * @module
 */

const DEFAULT_CAP = 10_000;

export class RecordRegistry {
  #cap: number;
  #iris: string[];

  constructor(cap = DEFAULT_CAP) {
    this.#cap = cap;
    this.#iris = [];
  }

  /** Register a settled record IRI (appended to the tail of the FIFO queue). */
  add(iri: string): void {
    this.#iris.push(iri);
  }

  /** All registered IRIs in ingest order (snapshot — not a live view). */
  allIris(): readonly string[] {
    return [...this.#iris];
  }

  /** Clear all registered IRIs. */
  clear(): void {
    this.#iris = [];
  }

  /**
   * Number of IRIs above the cap (0 when under or at cap).
   * The caller should call `evictOldest()` this many times.
   */
  excess(): number {
    if (this.#iris.length <= this.#cap) {
      return 0;
    }
    return this.#iris.length - this.#cap;
  }

  /**
   * Remove and return the oldest registered IRI from the head of the queue.
   * Returns null when the registry is empty.
   */
  evictOldest(): string | null {
    const iri = this.#iris.shift();
    return iri ?? null;
  }

  /** Current eviction cap. */
  getCap(): number {
    return this.#cap;
  }

  /** Update the eviction cap. Does not trigger eviction — the caller must poll `excess()`. */
  setCap(cap: number): void {
    this.#cap = cap;
  }
}
