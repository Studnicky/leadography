import type { ModelPointMetaType } from '../../interfaces/ModelPointMetaType.js';

/**
 * GraphViewCache — module-level cache for the graph explorer's LOGICAL view
 * state, surviving unmount so switching Map → Graph → Map restores which
 * individual records were expanded and what was selected, instead of
 * starting from zero (F-T-6 step 4).
 *
 * HARD DESIGN CONSTRAINT: caches only the SET OF ENTITY IRIS that were
 * expanded (plus whether the initial full-graph load already ran and which
 * IRI was selected), never a snapshot of the actual node/edge payload data.
 * Rehydration re-queries `GraphQuery` for those same IRIs against the
 * CURRENT graph store — an IRI removed by `CLEAR` simply returns nothing on
 * re-query (self-correcting), and data added by `AGGREGATE_DELTA` is
 * naturally visible the next time an IRI's neighborhood is re-expanded. This
 * is what lets the graph skip the map's explicit invalidation-on-data-change
 * logic (`StageViewCache`) — caching payloads instead of IRIs would require
 * the same explicit invalidation, and must never be done.
 *
 * @module
 */
export class GraphViewCache {
  private static _expandedIris: readonly string[] = [];
  private static _fullGraphLoaded = false;
  private static _selectedIri: string | null = null;

  /** Persists which IRIs were expanded, whether the full-graph load ran, and the current selection. */
  static save(expandedIris: ReadonlySet<string>, fullGraphLoaded: boolean, selected: ModelPointMetaType | null): void {
    GraphViewCache._expandedIris = [...expandedIris];
    GraphViewCache._fullGraphLoaded = fullGraphLoaded;
    GraphViewCache._selectedIri = selected?.iri ?? null;
  }

  /** The cached IRI set + full-load flag + selection key to rehydrate against the current store. */
  static restore(): { 'expandedIris': readonly string[]; 'fullGraphLoaded': boolean; 'selectedIri': string | null } {
    return {
      'expandedIris': GraphViewCache._expandedIris,
      'fullGraphLoaded': GraphViewCache._fullGraphLoaded,
      'selectedIri': GraphViewCache._selectedIri
    };
  }

  /** Drops everything cached — the next restore() starts from an empty graph. Not required for correctness (see class doc), just tidiness on a real CLEAR. */
  static invalidate(): void {
    GraphViewCache._expandedIris = [];
    GraphViewCache._fullGraphLoaded = false;
    GraphViewCache._selectedIri = null;
  }
}
