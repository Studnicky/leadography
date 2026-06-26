/**
 * RDF triple and quad-pattern shapes for the graph store.
 *
 * @module
 */

import type { NamedNode, Quad_Object, Quad_Predicate, Quad_Subject } from '@rdfjs/types';

export type QuadPatternType = {
  'graph'?: NamedNode | null
  'object'?: Quad_Object
  'predicate'?: Quad_Predicate
  'subject'?: Quad_Subject
};

export type RdfTripleType = {
  'graph'?: NamedNode
  'object': Quad_Object
  'predicate': Quad_Predicate
  'subject': Quad_Subject
};
