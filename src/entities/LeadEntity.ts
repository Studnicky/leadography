/**
 * LeadEntity — canonical lead_fact composed schema.
 *
 * Schema assembles the five shared blocks plus lead-specific properties via
 * an inline `allOf` literal. Blocks are the single source of truth for all
 * cross-entity fields (REQ-SCHEMA-2).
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
  PhonePrimitive,
  StatusPrimitive,
  UrlPrimitive
} from '../schemas/primitives.js';

const LeadSpecific = {
  'properties': {
    'crmStatus': {
      'anyOf': [{ '$ref': LifecycleStagePrimitive.$id }, { 'type': 'null' }],
      'x-jt-predicate': LeadographyIris.crmStatusPred
    },
    'duplicateFlag': {
      'anyOf': [{ '$ref': BooleanFlagPrimitive.$id }, { 'type': 'null' }],
      'x-jt-predicate': LeadographyIris.duplicateFlagPred
    },
    'email': {
      'anyOf': [{ '$ref': EmailPrimitive.$id }, { 'type': 'null' }],
      'equivalentTo': LeadographyIris.schemaEmail,
      'x-jt-predicate': LeadographyIris.emailPred
    },
    'emailValid': {
      'anyOf': [{ '$ref': BooleanFlagPrimitive.$id }, { 'type': 'null' }],
      'x-jt-predicate': LeadographyIris.emailValidPred
    },
    'landingPageUrl': {
      'anyOf': [{ '$ref': UrlPrimitive.$id }, { 'type': 'null' }],
      'equivalentTo': LeadographyIris.schemaUrl,
      'x-jt-predicate': LeadographyIris.landingPageUrlPred
    },
    'phone': {
      'anyOf': [{ '$ref': PhonePrimitive.$id }, { 'type': 'null' }],
      'equivalentTo': LeadographyIris.schemaTelephone,
      'x-jt-predicate': LeadographyIris.phonePred
    },
    'phoneValid': {
      'anyOf': [{ '$ref': BooleanFlagPrimitive.$id }, { 'type': 'null' }],
      'x-jt-predicate': LeadographyIris.phoneValidPred
    },
    'qualityStatus': {
      'anyOf': [{ '$ref': StatusPrimitive.$id }, { 'type': 'null' }],
      'x-jt-predicate': LeadographyIris.qualityStatusPred
    },
    'status': {
      'anyOf': [{ '$ref': StatusPrimitive.$id }, { 'type': 'null' }],
      'x-jt-predicate': LeadographyIris.statusPred
    }
  },
  'type': 'object'
} as const;

export namespace LeadEntity {

  export const Schema = {
    '$id': LeadographyIris.LeadClass,
    'allOf': [SourceBlock, TemporalBlock, GeoBlock, GeoPointBlock, IdentityBlock, LeadSpecific]
  } as const;

  export type Type = FromSchema<typeof Schema>;

  export const validate = (candidate: unknown): candidate is Type => {
    return RegistryRef.instance?.validate(Schema.$id, candidate).ok ?? false;
  };

}
