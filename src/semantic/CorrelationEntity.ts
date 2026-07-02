/**
 * CorrelationEntity — confidence-scored owl:sameAs / skos:exactMatch assertions.
 *
 * Produces RDF quads (including RDF-star annotation quads) that record
 * correlation assertions between entity IRIs in the identity named graph.
 * Provenance quads are emitted in parallel via ProvenanceEntity.
 *
 * @module
 */

import type { QuadInterface } from '@studnicky/json-tology/interfaces';

import { Compose, Terms } from '@studnicky/json-tology';

import type { FromSchema } from '../schemas/FromSchema.js';

import { LeadographyIris } from '../ontology/LeadographyIris.js';
import { RegistryRef } from '../ontology/RegistryRef.js';
import { CountPrimitive } from '../schemas/CountPrimitive.js';
import { LabelPrimitive } from '../schemas/LabelPrimitive.js';
import { NormalizedScorePrimitive } from '../schemas/NormalizedScorePrimitive.js';
import { ProvenanceEntity } from './ProvenanceEntity.js';

// ---------------------------------------------------------------------------
// Module-private namespace constants
// ---------------------------------------------------------------------------

const OWL_NS = LeadographyIris.OWL;
const SKOS_NS = LeadographyIris.SKOS;
const XSD_NS = LeadographyIris.XSD;
const RDF_NS = LeadographyIris.RDF;

// ---------------------------------------------------------------------------
// Annotated edge descriptors — one per correlation predicate
// ---------------------------------------------------------------------------

/** Admiralty dual-axis annotation set shared by both correlation predicates. */
const CONFIDENCE_ANNOTATIONS = {
  'confidence': { '$ref': NormalizedScorePrimitive.$id },
  'confirmingSourceCount': { '$ref': CountPrimitive.$id },
  'credibility': { '$ref': LabelPrimitive.$id },
  'matchStrategy': { '$ref': LabelPrimitive.$id },
  'reliability': { '$ref': LabelPrimitive.$id }
} as const;

/** owl:sameAs annotated edge — carries full Admiralty dual-axis confidence. */
const SameAsEdge = Compose.annotatedEdge({
  'annotations': CONFIDENCE_ANNOTATIONS,
  'predicate': `${OWL_NS}sameAs`,
  'targetRef': LeadographyIris.correlationAssertionClass
});

/** skos:exactMatch annotated edge — carries full Admiralty dual-axis confidence. */
const ExactMatchEdge = Compose.annotatedEdge({
  'annotations': CONFIDENCE_ANNOTATIONS,
  'predicate': `${SKOS_NS}exactMatch`,
  'targetRef': LeadographyIris.correlationAssertionClass
});

// ---------------------------------------------------------------------------
// CorrelationEntity namespace
// ---------------------------------------------------------------------------

export namespace CorrelationEntity {

  // =========================================================================
  // Schema
  // =========================================================================

  export const Schema = {
    '$id': LeadographyIris.correlationAssertionClass,
    'additionalProperties': false,
    'description': 'A confidence-scored, reversible correlation assertion linking two entity IRIs via owl:sameAs or skos:exactMatch.',
    'equivalentTo': `${OWL_NS}Axiom`,
    'properties': {
      'exactMatch': ExactMatchEdge,
      'sameAs': SameAsEdge
    },
    'type': 'object'
  } as const;

  // =========================================================================
  // Dependency schemas
  // =========================================================================

  export const DEPENDENCY_SCHEMAS = [
    NormalizedScorePrimitive,
    LabelPrimitive,
    CountPrimitive
  ] as const;

  // =========================================================================
  // Schema-derived type and validator
  // =========================================================================

  export type Type = FromSchema<typeof Schema>;

  export const validate = (candidate: unknown): candidate is Type => {
    return RegistryRef.instance?.validate(Schema.$id, candidate).ok ?? false;
  };

  // =========================================================================
  // Named graphs
  // =========================================================================

  /** Named graph for all correlation assertions (owl:sameAs / skos:exactMatch). */
  export const CORRELATION_GRAPH = LeadographyIris.identityGraph;

  /** Named graph for entailed / reasoner-derived triples. */
  export const INFERRED_GRAPH = LeadographyIris.inferredGraph;

  /** Named graph for validation failures and dead-letter items. */
  export const DEADLETTER_GRAPH = LeadographyIris.deadLetterGraph;

  // =========================================================================
  // Supporting types
  // =========================================================================

  type CorrelationPredicateType = 'exactMatch' | 'sameAs';

  type AnnotationKeyType =
    | 'confidence'
    | 'confirmingSourceCount'
    | 'credibility'
    | 'matchStrategy'
    | 'reliability';

  export type AssertArgsType = {
    'confidence': number;
    'confirmingSourceCount': number;
    'credibility': string;
    'generatedAtIso': string;
    'matchStrategy': string;
    'predicate': CorrelationPredicateType;
    'reliability': string;
    'subjectIri': string;
    'targetIri': string;
  };

  export type AssertResultType = {
    'correlationQuads': QuadInterface[];
    'provenanceQuads': QuadInterface[];
  };

  export type UnresolveResultType = {
    'correlationQuads': QuadInterface[];
    'provenanceActivityIri': string;
  };

