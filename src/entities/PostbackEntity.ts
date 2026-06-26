/**
 * PostbackEntity — canonical postback_fact composed schema.
 *
 * Schema assembles the five shared blocks plus postback-specific properties
 * via an inline `allOf` literal. Blocks are the single source of truth for
 * all cross-entity fields (REQ-SCHEMA-2).
 *
 * `payout` is required (identity-bearing minimum for a postback record);
 * all other monetization and outcome fields are nullable.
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
  AffiliateIdPrimitive,
  ConversionIdPrimitive,
  CurrencyPrimitive,
  EventNamePrimitive,
  MarginPrimitive,
  PayoutPrimitive,
  RevenuePrimitive,
  StatusPrimitive,
  TimestampPrimitive
} from '../schemas/primitives.js';

const PostbackSpecific = {
  'properties': {
    'affiliateId': {
      'anyOf': [{ '$ref': AffiliateIdPrimitive.$id }, { 'type': 'null' }],
      'x-jt-predicate': LeadographyIris.affiliateIdPred
    },
    'approvedAt': {
      'anyOf': [{ '$ref': TimestampPrimitive.$id }, { 'type': 'null' }],
      'x-jt-predicate': LeadographyIris.approvedAtPred
    },
    'conversionId': {
      'anyOf': [{ '$ref': ConversionIdPrimitive.$id }, { 'type': 'null' }],
      'x-jt-predicate': LeadographyIris.conversionIdPred
    },
    'currency': {
      'anyOf': [{ '$ref': CurrencyPrimitive.$id }, { 'type': 'null' }],
      'x-jt-predicate': LeadographyIris.currencyPred
    },
    'eventName': {
      'anyOf': [{ '$ref': EventNamePrimitive.$id }, { 'type': 'null' }],
      'x-jt-predicate': LeadographyIris.eventNamePred
    },
    'margin': {
      'anyOf': [{ '$ref': MarginPrimitive.$id }, { 'type': 'null' }],
      'x-jt-predicate': LeadographyIris.marginPred
    },
    'payout': {
      '$ref': PayoutPrimitive.$id,
      'x-jt-predicate': LeadographyIris.payoutPred
    },
    'rejectedAt': {
      'anyOf': [{ '$ref': TimestampPrimitive.$id }, { 'type': 'null' }],
      'x-jt-predicate': LeadographyIris.rejectedAtPred
    },
    'revenue': {
      'anyOf': [{ '$ref': RevenuePrimitive.$id }, { 'type': 'null' }],
      'x-jt-predicate': LeadographyIris.revenuePred
    },
    'status': {
      'anyOf': [{ '$ref': StatusPrimitive.$id }, { 'type': 'null' }],
      'x-jt-predicate': LeadographyIris.statusPred
    }
  },
  'required': ['payout'],
  'type': 'object'
} as const;

export namespace PostbackEntity {

  export const Schema = {
    '$id': LeadographyIris.PostbackClass,
    'allOf': [SourceBlock, TemporalBlock, GeoBlock, GeoPointBlock, IdentityBlock, PostbackSpecific]
  } as const;

  export type Type = FromSchema<typeof Schema>;

  export const validate = (candidate: unknown): candidate is Type => {
    return RegistryRef.instance?.validate(Schema.$id, candidate).ok ?? false;
  };

}
