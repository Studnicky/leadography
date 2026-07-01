import { CountryCentroid } from '../geo/CountryCentroid.js';

/**
 * Named primitive schemas for the Leadography domain.
 *
 * REQ-SCHEMA-3: every value constraint lives in a named primitive referenced
 * by `$ref`. No inline `{ type, minimum }` constraints on entity/block
 * properties — only `$ref` pointing here.
 *
 * REQ-SCHEMA-5: closed value sets are `enum` primitives, not free strings.
 *
 * Primitive $ids under `urn:leadography:primitive:<name>`.
 *
 * @module
 */

// ── Enum primitives ──────────────────────────────────────────────────────────

const _RECORD_TYPE = ['click_fact', 'lead_fact', 'postback_fact', 'quality_fact', 'spend_fact'] as const;
export const RecordType = Object.freeze(
  Object.fromEntries(_RECORD_TYPE.map((v) => {return [v, v];})) as { readonly [K in typeof _RECORD_TYPE[number]]: K }
);
export type RecordTypeType = typeof _RECORD_TYPE[number];
export const RecordTypePrimitive = {
  '$id': 'urn:leadography:primitive:recordType',
  'description': 'Canonical record type discriminator for the ingest pipeline.',
  'enum': _RECORD_TYPE,
  'title': 'Record Type',
  'type': 'string'
} as const;

const _PLATFORM = ['cake', 'everflow', 'google', 'highlevel', 'hubspot', 'klaviyo', 'mailchimp', 'meta', 'redtrack', 'taboola', 'tiktok', 'tune'] as const;
export const Platform = Object.freeze(
  Object.fromEntries(_PLATFORM.map((v) => {return [v, v];})) as { readonly [K in typeof _PLATFORM[number]]: K }
);
export type PlatformType = typeof _PLATFORM[number];
export const PlatformPrimitive = {
  '$id': 'urn:leadography:primitive:platform',
  'description': 'The traffic source or ad platform that produced the record.',
  'enum': _PLATFORM,
  'title': 'Platform',
  'type': 'string'
} as const;

const _STATUS = ['approved', 'disqualified', 'pending', 'qualified', 'rejected', 'unknown'] as const;
export const Status = Object.freeze(
  Object.fromEntries(_STATUS.map((v) => {return [v, v];})) as { readonly [K in typeof _STATUS[number]]: K }
);
export type StatusType = typeof _STATUS[number];
export const StatusPrimitive = {
  '$id': 'urn:leadography:primitive:status',
  'description': 'Canonical conversion or lead outcome status.',
  'enum': _STATUS,
  'title': 'Status',
  'type': 'string'
} as const;

const _DEVICE = ['desktop', 'mobile', 'tablet', 'unknown'] as const;
export const Device = Object.freeze(
  Object.fromEntries(_DEVICE.map((v) => {return [v, v];})) as { readonly [K in typeof _DEVICE[number]]: K }
);
export type DeviceType = typeof _DEVICE[number];
export const DevicePrimitive = {
  '$id': 'urn:leadography:primitive:device',
  'description': 'Canonical device category for the user session.',
  'enum': _DEVICE,
  'title': 'Device',
  'type': 'string'
} as const;

const _CURRENCY = ['AUD', 'CAD', 'CHF', 'DKK', 'EUR', 'GBP', 'NOK', 'NZD', 'SEK', 'USD'] as const;
export const Currency = Object.freeze(
  Object.fromEntries(_CURRENCY.map((v) => {return [v, v];})) as { readonly [K in typeof _CURRENCY[number]]: K }
);
export type CurrencyType = typeof _CURRENCY[number];
export const CurrencyPrimitive = {
  '$id': 'urn:leadography:primitive:currency',
  'description': 'ISO-4217 currency code subset used in monetization fields.',
  'enum': _CURRENCY,
  'title': 'Currency',
  'type': 'string'
} as const;

const _PROVENANCE_TYPE = ['derived', 'inferred', 'provided'] as const;
export const ProvenanceType = Object.freeze(
  Object.fromEntries(_PROVENANCE_TYPE.map((v) => {return [v, v];})) as { readonly [K in typeof _PROVENANCE_TYPE[number]]: K }
);
export type ProvenanceTypeType = typeof _PROVENANCE_TYPE[number];
export const ProvenanceTypePrimitive = {
  '$id': 'urn:leadography:primitive:provenanceType',
  'description': 'How a field value was established: directly provided by the source, computed from another provided field, or lower-fidelity inferred fill.',
  'enum': _PROVENANCE_TYPE,
  'title': 'Provenance Type',
  'type': 'string'
} as const;