  // =========================================================================
  // Annotation predicate derivation
  // =========================================================================

  export function annotationPredicate(predicate: CorrelationPredicateType, key: AnnotationKeyType): string {
    const result = `${Schema.$id}/properties/${predicate}#${key}`;
    return result;
  }

  // =========================================================================
  // Activity IRI builder
  // =========================================================================

  export function activityIri(subjectIri: string, targetIri: string): string {
    const encoded = encodeURIComponent(`${subjectIri}~${targetIri}`);
    return `${LeadographyIris.provenanceMergeBase}${encoded}`;
  }

  // =========================================================================
  // assert — main quad builder
  // =========================================================================

  export function assert(args: AssertArgsType): AssertResultType {
    const {
      confidence,
      confirmingSourceCount,
      credibility,
      generatedAtIso,
      matchStrategy,
      predicate,
      reliability,
      subjectIri,
      targetIri
    } = args;

    const correlationQuads = buildCorrelationQuads({
      'confidence': confidence,
      'confirmingSourceCount': confirmingSourceCount,
      'credibility': credibility,
      'matchStrategy': matchStrategy,
      'predicate': predicate,
      'reliability': reliability,
      'subjectIri': subjectIri,
      'targetIri': targetIri
    });

    const provenanceQuads = ProvenanceEntity.activityQuads({
      'activityIri': activityIri(subjectIri, targetIri),
      'activityType': 'correlation',
      'agent': matchStrategy,
      'generatedAtIso': generatedAtIso,
      'subjectIri': subjectIri
    });

    return { 'correlationQuads': correlationQuads, 'provenanceQuads': provenanceQuads };
  }

  // =========================================================================
  // unresolveQuads — retraction helper
  // =========================================================================

  export function unresolveQuads(
    subjectIri: string,
    targetIri: string,
    predicate: CorrelationPredicateType = 'sameAs'
  ): UnresolveResultType {
    const { correlationQuads } = assert({
      'confidence': 0,
      'confirmingSourceCount': 0,
      'credibility': ' ',
      'generatedAtIso': '1970-01-01T00:00:00.000Z',
      'matchStrategy': ' ',
      'predicate': predicate,
      'reliability': ' ',
      'subjectIri': subjectIri,
      'targetIri': targetIri
    });

    return {
      'correlationQuads': correlationQuads,
      'provenanceActivityIri': activityIri(subjectIri, targetIri)
    };
  }

  // =========================================================================
  // buildCorrelationQuads — private helper
  // =========================================================================

  function buildCorrelationQuads(args: {
    readonly 'confidence': number;
    readonly 'confirmingSourceCount': number;
    readonly 'credibility': string;
    readonly 'matchStrategy': string;
    readonly 'predicate': CorrelationPredicateType;
    readonly 'reliability': string;
    readonly 'subjectIri': string;
    readonly 'targetIri': string;
  }): QuadInterface[] {
    const {
      confidence,
      confirmingSourceCount,
      credibility,
      matchStrategy,
      predicate,
      reliability,
      subjectIri,
      targetIri
    } = args;

    const graphTerm = Terms.iri(CORRELATION_GRAPH);
    const subjectTerm = Terms.iri(subjectIri);
    const targetTerm = Terms.iri(targetIri);
    const edgePredicate = predicate === 'sameAs' ? `${OWL_NS}sameAs` : `${SKOS_NS}exactMatch`;
    const edgePredicateTerm = Terms.iri(edgePredicate);

    const typeQuad = Terms.quad(
      subjectTerm,
      Terms.iri(`${RDF_NS}type`),
      Terms.iri(Schema.$id),
      graphTerm
    );

    const baseQuad = Terms.quad(subjectTerm, edgePredicateTerm, targetTerm, graphTerm);
    const tripleTerm = Terms.tripleTerm(subjectTerm, edgePredicateTerm, targetTerm);

    const xsdString = Terms.iri(`${XSD_NS}string`);

    return [
      typeQuad,
      baseQuad,
      Terms.quad(
        tripleTerm,
        Terms.iri(annotationPredicate(predicate, 'confidence')),
        Terms.literal(confidence, { 'datatype': Terms.iri(`${XSD_NS}double`) }),
        graphTerm
      ),
      Terms.quad(
        tripleTerm,
        Terms.iri(annotationPredicate(predicate, 'confirmingSourceCount')),
        Terms.literal(confirmingSourceCount, { 'datatype': Terms.iri(`${XSD_NS}integer`) }),
        graphTerm
      ),
      Terms.quad(
        tripleTerm,
        Terms.iri(annotationPredicate(predicate, 'credibility')),
        Terms.literal(credibility, { 'datatype': xsdString }),
        graphTerm
      ),
      Terms.quad(
        tripleTerm,
        Terms.iri(annotationPredicate(predicate, 'matchStrategy')),
        Terms.literal(matchStrategy, { 'datatype': xsdString }),
        graphTerm
      ),
      Terms.quad(
        tripleTerm,
        Terms.iri(annotationPredicate(predicate, 'reliability')),
        Terms.literal(reliability, { 'datatype': xsdString }),
        graphTerm
      )
    ];
  }
}
