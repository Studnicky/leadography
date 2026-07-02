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
import { BooleanFlagPrimitive } from '../schemas/BooleanFlagPrimitive.js';
import { DevicePrimitive } from '../schemas/DevicePrimitive.js';
import { EmailPrimitive } from '../schemas/EmailPrimitive.js';
import { LifecycleStagePrimitive } from '../schemas/LifecycleStagePrimitive.js';
import { NotesPrimitive } from '../schemas/NotesPrimitive.js';
import { PhonePrimitive } from '../schemas/PhonePrimitive.js';
import { RefundValuePrimitive } from '../schemas/RefundValuePrimitive.js';
import { SaleValuePrimitive } from '../schemas/SaleValuePrimitive.js';
import { StatusPrimitive } from '../schemas/StatusPrimitive.js';

const QualitySpecific = {
  'properties': {
    'complaint': {
      'anyOf': [{ '$ref': BooleanFlagPrimitive.$id }, { 'type': 'null' }],
      'default': null,
      'description': 'True if the contact filed a spam or abuse complaint. Complaint flags trigger suppression and affiliate penalty workflows.',
      'x-jt-predicate': LeadographyIris.complaintPred
    },
    'device': {
      'anyOf': [{ '$ref': DevicePrimitive.$id }, { 'type': 'null' }],
      'default': null,
      'description': "Device type matched to the originating lead's submission (e.g. 'mobile', 'desktop'). Key dimension for device-split quality analysis.",
      'x-jt-predicate': LeadographyIris.devicePred
    },
    'email': {
      'anyOf': [{ '$ref': EmailPrimitive.$id }, { 'type': 'null' }],
      'default': null,
      'description': 'Email address matched to the originating lead record. Used to join quality signals back to the lead_fact.',
      'equivalentTo': LeadographyIris.schemaEmail,
      'x-jt-predicate': LeadographyIris.emailPred
    },
    'lifecycleStage': {
      'anyOf': [{ '$ref': LifecycleStagePrimitive.$id }, { 'type': 'null' }],
      'default': null,
      'description': "CRM lifecycle stage at the time of this quality event (e.g. 'subscriber', 'customer', 'churned'). Tracks post-submission progression.",
      'x-jt-predicate': LeadographyIris.lifecycleStagePred
    },
    'notes': {
      'anyOf': [{ '$ref': NotesPrimitive.$id }, { 'type': 'null' }],
      'default': null,
      'description': "Free-text notes from the QA reviewer or CRM system about this contact's quality outcome.",
      'x-jt-predicate': LeadographyIris.notesPred
    },
    'phone': {
      'anyOf': [{ '$ref': PhonePrimitive.$id }, { 'type': 'null' }],
      'default': null,
      'description': 'Phone number matched to the originating lead. Used to join telephony engagement data back to the lead_fact.',
      'equivalentTo': LeadographyIris.schemaTelephone,
      'x-jt-predicate': LeadographyIris.phonePred
    },
    'refundValue': {
      'anyOf': [{ '$ref': RefundValuePrimitive.$id }, { 'type': 'null' }],
      'default': null,
      'description': 'Monetary value of any refund issued for this contact. Non-zero values reduce effective revenue for the associated campaign.',
      'x-jt-predicate': LeadographyIris.refundValuePred
    },
    'saleValue': {
      'anyOf': [{ '$ref': SaleValuePrimitive.$id }, { 'type': 'null' }],
      'default': null,
      'description': 'Monetary value of the sale or conversion attributed to this contact. The key revenue signal for ROAS calculation.',
      'x-jt-predicate': LeadographyIris.saleValuePred
    },
    'status': {
      'anyOf': [{ '$ref': StatusPrimitive.$id }, { 'type': 'null' }],
      'default': null,
      'description': "Quality verdict for this record (e.g. 'approved', 'rejected', 'duplicate'). Determines billing inclusion and affiliate accountability.",
      'x-jt-predicate': LeadographyIris.statusPred
    },
    'unsubscribe': {
      'anyOf': [{ '$ref': BooleanFlagPrimitive.$id }, { 'type': 'null' }],
      'default': null,
      'description': 'True if the contact unsubscribed from email communications. High unsubscribe rates signal list quality issues.',
      'x-jt-predicate': LeadographyIris.unsubscribePred
    }
  },
  'type': 'object'
} as const;

export namespace QualityEntity {

  export const Schema = {
    '$id': LeadographyIris.QualityClass,
    'allOf': [SourceBlock, TemporalBlock, GeoBlock, GeoPointBlock, IdentityBlock, QualitySpecific],
    'description': 'A quality_fact — a downstream engagement or validation signal from a CRM, ESP, or QA system, enriching an earlier lead record with real-world outcome data.'
  } as const;

  export type Type = FromSchema<typeof Schema>;

  export const validate = (candidate: unknown): candidate is Type => {
    return RegistryRef.instance?.validate(Schema.$id, candidate).ok ?? false;
  };

}
