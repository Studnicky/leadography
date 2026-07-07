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
import { AffiliateIdPrimitive } from '../schemas/AffiliateIdPrimitive.js';
import {
  GeoBlock,
  GeoPointBlock,
  IdentityBlock,
  SourceBlock,
  TemporalBlock
} from '../schemas/blocks.js';
import { ConversionIdPrimitive } from '../schemas/ConversionIdPrimitive.js';
import { CurrencyPrimitive } from '../schemas/CurrencyPrimitive.js';
import { DevicePrimitive } from '../schemas/DevicePrimitive.js';
import { EpochMsPrimitive } from '../schemas/EpochMsPrimitive.js';
import { EventNamePrimitive } from '../schemas/EventNamePrimitive.js';
import { MarginPrimitive } from '../schemas/MarginPrimitive.js';
import { PayoutPrimitive } from '../schemas/PayoutPrimitive.js';
import { RevenuePrimitive } from '../schemas/RevenuePrimitive.js';
import { StatusPrimitive } from '../schemas/StatusPrimitive.js';
import { TimestampPrimitive } from '../schemas/TimestampPrimitive.js';

const PostbackSpecific = {
  'properties': {
    'affiliateId': {
      'anyOf': [{ '$ref': AffiliateIdPrimitive.$id }, { 'type': 'null' }],
      'default': null,
      'description': 'Identifier of the affiliate or traffic partner who drove the conversion. Required for affiliate payout reconciliation.',
      'x-jt-predicate': LeadographyIris.affiliateIdPred
    },
    'approvedAt': {
      'anyOf': [{ '$ref': TimestampPrimitive.$id }, { 'type': 'null' }],
      'default': null,
      'description': 'Timestamp when the conversion was approved by the advertiser or network. Marks the event as billable.',
      'x-jt-predicate': LeadographyIris.approvedAtPred
    },
    'approvedAtEpochMs': {
      'anyOf': [{ '$ref': EpochMsPrimitive.$id }, { 'type': 'null' }],
      'default': null,
      'description': 'approvedAt as UTC epoch milliseconds, normalized at ingest for approval-latency scoring.',
      'x-jt-predicate': LeadographyIris.approvedAtEpochMsPred
    },
    'conversionId': {
      'anyOf': [{ '$ref': ConversionIdPrimitive.$id }, { 'type': 'null' }],
      'default': null,
      'description': 'Network-assigned unique identifier for this conversion event. The primary deduplication key for postback records.',
      'x-jt-predicate': LeadographyIris.conversionIdPred
    },
    'currency': {
      'anyOf': [{ '$ref': CurrencyPrimitive.$id }, { 'type': 'null' }],
      'default': null,
      'description': 'ISO 4217 currency code for the payout and revenue values in this postback. Required before cross-currency aggregation.',
      'x-jt-predicate': LeadographyIris.currencyPred
    },
    'device': {
      'anyOf': [{ '$ref': DevicePrimitive.$id }, { 'type': 'null' }],
      'default': null,
      'description': "Device type of the user whose click this conversion is attributed to (e.g. 'mobile', 'desktop'). Key dimension for device-split conversion analysis.",
      'x-jt-predicate': LeadographyIris.devicePred
    },
    'eventName': {
      'anyOf': [{ '$ref': EventNamePrimitive.$id }, { 'type': 'null' }],
      'default': null,
      'description': "Name of the conversion event type (e.g. 'sale', 'lead', 'install'). Determines payout tier and reporting category.",
      'x-jt-predicate': LeadographyIris.eventNamePred
    },
    'margin': {
      'anyOf': [{ '$ref': MarginPrimitive.$id }, { 'type': 'null' }],
      'default': null,
      'description': 'Difference between revenue and payout for this conversion — the profit on this transaction for the operator.',
      'x-jt-predicate': LeadographyIris.marginPred
    },
    'payout': {
      '$ref': PayoutPrimitive.$id,
      'description': 'Amount paid out to the affiliate or publisher for this conversion in the postback currency. The cost side of the affiliate P&L.',
      'x-jt-predicate': LeadographyIris.payoutPred
    },
    'rejectedAt': {
      'anyOf': [{ '$ref': TimestampPrimitive.$id }, { 'type': 'null' }],
      'default': null,
      'description': 'Timestamp when the conversion was rejected or reversed. Null for approved conversions. Triggers a payout clawback.',
      'x-jt-predicate': LeadographyIris.rejectedAtPred
    },
    'rejectedAtEpochMs': {
      'anyOf': [{ '$ref': EpochMsPrimitive.$id }, { 'type': 'null' }],
      'default': null,
      'description': 'rejectedAt as UTC epoch milliseconds, normalized at ingest for downstream numeric filtering.',
      'x-jt-predicate': LeadographyIris.rejectedAtEpochMsPred
    },
    'revenue': {
      'anyOf': [{ '$ref': RevenuePrimitive.$id }, { 'type': 'null' }],
      'default': null,
      'description': 'Revenue attributed to this conversion — what the advertiser paid. Subtract payout to compute margin.',
      'x-jt-predicate': LeadographyIris.revenuePred
    },
    'status': {
      'anyOf': [{ '$ref': StatusPrimitive.$id }, { 'type': 'null' }],
      'default': null,
      'description': "Current status of the postback conversion (e.g. 'approved', 'pending', 'rejected'). Drives billing and reporting inclusion.",
      'x-jt-predicate': LeadographyIris.statusPred
    }
  },
  'required': ['payout'],
  'type': 'object'
} as const;

export namespace PostbackEntity {

  export const Schema = {
    '$id': LeadographyIris.PostbackClass,
    'allOf': [SourceBlock, TemporalBlock, GeoBlock, GeoPointBlock, IdentityBlock, PostbackSpecific],
    'description': 'A postback_fact — a server-to-server conversion notification from an affiliate network or ad platform, carrying payout, revenue, and conversion outcome.'
  } as const;

  export type Type = FromSchema<typeof Schema>;

  export const validate = (candidate: unknown): candidate is Type => {
    return RegistryRef.instance?.validate(Schema.$id, candidate).ok ?? false;
  };

}
