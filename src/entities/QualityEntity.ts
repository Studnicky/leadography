/**
 * QualityEntity — canonical quality_fact composed schema.
 *
 * Schema assembles the five shared blocks plus quality-specific properties
 * via an inline `allOf` literal. Blocks are the single source of truth for
 * all cross-entity fields (REQ-SCHEMA-2).
 *
 * Quality facts carry downstream engagement signals from CRMs and ESPs:
 * contact validity, lifecycle stage, unsubscribe/complaint flags, and
 * sale/refund values.
 *
 * @module
 */

import type { FromSchema } from '../schemas/FromSchema.js';

import { LeadographyIris } from '../ontology/LeadographyIris.js';
import { RegistryRef } from '../ontology/RegistryRef.js';
import {
  GeoBlock,
  GeoPointBlock,
  IdentityBlock,
  SourceBlock,
  TemporalBlock
} from '../schemas/blocks.js';
import {
  BooleanFlagPrimitive,
  EmailPrimitive,
  LifecycleStagePrimitive,
  NotesPrimitive,
  PhonePrimitive,
  RefundValuePrimitive,
  SaleValuePrimitive,
  StatusPrimitive
} from '../schemas/primitives.js';

const QualitySpecific = {
  'properties': {
    'complaint': {
      'anyOf': [{ '$ref': BooleanFlagPrimitive.$id }, { 'type': 'null' }],
      'x-jt-predicate': LeadographyIris.complaintPred
    },
    'email': {
      'anyOf': [{ '$ref': EmailPrimitive.$id }, { 'type': 'null' }],
      'equivalentTo': LeadographyIris.schemaEmail,
      'x-jt-predicate': LeadographyIris.emailPred
    },
    'lifecycleStage': {
      'anyOf': [{ '$ref': LifecycleStagePrimitive.$id }, { 'type': 'null' }],
      'x-jt-predicate': LeadographyIris.lifecycleStagePred
    },
    'notes': {
      'anyOf': [{ '$ref': NotesPrimitive.$id }, { 'type': 'null' }],
      'x-jt-predicate': LeadographyIris.notesPred
    },
    'phone': {
      'anyOf': [{ '$ref': PhonePrimitive.$id }, { 'type': 'null' }],
      'equivalentTo': LeadographyIris.schemaTelephone,
      'x-jt-predicate': LeadographyIris.phonePred
    },
    'refundValue': {
      'anyOf': [{ '$ref': RefundValuePrimitive.$id }, { 'type': 'null' }],
      'x-jt-predicate': LeadographyIris.refundValuePred
    },
    'saleValue': {
      'anyOf': [{ '$ref': SaleValuePrimitive.$id }, { 'type': 'null' }],
      'x-jt-predicate': LeadographyIris.saleValuePred
    },
    'status': {
      'anyOf': [{ '$ref': StatusPrimitive.$id }, { 'type': 'null' }],
      'x-jt-predicate': LeadographyIris.statusPred
    },
    'unsubscribe': {
      'anyOf': [{ '$ref': BooleanFlagPrimitive.$id }, { 'type': 'null' }],
      'x-jt-predicate': LeadographyIris.unsubscribePred
    }
  },
  'type': 'object'
} as const;

export namespace QualityEntity {

  export const Schema = {
    '$id': LeadographyIris.QualityClass,
    'allOf': [SourceBlock, TemporalBlock, GeoBlock, GeoPointBlock, IdentityBlock, QualitySpecific]
  } as const;

  export type Type = FromSchema<typeof Schema>;

  export const validate = (candidate: unknown): candidate is Type => {
    return RegistryRef.instance?.validate(Schema.$id, candidate).ok ?? false;
  };

}