// ── Geo scalar primitives ────────────────────────────────────────────────────

export const LatitudePrimitive = {
  '$id': 'urn:leadography:primitive:latitude',
  'description': 'WGS-84 latitude in decimal degrees, constrained to [-90, 90].',
  'maximum': 90,
  'minimum': -90,
  'title': 'Latitude',
  'type': 'number'
} as const;

export const LongitudePrimitive = {
  '$id': 'urn:leadography:primitive:longitude',
  'description': 'WGS-84 longitude in decimal degrees, constrained to [-180, 180].',
  'maximum': 180,
  'minimum': -180,
  'title': 'Longitude',
  'type': 'number'
} as const;

export const CountryPrimitive = {
  '$id': 'urn:leadography:primitive:country',
  'description': 'ISO 3166-1 alpha-2 country code drawn from the validated country set (191 codes). Non-codes such as "ZZ" are rejected.',
  'enum': CountryCentroid.CODES,
  'title': 'Country Code',
  'type': 'string'
} as const;

export const RegionPrimitive = {
  '$id': 'urn:leadography:primitive:region',
  'description': 'State, province, or sub-national region name or code.',
  'title': 'Region',
  'type': 'string'
} as const;

export const CityPrimitive = {
  '$id': 'urn:leadography:primitive:city',
  'description': 'City or locality name.',
  'title': 'City',
  'type': 'string'
} as const;

export const PostalCodePrimitive = {
  '$id': 'urn:leadography:primitive:postalCode',
  'description': 'Postal code or ZIP code string (format varies by country).',
  'title': 'Postal Code',
  'type': 'string'
} as const;

export const TimezonePrimitive = {
  '$id': 'urn:leadography:primitive:timezone',
  'description': 'IANA timezone identifier (e.g. America/Phoenix, Europe/London).',
  'title': 'Timezone',
  'type': 'string'
} as const;

// ── Temporal primitives ──────────────────────────────────────────────────────

export const TimestampPrimitive = {
  '$id': 'urn:leadography:primitive:timestamp',
  'description': 'ISO 8601 date-time string representing a point in time (may include offset).',
  'format': 'date-time',
  'title': 'Timestamp',
  'type': 'string'
} as const;

export const UtcTimestampPrimitive = {
  '$id': 'urn:leadography:primitive:utcTimestamp',
  'description': 'ISO 8601 date-time string normalized to UTC (Z suffix).',
  'format': 'date-time',
  'title': 'UTC Timestamp',
  'type': 'string'
} as const;

export const DatePrimitive = {
  '$id': 'urn:leadography:primitive:date',
  'description': 'ISO 8601 calendar date string (YYYY-MM-DD) without time component.',
  'format': 'date',
  'title': 'Date',
  'type': 'string'
} as const;

export const LocalHourPrimitive = {
  '$id': 'urn:leadography:primitive:localHour',
  'description': 'Hour of the day in the record\'s local timezone, 0 (midnight) to 23.',
  'maximum': 23,
  'minimum': 0,
  'title': 'Local Hour',
  'type': 'integer'
} as const;

export const WeekdayPrimitive = {
  '$id': 'urn:leadography:primitive:weekday',
  'description': 'Day of the week in the record\'s local timezone, 0 (Sunday) to 6 (Saturday).',
  'maximum': 6,
  'minimum': 0,
  'title': 'Weekday',
  'type': 'integer'
} as const;

// ── Money / metrics primitives ───────────────────────────────────────────────

export const SpendPrimitive = {
  '$id': 'urn:leadography:primitive:spend',
  'description': 'Advertising spend amount (non-negative, in declared currency).',
  'minimum': 0,
  'title': 'Spend',
  'type': 'number'
} as const;

export const RevenuePrimitive = {
  '$id': 'urn:leadography:primitive:revenue',
  'description': 'Gross revenue amount reported for the record (non-negative).',
  'minimum': 0,
  'title': 'Revenue',
  'type': 'number'
} as const;

