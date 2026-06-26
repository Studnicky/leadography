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
import {
  AccountIdPrimitive,
  CampaignNamePrimitive,
  IdPrimitive,
  PlatformPrimitive,
  StatusPrimitive
} from '../schemas/primitives.js';

export namespace CampaignEntity {

  export const Schema = {
    '$id': LeadographyIris.CampaignClass,
    'additionalProperties': false,
    'description': 'Canonical campaign dimension: an ad-platform campaign object identified by its platform-assigned id, name, and platform.',
    'properties': {
      'accountId': {
        'anyOf': [{ '$ref': AccountIdPrimitive.$id }, { 'type': 'null' }],
        'x-jt-predicate': LeadographyIris.accountIdPred
      },
      'id': {
        '$ref': IdPrimitive.$id,
        'x-jt-predicate': LeadographyIris.campaignIdPred
      },
      'name': {
        '$ref': CampaignNamePrimitive.$id,
        'x-jt-predicate': LeadographyIris.campaignNamePred
      },
      'platform': {
        '$ref': PlatformPrimitive.$id,
        'x-jt-predicate': LeadographyIris.platformPred
      },
      'status': {
        'anyOf': [{ '$ref': StatusPrimitive.$id }, { 'type': 'null' }],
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
