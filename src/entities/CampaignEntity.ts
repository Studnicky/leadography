/**
 * CampaignEntity — canonical campaign dimension schema.
 *
 * A dimension entity (not a fact): has no temporal/source/geo blocks since
 * it describes a stable ad-platform object rather than an event. Required
 * fields (`id`, `name`, `platform`) form the stable identity hash.
 *
 * @module
 */

import type { FromSchema } from '../schemas/FromSchema.js';

import { LeadographyIris } from '../ontology/LeadographyIris.js';
import { RegistryRef } from '../ontology/RegistryRef.js';
import { AccountIdPrimitive } from '../schemas/AccountIdPrimitive.js';
import { CampaignNamePrimitive } from '../schemas/CampaignNamePrimitive.js';
import { IdPrimitive } from '../schemas/IdPrimitive.js';
import { PlatformPrimitive } from '../schemas/PlatformPrimitive.js';
import { StatusPrimitive } from '../schemas/StatusPrimitive.js';

export namespace CampaignEntity {

  export const Schema = {
    '$id': LeadographyIris.CampaignClass,
    'additionalProperties': false,
    'description': 'Canonical campaign dimension: an ad-platform campaign object identified by its platform-assigned id, name, and platform.',
    'properties': {
      'accountId': {
        'anyOf': [{ '$ref': AccountIdPrimitive.$id }, { 'type': 'null' }],
        'default': null,
        'description': 'Ad account that owns this campaign on the platform. Enables multi-account and cross-account campaign aggregation.',
        'x-jt-predicate': LeadographyIris.accountIdPred
      },
      'id': {
        '$ref': IdPrimitive.$id,
        'description': 'Platform-assigned unique identifier for this campaign. The primary join key to spend_fact and click_fact records.',
        'x-jt-predicate': LeadographyIris.campaignIdPred
      },
      'name': {
        '$ref': CampaignNamePrimitive.$id,
        'description': 'Human-readable campaign name as set in the platform. The primary label in campaign-level performance reporting.',
        'x-jt-predicate': LeadographyIris.campaignNamePred
      },
      'platform': {
        '$ref': PlatformPrimitive.$id,
        'description': "Ad platform that hosts this campaign (e.g. 'facebook', 'google', 'tiktok'). Required for cross-platform dimension joins.",
        'x-jt-predicate': LeadographyIris.platformPred
      },
      'status': {
        'anyOf': [{ '$ref': StatusPrimitive.$id }, { 'type': 'null' }],
        'default': null,
        'description': "Current activation state of the campaign on the platform (e.g. 'active', 'paused', 'archived'). Filters active vs. historical campaigns.",
        'x-jt-predicate': LeadographyIris.statusPred
      }
    },
    'required': ['id', 'name', 'platform'],
    'title': 'Campaign',
    'type': 'object'
  } as const;

  export type Type = FromSchema<typeof Schema>;

  export const validate = (candidate: unknown): candidate is Type => {
    return RegistryRef.instance?.validate(Schema.$id, candidate).ok ?? false;
  };

}