export const PayoutPrimitive = {
  '$id': 'urn:leadography:primitive:payout',
  'description': 'Affiliate or partner payout amount (non-negative).',
  'minimum': 0,
  'title': 'Payout',
  'type': 'number'
} as const;

export const MarginPrimitive = {
  '$id': 'urn:leadography:primitive:margin',
  'description': 'Revenue minus payout. May be negative when spend exceeds revenue.',
  'title': 'Margin',
  'type': 'number'
} as const;

export const SaleValuePrimitive = {
  '$id': 'urn:leadography:primitive:saleValue',
  'description': 'Monetary value of a confirmed sale downstream of lead submission (non-negative).',
  'minimum': 0,
  'title': 'Sale Value',
  'type': 'number'
} as const;

export const RefundValuePrimitive = {
  '$id': 'urn:leadography:primitive:refundValue',
  'description': 'Monetary value of a refund associated with a sale (non-negative).',
  'minimum': 0,
  'title': 'Refund Value',
  'type': 'number'
} as const;

export const ImpressionsPrimitive = {
  '$id': 'urn:leadography:primitive:impressions',
  'description': 'Count of ad impressions for the aggregated spend row (non-negative integer).',
  'minimum': 0,
  'title': 'Impressions',
  'type': 'integer'
} as const;

export const ClicksPrimitive = {
  '$id': 'urn:leadography:primitive:clicks',
  'description': 'Count of clicks for the aggregated spend row (non-negative integer).',
  'minimum': 0,
  'title': 'Clicks',
  'type': 'integer'
} as const;

export const ConversionsPrimitive = {
  '$id': 'urn:leadography:primitive:conversions',
  'description': 'Platform-reported conversion count for the aggregated spend row (non-negative integer).',
  'minimum': 0,
  'title': 'Conversions',
  'type': 'integer'
} as const;

// ── Identifier primitives ────────────────────────────────────────────────────

export const IdPrimitive = {
  '$id': 'urn:leadography:primitive:id',
  'description': 'Generic opaque identifier string.',
  'title': 'Identifier',
  'type': 'string'
} as const;

export const CampaignIdPrimitive = {
  '$id': 'urn:leadography:primitive:campaignId',
  'description': 'Platform-assigned campaign identifier.',
  'title': 'Campaign ID',
  'type': 'string'
} as const;

export const ClickIdPrimitive = {
  '$id': 'urn:leadography:primitive:clickId',
  'description': 'Platform or network click identifier (e.g. Everflow click ID).',
  'title': 'Click ID',
  'type': 'string'
} as const;

export const TransactionIdPrimitive = {
  '$id': 'urn:leadography:primitive:transactionId',
  'description': 'Network-assigned transaction identifier — primary postback join key.',
  'title': 'Transaction ID',
  'type': 'string'
} as const;

export const SubidPrimitive = {
  '$id': 'urn:leadography:primitive:subid',
  'description': 'Affiliate sub-identifier passed through click and postback for attribution.',
  'title': 'Sub ID',
  'type': 'string'
} as const;

export const GclidPrimitive = {
  '$id': 'urn:leadography:primitive:gclid',
  'description': 'Google Ads click identifier (gclid) for offline conversion attribution.',
  'title': 'Google Click ID',
  'type': 'string'
} as const;

export const FbclidPrimitive = {
  '$id': 'urn:leadography:primitive:fbclid',
  'description': 'Meta/Facebook click identifier (fbclid) for conversion attribution.',
  'title': 'Facebook Click ID',
  'type': 'string'
} as const;

export const TtclidPrimitive = {
  '$id': 'urn:leadography:primitive:ttclid',
  'description': 'TikTok Ads click identifier (ttclid) for conversion attribution.',
  'title': 'TikTok Click ID',
  'type': 'string'
} as const;

export const MsclkidPrimitive = {
  '$id': 'urn:leadography:primitive:msclkid',
  'description': 'Microsoft/Bing Ads click identifier (msclkid) for conversion attribution.',
  'title': 'Microsoft Click ID',
  'type': 'string'
} as const;

export const LeadIdPrimitive = {
  '$id': 'urn:leadography:primitive:leadId',
  'description': 'CRM or lead management system identifier for the lead record.',
  'title': 'Lead ID',
  'type': 'string'
} as const;

export const OfferIdPrimitive = {
  '$id': 'urn:leadography:primitive:offerId',
  'description': 'Affiliate network offer identifier.',
  'title': 'Offer ID',
  'type': 'string'
} as const;

