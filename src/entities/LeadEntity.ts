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
import { BooleanFlagPrimitive } from '../schemas/BooleanFlagPrimitive.js';
import { DevicePrimitive } from '../schemas/DevicePrimitive.js';
import { EmailPrimitive } from '../schemas/EmailPrimitive.js';
import { LifecycleStagePrimitive } from '../schemas/LifecycleStagePrimitive.js';
import { PhonePrimitive } from '../schemas/PhonePrimitive.js';
import { StatusPrimitive } from '../schemas/StatusPrimitive.js';
import { UrlPrimitive } from '../schemas/UrlPrimitive.js';

const LeadSpecific = {
  'properties': {
    'crmStatus': {
      'anyOf': [{ '$ref': LifecycleStagePrimitive.$id }, { 'type': 'null' }],
      'default': null,
      'description': "Lifecycle stage label assigned by the CRM (e.g. 'subscriber', 'customer'). Tracks progression from lead to conversion.",
      'x-jt-predicate': LeadographyIris.crmStatusPred
    },
    'device': {
      'anyOf': [{ '$ref': DevicePrimitive.$id }, { 'type': 'null' }],
      'default': null,
      'description': "Device type of the user who submitted this lead (e.g. 'mobile', 'desktop'). Key dimension for device-split conversion rate analysis.",
      'x-jt-predicate': LeadographyIris.devicePred
    },
    'duplicateFlag': {
      'anyOf': [{ '$ref': BooleanFlagPrimitive.$id }, { 'type': 'null' }],
      'default': null,
      'description': 'True if this lead has been identified as a duplicate of an earlier submission. Duplicates are excluded from unique-lead billing.',
      'x-jt-predicate': LeadographyIris.duplicateFlagPred
    },
    'email': {
      'anyOf': [{ '$ref': EmailPrimitive.$id }, { 'type': 'null' }],
      'default': null,
      'description': 'Email address submitted by the lead. Primary contact key for CRM import and email deliverability validation.',
      'equivalentTo': LeadographyIris.schemaEmail,
      'x-jt-predicate': LeadographyIris.emailPred
    },
    'emailValid': {
      'anyOf': [{ '$ref': BooleanFlagPrimitive.$id }, { 'type': 'null' }],
      'default': null,
      'description': 'True if the email address passed deliverability validation (syntax + MX check). Invalid emails inflate raw lead counts without real value.',
      'x-jt-predicate': LeadographyIris.emailValidPred
    },
    'landingPageUrl': {
      'anyOf': [{ '$ref': UrlPrimitive.$id }, { 'type': 'null' }],
      'default': null,
      'description': 'URL of the landing page where the lead submitted their information. Ties the lead back to the campaign creative and targeting.',
      'equivalentTo': LeadographyIris.schemaUrl,
      'x-jt-predicate': LeadographyIris.landingPageUrlPred
    },
    'phone': {
      'anyOf': [{ '$ref': PhonePrimitive.$id }, { 'type': 'null' }],
      'default': null,
      'description': 'Phone number submitted by the lead in E.164 or local format. Primary contact key for outbound sales and call-centre routing.',
      'equivalentTo': LeadographyIris.schemaTelephone,
      'x-jt-predicate': LeadographyIris.phonePred
    },
    'phoneValid': {
      'anyOf': [{ '$ref': BooleanFlagPrimitive.$id }, { 'type': 'null' }],
      'default': null,
      'description': 'True if the phone number passed format and carrier validation. Invalid numbers reduce contact rates and inflate cost-per-contact.',
      'x-jt-predicate': LeadographyIris.phoneValidPred
    },
    'qualityStatus': {
      'anyOf': [{ '$ref': StatusPrimitive.$id }, { 'type': 'null' }],
      'default': null,
      'description': "Overall quality verdict assigned by the QA process (e.g. 'approved', 'rejected'). Determines whether the lead is billable.",
      'x-jt-predicate': LeadographyIris.qualityStatusPred
    },
    'status': {
      'anyOf': [{ '$ref': StatusPrimitive.$id }, { 'type': 'null' }],
      'default': null,
      'description': "Current processing status of the lead record (e.g. 'pending', 'processed', 'failed'). Tracks ingestion lifecycle.",
      'x-jt-predicate': LeadographyIris.statusPred
    }
  },
  'type': 'object'
} as const;

export namespace LeadEntity {

  export const Schema = {
    '$id': LeadographyIris.LeadClass,
    'allOf': [SourceBlock, TemporalBlock, GeoBlock, GeoPointBlock, IdentityBlock, LeadSpecific],
    'description': 'A lead_fact — a contact form submission or inbound inquiry, carrying contact details, validation flags, and lifecycle state.'
  } as const;

  export type Type = FromSchema<typeof Schema>;

  export const validate = (candidate: unknown): candidate is Type => {
    return RegistryRef.instance?.validate(Schema.$id, candidate).ok ?? false;
  };

}
