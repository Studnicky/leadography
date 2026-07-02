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
import { AccountIdPrimitive } from '../schemas/AccountIdPrimitive.js';
import { AdIdPrimitive } from '../schemas/AdIdPrimitive.js';
import { AdsetIdPrimitive } from '../schemas/AdsetIdPrimitive.js';
import {
  GeoBlock,
  GeoPointBlock,
  IdentityBlock,
  SourceBlock,
  TemporalBlock
} from '../schemas/blocks.js';
import { DevicePrimitive } from '../schemas/DevicePrimitive.js';
import { IpAddressPrimitive } from '../schemas/IpAddressPrimitive.js';
import { UrlPrimitive } from '../schemas/UrlPrimitive.js';
import { UserAgentPrimitive } from '../schemas/UserAgentPrimitive.js';

const ClickSpecific = {
  'properties': {
    'accountId': {
      'anyOf': [{ '$ref': AccountIdPrimitive.$id }, { 'type': 'null' }],
      'default': null,
      'description': 'Ad account that served the ad generating this click. Links click events to the spend account for attribution.',
      'x-jt-predicate': LeadographyIris.accountIdPred
    },
    'adId': {
      'anyOf': [{ '$ref': AdIdPrimitive.$id }, { 'type': 'null' }],
      'default': null,
      'description': 'Platform-assigned ad identifier for the clicked creative. Enables creative-level click analytics.',
      'x-jt-predicate': LeadographyIris.adIdPred
    },
    'adsetId': {
      'anyOf': [{ '$ref': AdsetIdPrimitive.$id }, { 'type': 'null' }],
      'default': null,
      'description': 'Platform-assigned adset identifier. Enables targeting-group-level click-through analysis.',
      'x-jt-predicate': LeadographyIris.adsetIdPred
    },
    'device': {
      'anyOf': [{ '$ref': DevicePrimitive.$id }, { 'type': 'null' }],
      'default': null,
      'description': "Device type of the user who clicked (e.g. 'mobile', 'desktop'). Key for device-split conversion rate analysis.",
      'x-jt-predicate': LeadographyIris.devicePred
    },
    'ip': {
      'anyOf': [{ '$ref': IpAddressPrimitive.$id }, { 'type': 'null' }],
      'default': null,
      'description': 'IP address of the clicking user at the moment of the click. Used for geo enrichment, fraud screening, and deduplication.',
      'x-jt-predicate': LeadographyIris.ipPred
    },
    'landingPageUrl': {
      'anyOf': [{ '$ref': UrlPrimitive.$id }, { 'type': 'null' }],
      'default': null,
      'description': 'URL the user landed on after the click. Identifies the landing page variant receiving this traffic.',
      'equivalentTo': LeadographyIris.schemaUrl,
      'x-jt-predicate': LeadographyIris.landingPageUrlPred
    },
    'userAgent': {
      'anyOf': [{ '$ref': UserAgentPrimitive.$id }, { 'type': 'null' }],
      'default': null,
      'description': 'Browser user-agent string from the click request. Used for device detection and bot/fraud filtering.',
      'x-jt-predicate': LeadographyIris.userAgentPred
    }
  },
  'type': 'object'
} as const;

export namespace ClickEntity {

  export const Schema = {
    '$id': LeadographyIris.ClickClass,
    'allOf': [SourceBlock, TemporalBlock, GeoBlock, GeoPointBlock, IdentityBlock, ClickSpecific],
    'description': 'A click_fact — a single ad click event captured server-side or via pixel, carrying device, IP, and URL context for attribution.'
  } as const;

  export type Type = FromSchema<typeof Schema>;

  export const validate = (candidate: unknown): candidate is Type => {
    return RegistryRef.instance?.validate(Schema.$id, candidate).ok ?? false;
  };

}
