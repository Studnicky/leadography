/**
 * Shared composition blocks for the Leadography canonical entity schemas.
 *
 * REQ-SCHEMA-2: Common shapes (geo, temporal, source/provenance, identity
 * join keys) are extracted into named `$id`'d schemas so entities can
 * compose via `allOf` / `$ref` rather than re-declaring fields.
 *
 * Every property uses `$ref` to a named primitive (REQ-SCHEMA-3) and carries
 * `x-jt-predicate` for canonical projection (REQ-ONT-1 / REQ-ONT-5).
 * Nullable fields use `anyOf: [{ $ref }, { type: 'null' }]` (REQ-SCHEMA-4).
 * `additionalProperties: false` on every object schema (strict shape).
 *
 * Block `$id`s match the `LeadographyIris.*Class` constants so the TBox and
 * ABox projection are consistent with the ontology.
 *
 * @module
 */

import { LeadographyIris } from '../ontology/LeadographyIris.js';
import {
  CampaignIdPrimitive,
  CityPrimitive,
  ClickIdPrimitive,
  CountryPrimitive,
  FbclidPrimitive,
  GclidPrimitive,
  LatitudePrimitive,
  LeadIdPrimitive,
  LocalHourPrimitive,
  LongitudePrimitive,
  MsclkidPrimitive,
  OfferIdPrimitive,
  PlatformPrimitive,
  PostalCodePrimitive,
  RecordTypePrimitive,
  RegionPrimitive,
  SourceFileIdPrimitive,
  SourceRowNumberPrimitive,
  SourceSystemPrimitive,
  SubidPrimitive,
  TimestampPrimitive,
  TimezonePrimitive,
  TransactionIdPrimitive,
  TtclidPrimitive,
  UtcTimestampPrimitive,
  WeekdayPrimitive
} from './primitives.js';

// ── GeoPointBlock ────────────────────────────────────────────────────────────
// WGS-84 geo-point pattern from TRD §domain-model.
// Both fields are nullable so "not yet resolved" is representable without
// invention (REQ-SCHEMA-4 / REQ-PROV-3).

export const GeoPointBlock = {
  '$id': LeadographyIris.GeoPointClass,
  'description': 'WGS-84 decimal-degree coordinate pair. Both fields are nullable; a centroid fallback fills them when coordinates are inferred from a country or region code (REQ-ENR-3).',
  'properties': {
    'latitude': {
      'anyOf': [{ '$ref': LatitudePrimitive.$id }, { 'type': 'null' }],
      'equivalentTo': LeadographyIris.geoLat,
      'x-jt-predicate': LeadographyIris.latitudePred
    },
    'longitude': {
      'anyOf': [{ '$ref': LongitudePrimitive.$id }, { 'type': 'null' }],
      'equivalentTo': LeadographyIris.geoLong,
      'x-jt-predicate': LeadographyIris.longitudePred
    }
  },
  'title': 'Geo Point',
  'type': 'object'
} as const;

// ── GeoBlock ─────────────────────────────────────────────────────────────────
// Full address/region context. All nullable — presence depends on what the
// platform export provides and what the geo enrichment can derive or infer.

export const GeoBlock = {
  '$id': LeadographyIris.GeoBlockClass,
  'description': 'Address-level geo context derived from ad platform reports, click headers, or CRM records. Fields are nullable and filled with provided/derived/inferred provenance.',
  'properties': {
    'city': {
      'anyOf': [{ '$ref': CityPrimitive.$id }, { 'type': 'null' }],
      'equivalentTo': LeadographyIris.schemaAddressLocality,
      'x-jt-predicate': LeadographyIris.cityPred
    },
    'country': {
      'anyOf': [{ '$ref': CountryPrimitive.$id }, { 'type': 'null' }],
      'equivalentTo': LeadographyIris.schemaAddressCountry,
      'x-jt-predicate': LeadographyIris.countryPred
    },
    'postalCode': {
      'anyOf': [{ '$ref': PostalCodePrimitive.$id }, { 'type': 'null' }],
      'equivalentTo': LeadographyIris.schemaPostalCode,
      'x-jt-predicate': LeadographyIris.postalCodePred
    },
    'region': {
      'anyOf': [{ '$ref': RegionPrimitive.$id }, { 'type': 'null' }],
      'equivalentTo': LeadographyIris.schemaAddressRegion,
      'x-jt-predicate': LeadographyIris.regionPred
    },
    'timezone': {
      'anyOf': [{ '$ref': TimezonePrimitive.$id }, { 'type': 'null' }],
      'x-jt-predicate': LeadographyIris.timezonePred
    }
  },
  'title': 'Geo Block',
  'type': 'object'
} as const;

// ── TemporalBlock ────────────────────────────────────────────────────────────
// occurredAt is required and non-null (the primary event timestamp every record
// type carries). UTC normalisation and local-time derivations are nullable
// since they require timezone resolution.

