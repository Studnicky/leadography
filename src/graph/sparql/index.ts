/**
 * leadography SPARQL builder — public surface.
 *
 * `SparqlTerm`  — validated term constructors (IRI, literal, variable, filter
 *                 expressions). All user-controlled values must enter through
 *                 `SparqlTerm.lit`; the builder escapes them at serialization.
 *
 * `SparqlBuilder` — SELECT query serializer. Consumes `SparqlTerm` nodes and
 *                   emits injection-proof SPARQL strings suitable for
 *                   `TieredGraphStore.sparqlSelect`.
 *
 * @module
 */

export { SparqlBuilder } from './SparqlBuilder.js';
export { SparqlTerm } from './SparqlTerm.js';