export const AdsetIdPrimitive = {
  '$id': 'urn:leadography:primitive:adsetId',
  'description': 'Platform-assigned ad set (ad group) identifier.',
  'title': 'Ad Set ID',
  'type': 'string'
} as const;

export const AdIdPrimitive = {
  '$id': 'urn:leadography:primitive:adId',
  'description': 'Platform-assigned ad creative identifier.',
  'title': 'Ad ID',
  'type': 'string'
} as const;

export const AccountIdPrimitive = {
  '$id': 'urn:leadography:primitive:accountId',
  'description': 'Platform advertiser account identifier.',
  'title': 'Account ID',
  'type': 'string'
} as const;

export const AffiliateIdPrimitive = {
  '$id': 'urn:leadography:primitive:affiliateId',
  'description': 'Affiliate network partner identifier.',
  'title': 'Affiliate ID',
  'type': 'string'
} as const;

export const ConversionIdPrimitive = {
  '$id': 'urn:leadography:primitive:conversionId',
  'description': 'Network-assigned conversion event identifier.',
  'title': 'Conversion ID',
  'type': 'string'
} as const;

export const SourceFileIdPrimitive = {
  '$id': 'urn:leadography:primitive:sourceFileId',
  'description': 'Content-hash or filename identifier of the uploaded source file (REQ-SCHEMA-6 P5).',
  'title': 'Source File ID',
  'type': 'string'
} as const;

export const SourceSystemPrimitive = {
  '$id': 'urn:leadography:primitive:sourceSystem',
  'description': 'Name or identifier of the originating CRM / ESP / platform that produced the row.',
  'title': 'Source System',
  'type': 'string'
} as const;

// ── Contact / web primitives ─────────────────────────────────────────────────

export const EmailPrimitive = {
  '$id': 'urn:leadography:primitive:email',
  'description': 'RFC 5321 email address string.',
  'format': 'email',
  'title': 'Email Address',
  'type': 'string'
} as const;

export const PhonePrimitive = {
  '$id': 'urn:leadography:primitive:phone',
  'description': 'Phone number string (E.164 preferred, but raw vendor values are accepted).',
  'title': 'Phone Number',
  'type': 'string'
} as const;

export const IpAddressPrimitive = {
  '$id': 'urn:leadography:primitive:ipAddress',
  'description': 'IPv4 address string of the user session.',
  'format': 'ipv4',
  'title': 'IP Address',
  'type': 'string'
} as const;

export const UserAgentPrimitive = {
  '$id': 'urn:leadography:primitive:userAgent',
  'description': 'HTTP User-Agent string from the user session.',
  'title': 'User Agent',
  'type': 'string'
} as const;

export const UrlPrimitive = {
  '$id': 'urn:leadography:primitive:url',
  'description': 'Absolute URI (landing page, offer page, etc.).',
  'format': 'uri',
  'title': 'URL',
  'type': 'string'
} as const;

// ── Flag / text primitives ───────────────────────────────────────────────────

export const BooleanFlagPrimitive = {
  '$id': 'urn:leadography:primitive:booleanFlag',
  'description': 'Binary signal (true/false) — used for email_valid, phone_valid, duplicate_flag, unsubscribe, complaint.',
  'title': 'Boolean Flag',
  'type': 'boolean'
} as const;

export const NotesPrimitive = {
  '$id': 'urn:leadography:primitive:notes',
  'description': 'Free-text notes or comments attached to a record.',
  'title': 'Notes',
  'type': 'string'
} as const;

export const CampaignNamePrimitive = {
  '$id': 'urn:leadography:primitive:campaignName',
  'description': 'Human-readable campaign name as reported by the platform.',
  'title': 'Campaign Name',
  'type': 'string'
} as const;

export const EventNamePrimitive = {
  '$id': 'urn:leadography:primitive:eventName',
  'description': 'Postback event name (e.g. lead_approved, sale, refund).',
  'title': 'Event Name',
  'type': 'string'
} as const;

export const PlacementPrimitive = {
  '$id': 'urn:leadography:primitive:placement',
  'description': 'Ad placement or surface identifier (e.g. instagram_feed, search_top).',
  'title': 'Placement',
  'type': 'string'
} as const;

