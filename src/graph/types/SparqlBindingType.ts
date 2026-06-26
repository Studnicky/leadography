/**
 * Canonical SPARQL binding value shapes for the graph store.
 *
 * Inlined from the SPARQL binding contract — no external package dependency.
 *
 * @module
 */

export type BindingValueType = {
  'datatype'?: string
  'language'?: string
  'type': string
  'value': string
};

export type SparqlBindingType = {
  'bindings': Record<string, BindingValueType>
};
