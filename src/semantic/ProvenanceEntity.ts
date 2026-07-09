/**
 * ProvenanceEntity — PROV-O Activity writer for the Leadography engine.
 *
 * Produces RDF quads that record engine state-changing events as prov:Activity
 * nodes in the provenance named graph. The IRI for each activity is derived
 * deterministically from the activity type and subject IRI via FNV-1a 64-bit
 * hash (browser-safe; no Node.js crypto dependency).
 *
 * @module
 */

import type { QuadInterface } from '@studnicky/json-tology/interfaces';

import { Terms } from '@studnicky/json-tology';

import type { FromSchema } from '../schemas/FromSchema.js';

import { IriMint } from '../graph/IriMint.js';
import { LeadographyIris } from '../ontology/LeadographyIris.js';
import { RegistryRef } from '../ontology/RegistryRef.js';
import { IriPrimitive } from '../schemas/IriPrimitive.js';
import { LabelPrimitive } from '../schemas/LabelPrimitive.js';

// ---------------------------------------------------------------------------
// Module-private namespace constants
// ---------------------------------------------------------------------------

const PROV_NS = 'http://www.w3.org/ns/prov#';

// ---------------------------------------------------------------------------
// Module-private dispatch map for XSD datatype IRIs (replaces switch)
// ---------------------------------------------------------------------------

type AnnotationDatatypeType = ProvenanceEntity.AnnotationDatatypeType;

const XSD_DATATYPE_IRI: Readonly<Record<AnnotationDatatypeType, string>> = {
  'dateTime': `${LeadographyIris.XSD}dateTime`,
  'double': `${LeadographyIris.XSD}double`,
  'integer': `${LeadographyIris.XSD}integer`,
  'string': `${LeadographyIris.XSD}string`
};

function xsdDatatypeIri(datatype: AnnotationDatatypeType): string {
  const result = XSD_DATATYPE_IRI[datatype];
  return result;
}

// ---------------------------------------------------------------------------
// ProvenanceEntity namespace
// ---------------------------------------------------------------------------

export namespace ProvenanceEntity {

  // =========================================================================
  // Schema
  // =========================================================================

  export const Schema = {
    '$id': LeadographyIris.provenanceActivityClass,
    'additionalProperties': false,
    'description': 'A PROV-O Activity recording an engine state-changing event.',
    'equivalentTo': `${PROV_NS}Activity`,
    'properties': {
      'activityType': {
        '$ref': LabelPrimitive.$id,
        'description': 'Type of activity.',
        'equivalentTo': `${LeadographyIris.provenanceActivityClass}/properties/activityType`
      },
      'generatedAtTime': {
        'description': 'Activity timestamp (ISO 8601 date-time).',
        'equivalentTo': `${PROV_NS}generatedAtTime`,
        'format': 'date-time',
        'type': 'string'
      },
      'wasAttributedTo': {
        '$ref': LabelPrimitive.$id,
        'description': 'Agent or strategy that performed the activity.',
        'equivalentTo': `${PROV_NS}wasAttributedTo`
      },
      'wasGeneratedBy': {
        '$ref': IriPrimitive.$id,
        'description': 'Target entity IRI affected by the activity.',
        'equivalentTo': `${PROV_NS}wasGeneratedBy`
      }
    },
    'required': ['activityType', 'generatedAtTime', 'wasAttributedTo', 'wasGeneratedBy'],
    'type': 'object'
  } as const;

  // =========================================================================
  // Dependency schemas
  // =========================================================================

  export const DEPENDENCY_SCHEMAS = [
    IriPrimitive,
    LabelPrimitive
  ] as const;

  // =========================================================================
  // Schema-derived type and validator
  // =========================================================================

  export type Type = FromSchema<typeof Schema>;

  export const validate = (candidate: unknown): candidate is Type => {
    return RegistryRef.instance?.validate(Schema.$id, candidate).ok ?? false;
  };

  // =========================================================================
  // Named graph
  // =========================================================================

  /** Named graph for PROV-O activity records. */
  export const PROVENANCE_GRAPH = LeadographyIris.provenanceGraph;

  // =========================================================================
  // Provenance IRI builder
  // =========================================================================

  /**
   * Derives a deterministic activity IRI from the activity type and seed parts.
   * Uses FNV-1a 64-bit hash (browser-safe; no Node.js crypto) via `IriMint`.
   */
  export class ActivityIri {
    private constructor() { /* static-only */ }
    static from(activityType: string, ...seedParts: readonly string[]): string {
      const result = IriMint.forActivityWithBase({
        'base': LeadographyIris.provenanceActivityBase,
        'seedParts': [activityType, ...seedParts]
      });
      return result;
    }
  }

  // =========================================================================
  // Supporting types
  // =========================================================================

  export type AnnotationDatatypeType = 'dateTime' | 'double' | 'integer' | 'string';

  export type ActivityQuadsInputType = {
    'activityIri'?: string | undefined;
    'activityType': string;
    'agent': string;
    'annotations'?: Readonly<Record<string, {
      'datatype': AnnotationDatatypeType;
      'value': number | string;
    }>> | undefined;
    'generatedAtIso': string;
    'subjectIri': string;
  };

  // =========================================================================
  // Predicate helpers
  // =========================================================================

  export function activityTypePredicate(): string {
    const result = `${Schema.$id}/properties/activityType`;
    return result;
  }

  export function annotationPredicate(name: string): string {
    const result = `${Schema.$id}/properties/annotations#${name}`;
    return result;
  }

  // =========================================================================
  // activityQuads — main quad builder
  // =========================================================================

  export function activityQuads(input: ActivityQuadsInputType): QuadInterface[] {
    const {
      activityType,
      agent,
      annotations,
      generatedAtIso,
      subjectIri
    } = input;

    const resolvedActivityIri = input.activityIri ?? ActivityIri.from(activityType, subjectIri);

    const graphTerm = Terms.iri(PROVENANCE_GRAPH);
    const activityTerm = Terms.iri(resolvedActivityIri);
    const xsdString = Terms.iri(`${LeadographyIris.XSD}string`);
    const xsdDateTime = Terms.iri(`${LeadographyIris.XSD}dateTime`);

    const quads: QuadInterface[] = [
      Terms.quad(activityTerm, Terms.iri(`${LeadographyIris.RDF}type`), Terms.iri(`${PROV_NS}Activity`), graphTerm),
      Terms.quad(activityTerm, Terms.iri(activityTypePredicate()), Terms.literal(activityType, { 'datatype': xsdString }), graphTerm),
      Terms.quad(activityTerm, Terms.iri(`${PROV_NS}wasGeneratedBy`), Terms.iri(subjectIri), graphTerm),
      Terms.quad(activityTerm, Terms.iri(`${PROV_NS}wasAttributedTo`), Terms.literal(agent, { 'datatype': xsdString }), graphTerm),
      Terms.quad(activityTerm, Terms.iri(`${PROV_NS}generatedAtTime`), Terms.literal(generatedAtIso, { 'datatype': xsdDateTime }), graphTerm)
    ];

    if (annotations !== undefined) {
      const entries = Object.entries(annotations);
      const entriesLen = entries.length;
      for (let entryIdx = 0; entryIdx < entriesLen; entryIdx += 1) {
        const pair = entries[entryIdx];
        if (pair === undefined) {
          continue;
        }
        const [name, entry] = pair;
        quads.push(Terms.quad(
          activityTerm,
          Terms.iri(annotationPredicate(name)),
          Terms.literal(entry.value, { 'datatype': Terms.iri(xsdDatatypeIri(entry.datatype)) }),
          graphTerm
        ));
      }
    }

    return quads;
  }
}