export const PublisherPrimitive = {
  '$id': 'urn:leadography:primitive:publisher',
  'description': 'Publisher, site, or traffic source identifier within a network.',
  'title': 'Publisher',
  'type': 'string'
} as const;

export const LifecycleStagePrimitive = {
  '$id': 'urn:leadography:primitive:lifecycleStage',
  'description': 'CRM lifecycle stage label (e.g. lead, opportunity, customer, churned).',
  'title': 'Lifecycle Stage',
  'type': 'string'
} as const;

export const SourceRowNumberPrimitive = {
  '$id': 'urn:leadography:primitive:sourceRowNumber',
  'description': 'Zero-based row index in the source file for provenance tracing.',
  'minimum': 0,
  'title': 'Source Row Number',
  'type': 'integer'
} as const;

// ── Confidence / correlation primitives ─────────────────────────────────────

export const NormalizedScorePrimitive = {
  '$id': 'urn:leadography:primitive:normalizedScore',
  'description': 'Floating-point confidence score in the closed interval [0, 1] — used for Admiralty-scale confidence values and normalised probability fields.',
  'maximum': 1,
  'minimum': 0,
  'title': 'Normalized Score',
  'type': 'number'
} as const;

export const CountPrimitive = {
  '$id': 'urn:leadography:primitive:count',
  'description': 'Non-negative integer count — used for source-corroboration tallies and observation cardinality fields.',
  'minimum': 0,
  'title': 'Count',
  'type': 'integer'
} as const;

export const LabelPrimitive = {
  '$id': 'urn:leadography:primitive:label',
  'description': 'Non-empty human-readable label string — used for classification codes, strategy names, and Admiralty rating symbols.',
  'minLength': 1,
  'title': 'Label',
  'type': 'string'
} as const;

export const IriPrimitive = {
  '$id': 'urn:leadography:primitive:iri',
  'description': 'Absolute IRI (RFC 3987 / JSON Schema format: uri) — used for entity IRIs, named-graph IRIs, and dereferenceable identifier fields.',
  'format': 'uri',
  'title': 'IRI',
  'type': 'string'
} as const;

// ── AllPrimitives tuple ──────────────────────────────────────────────────────

export const AllPrimitives = [
  // Enums
  RecordTypePrimitive,
  PlatformPrimitive,
  StatusPrimitive,
  DevicePrimitive,
  CurrencyPrimitive,
  ProvenanceTypePrimitive,
  // Geo scalars
  LatitudePrimitive,
  LongitudePrimitive,
  CountryPrimitive,
  RegionPrimitive,
  CityPrimitive,
  PostalCodePrimitive,
  TimezonePrimitive,
  // Temporal
  TimestampPrimitive,
  UtcTimestampPrimitive,
  DatePrimitive,
  LocalHourPrimitive,
  WeekdayPrimitive,
  // Money / metrics
  SpendPrimitive,
  RevenuePrimitive,
  PayoutPrimitive,
  MarginPrimitive,
  SaleValuePrimitive,
  RefundValuePrimitive,
  ImpressionsPrimitive,
  ClicksPrimitive,
  ConversionsPrimitive,
  // Identifiers
  IdPrimitive,
  CampaignIdPrimitive,
  ClickIdPrimitive,
  TransactionIdPrimitive,
  SubidPrimitive,
  GclidPrimitive,
  FbclidPrimitive,
  TtclidPrimitive,
  MsclkidPrimitive,
  LeadIdPrimitive,
  OfferIdPrimitive,
  AdsetIdPrimitive,
  AdIdPrimitive,
  AccountIdPrimitive,
  AffiliateIdPrimitive,
  ConversionIdPrimitive,
  SourceFileIdPrimitive,
  SourceSystemPrimitive,
  // Contact / web
  EmailPrimitive,
  PhonePrimitive,
  IpAddressPrimitive,
  UserAgentPrimitive,
  UrlPrimitive,
  // Flags / text
  BooleanFlagPrimitive,
  NotesPrimitive,
  CampaignNamePrimitive,
  EventNamePrimitive,
  PlacementPrimitive,
  PublisherPrimitive,
  LifecycleStagePrimitive,
  SourceRowNumberPrimitive,
  // Confidence / correlation
  NormalizedScorePrimitive,
  CountPrimitive,
  LabelPrimitive,
  IriPrimitive
] as const;
