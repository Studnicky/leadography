/**
 * SpendEntity — canonical spend_fact composed schema.
 *
 * Schema assembles the five shared blocks plus spend-specific properties via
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
  AccountIdPrimitive,
  AdIdPrimitive,
  AdsetIdPrimitive,
  CampaignNamePrimitive,
  ClicksPrimitive,
  ConversionsPrimitive,
  CurrencyPrimitive,
  DevicePrimitive,
  ImpressionsPrimitive,
  PlacementPrimitive,
  PublisherPrimitive,
  SpendPrimitive,
  UrlPrimitive
} from '../schemas/primitives.js';

const SpendSpecific = {
  'properties': {
    'accountId': {
      'anyOf': [{ '$ref': AccountIdPrimitive.$id }, { 'type': 'null' }],
      'x-jt-predicate': LeadographyIris.accountIdPred
    },
    'adId': {
      'anyOf': [{ '$ref': AdIdPrimitive.$id }, { 'type': 'null' }],
      'x-jt-predicate': LeadographyIris.adIdPred
    },
    'adName': {
      'anyOf': [{ '$ref': CampaignNamePrimitive.$id }, { 'type': 'null' }],
      'x-jt-predicate': LeadographyIris.adNamePred
    },
    'adsetId': {
      'anyOf': [{ '$ref': AdsetIdPrimitive.$id }, { 'type': 'null' }],
      'x-jt-predicate': LeadographyIris.adsetIdPred
    },
    'adsetName': {
      'anyOf': [{ '$ref': CampaignNamePrimitive.$id }, { 'type': 'null' }],
      'x-jt-predicate': LeadographyIris.adsetNamePred
    },
    'campaignName': {
      'anyOf': [{ '$ref': CampaignNamePrimitive.$id }, { 'type': 'null' }],
      'x-jt-predicate': LeadographyIris.campaignNamePred
    },
    'clicks': {
      'anyOf': [{ '$ref': ClicksPrimitive.$id }, { 'type': 'null' }],
      'x-jt-predicate': LeadographyIris.clicksPred
    },
    'currency': {
      'anyOf': [{ '$ref': CurrencyPrimitive.$id }, { 'type': 'null' }],
      'x-jt-predicate': LeadographyIris.currencyPred
    },
    'device': {
      'anyOf': [{ '$ref': DevicePrimitive.$id }, { 'type': 'null' }],
      'x-jt-predicate': LeadographyIris.devicePred
    },
    'impressions': {
      'anyOf': [{ '$ref': ImpressionsPrimitive.$id }, { 'type': 'null' }],
      'x-jt-predicate': LeadographyIris.impressionsPred
    },
    'landingPageUrl': {
      'anyOf': [{ '$ref': UrlPrimitive.$id }, { 'type': 'null' }],
      'equivalentTo': LeadographyIris.schemaUrl,
      'x-jt-predicate': LeadographyIris.landingPageUrlPred
    },
    'placement': {
      'anyOf': [{ '$ref': PlacementPrimitive.$id }, { 'type': 'null' }],
      'x-jt-predicate': LeadographyIris.placementPred
    },
    'publisher': {
      'anyOf': [{ '$ref': PublisherPrimitive.$id }, { 'type': 'null' }],
      'x-jt-predicate': LeadographyIris.publisherPred
    },
    'reportedConversions': {
      'anyOf': [{ '$ref': ConversionsPrimitive.$id }, { 'type': 'null' }],
      'x-jt-predicate': LeadographyIris.reportedConversionsPred
    },
    'spend': {
      '$ref': SpendPrimitive.$id,
      'x-jt-predicate': LeadographyIris.spendPred
    }
  },
  'required': ['spend'],
  'type': 'object'
} as const;

export namespace SpendEntity {

  export const Schema = {
    '$id': LeadographyIris.SpendClass,
    'allOf': [SourceBlock, TemporalBlock, GeoBlock, GeoPointBlock, IdentityBlock, SpendSpecific]
  } as const;

  export type Type = FromSchema<typeof Schema>;

  export const validate = (candidate: unknown): candidate is Type => {
    return RegistryRef.instance?.validate(Schema.$id, candidate).ok ?? false;
  };

}