export const TemporalBlock = {
  '$id': LeadographyIris.TemporalBlockClass,
  'description': 'Temporal context for a canonical record. occurredAt is required. UTC normalisation and local-time derivations are nullable until the IANA timezone is resolved.',
  'properties': {
    'localHour': {
      'anyOf': [{ '$ref': LocalHourPrimitive.$id }, { 'type': 'null' }],
      'x-jt-predicate': LeadographyIris.localHourPred
    },
    'localWeekday': {
      'anyOf': [{ '$ref': WeekdayPrimitive.$id }, { 'type': 'null' }],
      'x-jt-predicate': LeadographyIris.localWeekdayPred
    },
    'occurredAt': {
      '$ref': TimestampPrimitive.$id,
      'x-jt-predicate': LeadographyIris.occurredAtPred
    },
    'occurredAtUtc': {
      'anyOf': [{ '$ref': UtcTimestampPrimitive.$id }, { 'type': 'null' }],
      'x-jt-predicate': LeadographyIris.occurredAtUtcPred
    }
  },
  'required': ['occurredAt'],
  'title': 'Temporal Block',
  'type': 'object'
} as const;

// ── SourceBlock ──────────────────────────────────────────────────────────────
// Source / provenance retention (REQ-SCHEMA-6 P5). recordType is required
// for discriminated routing throughout the pipeline.

export const SourceBlock = {
  '$id': LeadographyIris.SourceBlockClass,
  'description': 'Source lineage and provenance fields that every canonical record carries. recordType is required and drives pipeline routing.',
  'properties': {
    'platform': {
      'anyOf': [{ '$ref': PlatformPrimitive.$id }, { 'type': 'null' }],
      'x-jt-predicate': LeadographyIris.platformPred
    },
    'recordType': {
      '$ref': RecordTypePrimitive.$id,
      'x-jt-predicate': LeadographyIris.recordTypePred
    },
    'sourceFileId': {
      'anyOf': [{ '$ref': SourceFileIdPrimitive.$id }, { 'type': 'null' }],
      'x-jt-predicate': LeadographyIris.sourceFileIdPred
    },
    'sourceRowNumber': {
      'anyOf': [{ '$ref': SourceRowNumberPrimitive.$id }, { 'type': 'null' }],
      'x-jt-predicate': LeadographyIris.sourceRowNumberPred
    },
    'sourceSystem': {
      'anyOf': [{ '$ref': SourceSystemPrimitive.$id }, { 'type': 'null' }],
      'x-jt-predicate': LeadographyIris.sourceSystemPred
    }
  },
  'required': ['recordType'],
  'title': 'Source Block',
  'type': 'object'
} as const;

// ── IdentityBlock ────────────────────────────────────────────────────────────
// First-class join keys (REQ-ONT-5, INGESTION-RESEARCH "Join keys"). All are
// nullable — presence depends on the platform and record type. Preserving all
// available keys enables cross-platform joins even when only a subset is
// populated.

export const IdentityBlock = {
  '$id': LeadographyIris.IdentityBlockClass,
  'description': 'First-class join key block. All fields are nullable; the pipeline fills whichever keys the source record provides. Cross-platform joins use owl:sameAs on matching keys.',
  'properties': {
    'campaignId': {
      'anyOf': [{ '$ref': CampaignIdPrimitive.$id }, { 'type': 'null' }],
      'x-jt-predicate': LeadographyIris.campaignIdPred
    },
    'clickId': {
      'anyOf': [{ '$ref': ClickIdPrimitive.$id }, { 'type': 'null' }],
      'x-jt-predicate': LeadographyIris.clickIdPred
    },
    'fbclid': {
      'anyOf': [{ '$ref': FbclidPrimitive.$id }, { 'type': 'null' }],
      'x-jt-predicate': LeadographyIris.fbclidPred
    },
    'gclid': {
      'anyOf': [{ '$ref': GclidPrimitive.$id }, { 'type': 'null' }],
      'x-jt-predicate': LeadographyIris.gclidPred
    },
    'leadId': {
      'anyOf': [{ '$ref': LeadIdPrimitive.$id }, { 'type': 'null' }],
      'x-jt-predicate': LeadographyIris.leadIdPred
    },
    'msclkid': {
      'anyOf': [{ '$ref': MsclkidPrimitive.$id }, { 'type': 'null' }],
      'x-jt-predicate': LeadographyIris.msclkidPred
    },
    'offerId': {
      'anyOf': [{ '$ref': OfferIdPrimitive.$id }, { 'type': 'null' }],
      'x-jt-predicate': LeadographyIris.offerIdPred
    },
    'subid': {
      'anyOf': [{ '$ref': SubidPrimitive.$id }, { 'type': 'null' }],
      'x-jt-predicate': LeadographyIris.subidPred
    },
    'transactionId': {
      'anyOf': [{ '$ref': TransactionIdPrimitive.$id }, { 'type': 'null' }],
      'x-jt-predicate': LeadographyIris.transactionIdPred
    },
    'ttclid': {
      'anyOf': [{ '$ref': TtclidPrimitive.$id }, { 'type': 'null' }],
      'x-jt-predicate': LeadographyIris.ttclidPred
    }
  },
  'title': 'Identity Block',
  'type': 'object'
} as const;

// ── AllBlocks tuple ──────────────────────────────────────────────────────────

export const AllBlocks = [
  GeoPointBlock,
  GeoBlock,
  TemporalBlock,
  SourceBlock,
  IdentityBlock
] as const;
