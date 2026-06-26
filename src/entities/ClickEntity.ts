/**
 * ClickEntity — canonical click_fact composed schema.
 *
 * Schema assembles the five shared blocks plus click-specific properties via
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
  DevicePrimitive,
  IpAddressPrimitive,
  UrlPrimitive,
  UserAgentPrimitive
} from '../schemas/primitives.js';

const ClickSpecific = {
  'properties': {
    'accountId': {
      'anyOf': [{ '$ref': AccountIdPrimitive.$id }, { 'type': 'null' }],
      'x-jt-predicate': LeadographyIris.accountIdPred
    },
    'adId': {
      'anyOf': [{ '$ref': AdIdPrimitive.$id }, { 'type': 'null' }],
      'x-jt-predicate': LeadographyIris.adIdPred
    },
    'adsetId': {
      'anyOf': [{ '$ref': AdsetIdPrimitive.$id }, { 'type': 'null' }],
      'x-jt-predicate': LeadographyIris.adsetIdPred
    },
    'device': {
      'anyOf': [{ '$ref': DevicePrimitive.$id }, { 'type': 'null' }],
      'x-jt-predicate': LeadographyIris.devicePred
    },
    'ip': {
      'anyOf': [{ '$ref': IpAddressPrimitive.$id }, { 'type': 'null' }],
      'x-jt-predicate': LeadographyIris.ipPred
    },
    'landingPageUrl': {
      'anyOf': [{ '$ref': UrlPrimitive.$id }, { 'type': 'null' }],
      'equivalentTo': LeadographyIris.schemaUrl,
      'x-jt-predicate': LeadographyIris.landingPageUrlPred
    },
    'userAgent': {
      'anyOf': [{ '$ref': UserAgentPrimitive.$id }, { 'type': 'null' }],
      'x-jt-predicate': LeadographyIris.userAgentPred
    }
  },
  'type': 'object'
} as const;

export namespace ClickEntity {

  export const Schema = {
    '$id': LeadographyIris.ClickClass,
    'allOf': [SourceBlock, TemporalBlock, GeoBlock, GeoPointBlock, IdentityBlock, ClickSpecific]
  } as const;

  export type Type = FromSchema<typeof Schema>;

  export const validate = (candidate: unknown): candidate is Type => {
    return RegistryRef.instance?.validate(Schema.$id, candidate).ok ?? false;
  };

}
