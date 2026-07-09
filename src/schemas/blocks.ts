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
import { CampaignIdPrimitive } from './CampaignIdPrimitive.js';
import { CityPrimitive } from './CityPrimitive.js';
import { ClickIdPrimitive } from './ClickIdPrimitive.js';
import { CountryPrimitive } from './CountryPrimitive.js';
import { EpochMsPrimitive } from './EpochMsPrimitive.js';
import { FbclidPrimitive } from './FbclidPrimitive.js';
import { GclidPrimitive } from './GclidPrimitive.js';
import { LatitudePrimitive } from './LatitudePrimitive.js';
import { LeadIdPrimitive } from './LeadIdPrimitive.js';
import { LocalHourPrimitive } from './LocalHourPrimitive.js';
import { LongitudePrimitive } from './LongitudePrimitive.js';
import { MsclkidPrimitive } from './MsclkidPrimitive.js';
import { OfferIdPrimitive } from './OfferIdPrimitive.js';
import { PlatformPrimitive } from './PlatformPrimitive.js';
import { PostalCodePrimitive } from './PostalCodePrimitive.js';
import { RecordTypePrimitive } from './RecordTypePrimitive.js';
import { RegionPrimitive } from './RegionPrimitive.js';
import { SourceFileIdPrimitive } from './SourceFileIdPrimitive.js';
import { SourceRowNumberPrimitive } from './SourceRowNumberPrimitive.js';
import { SourceSystemPrimitive } from './SourceSystemPrimitive.js';
import { SubidPrimitive } from './SubidPrimitive.js';
import { TimestampPrimitive } from './TimestampPrimitive.js';
import { TimezonePrimitive } from './TimezonePrimitive.js';
import { TransactionIdPrimitive } from './TransactionIdPrimitive.js';
import { TtclidPrimitive } from './TtclidPrimitive.js';
import { UtcTimestampPrimitive } from './UtcTimestampPrimitive.js';
import { WeekdayPrimitive } from './WeekdayPrimitive.js';

// ── GeoPointBlock ────────────────────────────────────────────────────────────
// WGS-84 geo-point pattern from TRD §domain-model.
// Both fields are nullable so "not yet resolved" is representable without
// invention (REQ-SCHEMA-4 / REQ-PROV-3).

