/**
 * IRI-keyed exclusive in-process write lock.
 *
 * Serializes mutations that target the same subject IRI so concurrent callers
 * observe a consistent read-modify-write window. Each subject IRI owns an
 * independent FIFO promise chain; distinct IRIs run concurrently.
 *
 * CONSTRAINT — in-process only. This mutex serializes work within a single
 * Node process; it is NOT a distributed lock. Cross-process write correctness
 * must rest on a guarded-WHERE SPARQL UPDATE (a `DELETE/INSERT … WHERE` whose
 * FILTER expresses the precondition), with this mutex acting only as a
 * single-process contention optimization that avoids needless UPDATE retries.
 *
 * @module
 */

export class GraphMutex {
  private readonly queues: Map<string, Promise<void>>;

  public constructor() {
    this.queues = new Map<string, Promise<void>>();
  }

  /**
   * Append `thunk` to the per-IRI queue and resolve with its return value once
   * every preceding mutation for `subjectIri` has settled.
   *
   * The queue entry is installed SYNCHRONOUSLY (before any microtask boundary)
   * so concurrent callers entering in the same tick see each other's entries
   * immediately, guaranteeing true FIFO serialization.
   *
   * Prior failures are absorbed (the chained tail is void-typed) so a failed
   * mutation never wedges subsequent mutations for the same IRI.
   */
  public async withLock<TResult>(subjectIri: string, thunk: () => Promise<TResult>): Promise<TResult> {
    const prior = this.queues.get(subjectIri) ?? Promise.resolve();

    // Absorb prior failures so subsequent mutations are not blocked.
    const absorbed: Promise<void> = prior.then(
      () => {},
      () => {}
    );

    // Run `thunk` only after prior work settles.
    const resultPromise: Promise<TResult> = absorbed.then(async () => {
      const result = await thunk();
      return result;
    });

    // The void tail is what the next mutation chains off.
    const voidTail: Promise<void> = resultPromise.then(
      () => {},
      () => {}
    );

    // Install synchronously before any await; clean up when this slot drains.
    this.queues.set(subjectIri, voidTail);
    void voidTail.then(
      () => {
        if (this.queues.get(subjectIri) === voidTail) {
          this.queues.delete(subjectIri);
        }
        return undefined;
      },
      () => {
        if (this.queues.get(subjectIri) === voidTail) {
          this.queues.delete(subjectIri);
        }
        return undefined;
      }
    );

    return await resultPromise;
  }
}
