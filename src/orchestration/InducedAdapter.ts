/**
 * InducedAdapter — synthetic adapter and adapters decorator for the apply step.
 *
 * `InducedAdapter.create(mapping)` builds an `AdapterModule.Type` whose
 * `decode` translates raw CSV rows into predicate-keyed records using the
 * column→IRI mapping produced by the induction pass.
 *
 * `InducedAdapter.Decorator` wraps any `AdaptersInterface` to splice the
 * induced adapter into iteration and by-id lookup without touching classify.
 *
 * @module
 */

import type { AdapterModule } from '../adapters/types/AdapterModule.js';
import type { DagServices } from '../dags/services/DagServices.js';

/**
 * Synthetic adapter and adapters decorator for unknown-vendor CSV apply step.
 *
 * The `detectionSchema` on the synthetic adapter is intentionally empty —
 * this adapter is never used in the coin-sort classify path; it is selected
 * explicitly by the apply step.
 */
export namespace InducedAdapter {

  /** Fixed adapter identifier for the induced adapter. */
  export const ADAPTER_ID = 'induced' as const;

  /**
   * Create a synthetic `AdapterModule.Type` from a column→predicateIRI mapping.
   *
   * @param mapping - Keys are source CSV column names; values are predicate IRIs.
   */
  export function create(mapping: Record<string, string>): AdapterModule.Type {
    return {
      'decode': ({ row }) => {
        const result: Record<string, unknown> = {};
        for (const [column, predicateIRI] of Object.entries(mapping)) {
          if (row[column] !== undefined) {
            result[predicateIRI] = row[column];
          }
        }
        return { 'ok': true, 'recordType': 'induced_record', 'value': result };
      },
      'detectionSchema': {},
      'encode': (_input) => {return {};},
      'fieldMap': new Map(Object.entries(mapping)),
      'id': ADAPTER_ID,
      'recordTypes': ['induced_record']
    };
  }

  /**
   * Wraps an existing `AdaptersInterface` to include the induced adapter in
   * `all()` and `byId()`. The `classify()` method delegates unchanged to the
   * inner registry — the induced adapter is never entered into coin-sort detection.
   */
  export class Decorator implements DagServices.AdaptersInterface {
    private readonly inner: DagServices.AdaptersInterface;
    private readonly inducedAdapter: AdapterModule.Type;

    public constructor(inner: DagServices.AdaptersInterface, mapping: Record<string, string>) {
      this.inner = inner;
      this.inducedAdapter = InducedAdapter.create(mapping);
    }

    /** Returns all inner adapters plus the induced adapter at the end. */
    public all(): readonly AdapterModule.Type[] {
      return [...this.inner.all(), this.inducedAdapter];
    }

    /**
     * Returns the induced adapter when `id === 'induced'`;
     * delegates to the inner registry otherwise.
     */
    public byId(args: { 'id': string }): AdapterModule.Type | undefined {
      if (args.id === ADAPTER_ID) {
        return this.inducedAdapter;
      }
      return this.inner.byId(args);
    }

    /** Delegates coin-sort classification to the inner registry unchanged. */
    public classify(args: { 'record': Record<string, unknown> }): {
      'matchedIds': string[];
      'model': string;
      'passCount': number;
    } {
      const result = this.inner.classify(args);
      return result;
    }
  }
}
