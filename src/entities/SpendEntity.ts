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
import { CampaignNamePrimitive } from '../schemas/CampaignNamePrimitive.js';
import { ClicksPrimitive } from '../schemas/ClicksPrimitive.js';
import { ConversionsPrimitive } from '../schemas/ConversionsPrimitive.js';
import { CurrencyPrimitive } from '../schemas/CurrencyPrimitive.js';
import { DevicePrimitive } from '../schemas/DevicePrimitive.js';
import { ImpressionsPrimitive } from '../schemas/ImpressionsPrimitive.js';
import { PlacementPrimitive } from '../schemas/PlacementPrimitive.js';
import { PublisherPrimitive } from '../schemas/PublisherPrimitive.js';
import { SaleValuePrimitive } from '../schemas/SaleValuePrimitive.js';
import { SpendPrimitive } from '../schemas/SpendPrimitive.js';
import { UrlPrimitive } from '../schemas/UrlPrimitive.js';

const SpendSpecific = {
  'properties': {
    'accountId': {
      'anyOf': [{ '$ref': AccountIdPrimitive.$id }, { 'type': 'null' }],
      'default': null,
      'description': 'Ad account identifier on the platform. Links spend rows to a billing account and enables multi-account aggregation.',
      'x-jt-predicate': LeadographyIris.accountIdPred
    },
    'adId': {
      'anyOf': [{ '$ref': AdIdPrimitive.$id }, { 'type': 'null' }],
      'default': null,
      'description': 'Platform-assigned identifier for the individual ad creative. The most granular reporting dimension below adset.',
      'x-jt-predicate': LeadographyIris.adIdPred
    },
    'adName': {
      'anyOf': [{ '$ref': CampaignNamePrimitive.$id }, { 'type': 'null' }],
      'default': null,
      'description': 'Human-readable name of the ad creative as set in the platform. Useful for creative performance analysis.',
      'x-jt-predicate': LeadographyIris.adNamePred
    },
    'adsetId': {
      'anyOf': [{ '$ref': AdsetIdPrimitive.$id }, { 'type': 'null' }],
      'default': null,
      'description': 'Platform-assigned identifier for the adset (ad group). Groups ads that share targeting, budget, and schedule.',
      'x-jt-predicate': LeadographyIris.adsetIdPred
    },
    'adsetName': {
      'anyOf': [{ '$ref': CampaignNamePrimitive.$id }, { 'type': 'null' }],
      'default': null,
      'description': 'Human-readable name of the adset as set in the platform. Useful for targeting-level performance analysis.',
      'x-jt-predicate': LeadographyIris.adsetNamePred
    },
    'campaignName': {
      'anyOf': [{ '$ref': CampaignNamePrimitive.$id }, { 'type': 'null' }],
      'default': null,
      'description': 'Human-readable name of the campaign as set in the platform. The primary label for campaign-level reporting.',
      'x-jt-predicate': LeadographyIris.campaignNamePred
    },
    'clicks': {
      'anyOf': [{ '$ref': ClicksPrimitive.$id }, { 'type': 'null' }],
      'default': null,
      'description': 'Number of clicks reported by the platform for this row. Divide spend by clicks for CPC; divide by impressions for CTR.',
      'x-jt-predicate': LeadographyIris.clicksPred
    },
    'currency': {
      'anyOf': [{ '$ref': CurrencyPrimitive.$id }, { 'type': 'null' }],
      'default': null,
      'description': 'ISO 4217 currency code for the spend value in this row. Required before converting to a common currency for cross-platform totals.',
      'x-jt-predicate': LeadographyIris.currencyPred
    },
    'device': {
      'anyOf': [{ '$ref': DevicePrimitive.$id }, { 'type': 'null' }],
      'default': null,
      'description': "Device type targeted or reported (e.g. 'mobile', 'desktop'). Key dimension for device-split bid and budget optimisation.",
      'x-jt-predicate': LeadographyIris.devicePred
    },
    'impressions': {
      'anyOf': [{ '$ref': ImpressionsPrimitive.$id }, { 'type': 'null' }],
      'default': null,
      'description': 'Number of ad impressions reported by the platform for this row. Divide spend by impressions (×1000) for CPM.',
      'x-jt-predicate': LeadographyIris.impressionsPred
    },
    'landingPageUrl': {
      'anyOf': [{ '$ref': UrlPrimitive.$id }, { 'type': 'null' }],
      'default': null,
      'description': 'Destination URL users were sent to after clicking this ad. Identifies the landing page variant driving the spend.',
      'equivalentTo': LeadographyIris.schemaUrl,
      'x-jt-predicate': LeadographyIris.landingPageUrlPred
    },
    'placement': {
      'anyOf': [{ '$ref': PlacementPrimitive.$id }, { 'type': 'null' }],
      'default': null,
      'description': "Ad placement within the platform (e.g. 'feed', 'stories', 'search'). Affects CPM and conversion rate benchmarks.",
      'x-jt-predicate': LeadographyIris.placementPred
    },
    'publisher': {
      'anyOf': [{ '$ref': PublisherPrimitive.$id }, { 'type': 'null' }],
      'default': null,
      'description': "Publisher or sub-channel within the platform (e.g. 'facebook', 'instagram'). Enables publisher-level spend attribution.",
      'x-jt-predicate': LeadographyIris.publisherPred
    },
    'reportedConversions': {
      'anyOf': [{ '$ref': ConversionsPrimitive.$id }, { 'type': 'null' }],
      'default': null,
      'description': "Conversion count as reported by the platform's own attribution model. Compare with postback-attributed conversions to measure discrepancy.",
      'x-jt-predicate': LeadographyIris.reportedConversionsPred
    },
    'saleValue': {
      'anyOf': [{ '$ref': SaleValuePrimitive.$id }, { 'type': 'null' }],
      'default': null,
      'description': 'Monetary value of conversions as tracked by the ad platform (e.g. Google Conv. value). Used as the revenue numerator in the ROAS computation for spend_fact buckets.',
      'x-jt-predicate': LeadographyIris.saleValuePred
    },
    'spend': {
      '$ref': SpendPrimitive.$id,
      'description': "Ad spend attributed to this row in the account's currency — the cost side of every efficiency metric.",
      'x-jt-predicate': LeadographyIris.spendPred
    }
  },
  'required': ['spend'],
  'type': 'object'
} as const;

export namespace SpendEntity {

  export const Schema = {
    '$id': LeadographyIris.SpendClass,
    'allOf': [SourceBlock, TemporalBlock, GeoBlock, GeoPointBlock, IdentityBlock, SpendSpecific],
    'description': 'A spend_fact — one row of ad-platform-reported cost and delivery metrics for a campaign, adset, or ad in a geo and time window.'
  } as const;

  export type Type = FromSchema<typeof Schema>;

  export const validate = (candidate: unknown): candidate is Type => {
    return RegistryRef.instance?.validate(Schema.$id, candidate).ok ?? false;
  };

}