export const GeoPointBlock = {
  '$id': LeadographyIris.GeoPointClass,
  'description': 'WGS-84 decimal-degree coordinate pair. Both fields are nullable; a centroid fallback fills them when coordinates are inferred from a country or region code (REQ-ENR-3).',
  'properties': {
    'geohash': {
      'anyOf': [{ 'type': 'string' }, { 'type': 'null' }],
      'description': 'Geohash-3 derived from resolved lat/lng; null when coordinates are absent. Emitted by EnrichGeoNode and used as the geographic bucket key for drilldown queries.',
      'x-jt-predicate': LeadographyIris.geohashPred
    },
    'latitude': {
      'anyOf': [{ '$ref': LatitudePrimitive.$id }, { 'type': 'null' }],
      'description': 'WGS-84 decimal latitude of the event or lead location — negative for south. Null until geo enrichment resolves coordinates.',
      'equivalentTo': LeadographyIris.geoLat,
      'x-jt-predicate': LeadographyIris.latitudePred
    },
    'longitude': {
      'anyOf': [{ '$ref': LongitudePrimitive.$id }, { 'type': 'null' }],
      'description': 'WGS-84 decimal longitude of the event or lead location — negative for west. Null until geo enrichment resolves coordinates.',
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
      'description': 'City resolved from the ad platform report, IP header, or CRM record. Null when unavailable or below confidence threshold.',
      'equivalentTo': LeadographyIris.schemaAddressLocality,
      'x-jt-predicate': LeadographyIris.cityPred
    },
    'country': {
      'anyOf': [{ '$ref': CountryPrimitive.$id }, { 'type': 'null' }],
      'description': 'ISO 3166-1 alpha-2 country code for the event or lead. Determines regulatory context and bid-geography reporting.',
      'equivalentTo': LeadographyIris.schemaAddressCountry,
      'x-jt-predicate': LeadographyIris.countryPred
    },
    'postalCode': {
      'anyOf': [{ '$ref': PostalCodePrimitive.$id }, { 'type': 'null' }],
      'description': 'Postal or ZIP code for the event or lead location. Useful for hyper-local campaign analysis and delivery targeting.',
      'equivalentTo': LeadographyIris.schemaPostalCode,
      'x-jt-predicate': LeadographyIris.postalCodePred
    },
    'region': {
      'anyOf': [{ '$ref': RegionPrimitive.$id }, { 'type': 'null' }],
      'description': 'State, province, or region name. The primary sub-national geo dimension for campaign performance slicing.',
      'equivalentTo': LeadographyIris.schemaAddressRegion,
      'x-jt-predicate': LeadographyIris.regionPred
    },
    'timezone': {
      'anyOf': [{ '$ref': TimezonePrimitive.$id }, { 'type': 'null' }],
      'description': "IANA timezone identifier for the location (e.g. 'America/New_York'). Required to derive local hour and weekday.",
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
      'description': 'Hour of day (0–23) in the location\'s local timezone — the primary day-parting dimension for bid scheduling.',
      'x-jt-predicate': LeadographyIris.localHourPred
    },
    'localWeekday': {
      'anyOf': [{ '$ref': WeekdayPrimitive.$id }, { 'type': 'null' }],
      'description': "Day of week in the location's local timezone (e.g. 'Monday'). Paired with localHour for day-parting analysis.",
      'x-jt-predicate': LeadographyIris.localWeekdayPred
    },
    'occurredAt': {
      '$ref': TimestampPrimitive.$id,
      'description': 'Primary timestamp of the event as reported by the source platform. The anchor for all temporal joins and trend reporting.',
      'x-jt-predicate': LeadographyIris.occurredAtPred
    },
    'occurredAtEpochMs': {
      'anyOf': [{ '$ref': EpochMsPrimitive.$id }, { 'type': 'null' }],
      'default': null,
      'description': 'occurredAtUtc as UTC epoch milliseconds, normalized at ingest for downstream numeric filtering and latency math.',
      'x-jt-predicate': LeadographyIris.occurredAtEpochMsPred
    },
    'occurredAtUtc': {
      'anyOf': [{ '$ref': UtcTimestampPrimitive.$id }, { 'type': 'null' }],
      'description': 'occurredAt normalised to UTC using the IANA timezone. Null until timezone is resolved. Required for cross-timezone aggregation.',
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
      'description': "Ad platform that originated this record (e.g. 'facebook', 'google', 'tiktok'). The top-level segmentation dimension for cross-platform reporting.",
      'x-jt-predicate': LeadographyIris.platformPred
    },
    'recordType': {
      '$ref': RecordTypePrimitive.$id,
      'description': "Discriminator identifying the canonical record type ('spend_fact', 'click_fact', 'lead_fact', etc.). Drives pipeline routing and UI labelling.",
      'x-jt-predicate': LeadographyIris.recordTypePred
    },
    'sourceFileId': {
      'anyOf': [{ '$ref': SourceFileIdPrimitive.$id }, { 'type': 'null' }],
      'description': 'Identifier of the ingest file or import batch that contained this row. Enables row-level lineage tracing back to the raw source.',
      'x-jt-predicate': LeadographyIris.sourceFileIdPred
    },
    'sourceRowNumber': {
      'anyOf': [{ '$ref': SourceRowNumberPrimitive.$id }, { 'type': 'null' }],
      'description': 'Row index within the source file. Combined with sourceFileId, uniquely locates the raw row for audit and re-ingestion.',
      'x-jt-predicate': LeadographyIris.sourceRowNumberPred
    },
    'sourceSystem': {
      'anyOf': [{ '$ref': SourceSystemPrimitive.$id }, { 'type': 'null' }],
      'description': "Upstream system or integration that delivered this record (e.g. 'meta_ads_api', 'csv_upload'). Useful for diagnosing data freshness issues.",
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
      'description': 'Platform-assigned campaign identifier. The primary join key between spend facts and campaign dimension records.',
      'x-jt-predicate': LeadographyIris.campaignIdPred
    },
    'clickId': {
      'anyOf': [{ '$ref': ClickIdPrimitive.$id }, { 'type': 'null' }],
      'description': 'Platform-native click identifier. Enables deduplication of click events across multiple downstream postbacks.',
      'x-jt-predicate': LeadographyIris.clickIdPred
    },
    'fbclid': {
      'anyOf': [{ '$ref': FbclidPrimitive.$id }, { 'type': 'null' }],
      'description': 'Facebook Click Identifier appended to landing-page URLs. Used to match Facebook ad clicks to downstream conversions and postbacks.',
      'x-jt-predicate': LeadographyIris.fbclidPred
    },
    'gclid': {
      'anyOf': [{ '$ref': GclidPrimitive.$id }, { 'type': 'null' }],
      'description': 'Google Click Identifier appended to landing-page URLs. Used to match Google Ads clicks to downstream conversions and postbacks.',
      'x-jt-predicate': LeadographyIris.gclidPred
    },
    'leadId': {
      'anyOf': [{ '$ref': LeadIdPrimitive.$id }, { 'type': 'null' }],
      'description': 'CRM or lead-management system identifier for this contact. The primary cross-platform join key for lead-to-postback attribution.',
      'x-jt-predicate': LeadographyIris.leadIdPred
    },
    'msclkid': {
      'anyOf': [{ '$ref': MsclkidPrimitive.$id }, { 'type': 'null' }],
      'description': 'Microsoft (Bing) Click Identifier. Used to match Microsoft Ads clicks to downstream conversions and postbacks.',
      'x-jt-predicate': LeadographyIris.msclkidPred
    },
    'offerId': {
      'anyOf': [{ '$ref': OfferIdPrimitive.$id }, { 'type': 'null' }],
      'description': 'Offer or product identifier from the affiliate network or internal catalogue. Groups postbacks by the offer being promoted.',
      'x-jt-predicate': LeadographyIris.offerIdPred
    },
    'subid': {
      'anyOf': [{ '$ref': SubidPrimitive.$id }, { 'type': 'null' }],
      'description': 'Affiliate sub-identifier passed through the tracking URL. Enables publisher-level attribution within an affiliate program.',
      'x-jt-predicate': LeadographyIris.subidPred
    },
    'transactionId': {
      'anyOf': [{ '$ref': TransactionIdPrimitive.$id }, { 'type': 'null' }],
      'description': 'Network-assigned unique transaction identifier for a conversion event. The primary deduplication key across postback and spend data.',
      'x-jt-predicate': LeadographyIris.transactionIdPred
    },
    'ttclid': {
      'anyOf': [{ '$ref': TtclidPrimitive.$id }, { 'type': 'null' }],
      'description': 'TikTok Click Identifier. Used to match TikTok ad clicks to downstream conversions and postbacks.',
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
