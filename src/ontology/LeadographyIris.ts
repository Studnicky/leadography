/**
 * LeadographyIris — IRI authority for the Leadography domain.
 *
 * Single source of truth for every fixed IRI in the system: namespace bases,
 * entity class IRIs (which double as json-tology schema `$id`s in Wave 2),
 * canonical predicate IRIs, external equivalence-target IRIs, named graph IRIs,
 * and platform/source individual IRIs.
 *
 * Three consumers reference these constants and nothing re-declares them:
 *   - json-tology entity/block schemas (`$id`, `$ref`, `x-jt-predicate`,
 *     `equivalentTo` values);
 *   - SPARQL queries that read the projected graph;
 *   - provenance activity attribution.
 *
 * Every constant carries `as const` so its type is the precise string literal —
 * `InferSchemaType` needs literal `$id`/`$ref` values, and `as const` schema
 * objects must hold literal-typed property values to infer correctly.
 *
 * @module
 */

export namespace LeadographyIris {

  // ── Namespace bases ─────────────────────────────────────────────────────────

  /** Leadography domain namespace. Registry baseIri. */
  export const LEAD = 'urn:leadography:' as const;
  /** Schema.org vocabulary namespace. */
  export const SCHEMA = 'https://schema.org/' as const;
  /** PROV-O provenance vocabulary namespace. */
  export const PROV = 'http://www.w3.org/ns/prov#' as const;
  /** W3C WGS84 geo vocabulary namespace. */
  export const GEO = 'http://www.w3.org/2003/01/geo/wgs84_pos#' as const;
  /** OWL-Time vocabulary namespace. */
  export const TIME = 'http://www.w3.org/2006/time#' as const;
  /** XML Schema Datatypes namespace. */
  export const XSD = 'http://www.w3.org/2001/XMLSchema#' as const;
  /** SKOS core vocabulary namespace. */
  export const SKOS = 'http://www.w3.org/2004/02/skos/core#' as const;
  /** OWL vocabulary namespace. */
  export const OWL = 'http://www.w3.org/2002/07/owl#' as const;
  /** RDF Schema vocabulary namespace. */
  export const RDFS = 'http://www.w3.org/2000/01/rdf-schema#' as const;
  /** RDF core vocabulary namespace. */
  export const RDF = 'http://www.w3.org/1999/02/22-rdf-syntax-ns#' as const;

  // ── Entity class IRIs ────────────────────────────────────────────────────────
  // These are also the json-tology schema `$id`s for the Wave 2 canonical entities.

  export const SpendClass = 'urn:leadography:entity:spend' as const;
  export const ClickClass = 'urn:leadography:entity:click' as const;
  export const LeadClass = 'urn:leadography:entity:lead' as const;
  export const PostbackClass = 'urn:leadography:entity:postback' as const;
  export const QualityClass = 'urn:leadography:entity:quality' as const;
  export const CampaignClass = 'urn:leadography:entity:campaign' as const;
  /** Schema $id for confidence-scored owl:sameAs / skos:exactMatch assertions. */
  export const correlationAssertionClass = 'urn:leadography:entity:correlationAssertion' as const;
  /** Schema $id for PROV-O Activity records produced by the engine. */
  export const provenanceActivityClass = 'urn:leadography:entity:provenanceActivity' as const;

  // ── Shared composition block class IRIs ─────────────────────────────────────
  // These are also the json-tology schema `$id`s for the Wave 1 blocks.

  export const GeoPointClass = 'urn:leadography:block:geoPoint' as const;
  export const GeoBlockClass = 'urn:leadography:block:geo' as const;
  export const TemporalBlockClass = 'urn:leadography:block:temporal' as const;
  export const SourceBlockClass = 'urn:leadography:block:source' as const;
  export const IdentityBlockClass = 'urn:leadography:block:identity' as const;

  // ── Canonical predicate IRIs ─────────────────────────────────────────────────
  // All under urn:leadography:predicate:<name>. One per canonical field across
  // all record types (spend_fact / click_fact / lead_fact / postback_fact /
  // quality_fact). Used with enableCanonicalPredicates: true so cross-platform
  // graphs are linkable.

  // Record metadata
  export const recordTypePred = 'urn:leadography:predicate:recordType' as const;
  export const platformPred = 'urn:leadography:predicate:platform' as const;

  // Temporal
  export const occurredAtPred = 'urn:leadography:predicate:occurredAt' as const;
  export const occurredAtUtcPred = 'urn:leadography:predicate:occurredAtUtc' as const;
  export const occurredAtEpochMsPred = 'urn:leadography:predicate:occurredAtEpochMs' as const;
  export const localHourPred = 'urn:leadography:predicate:localHour' as const;
  export const localWeekdayPred = 'urn:leadography:predicate:localWeekday' as const;
  export const timezonePred = 'urn:leadography:predicate:timezone' as const;
  export const approvedAtPred = 'urn:leadography:predicate:approvedAt' as const;
  export const approvedAtEpochMsPred = 'urn:leadography:predicate:approvedAtEpochMs' as const;
  export const rejectedAtPred = 'urn:leadography:predicate:rejectedAt' as const;
  export const rejectedAtEpochMsPred = 'urn:leadography:predicate:rejectedAtEpochMs' as const;

  // Campaign / ad hierarchy
  export const accountIdPred = 'urn:leadography:predicate:accountId' as const;
  export const campaignIdPred = 'urn:leadography:predicate:campaignId' as const;
  export const campaignNamePred = 'urn:leadography:predicate:campaignName' as const;
  export const adsetIdPred = 'urn:leadography:predicate:adsetId' as const;
  export const adsetNamePred = 'urn:leadography:predicate:adsetName' as const;
  export const adIdPred = 'urn:leadography:predicate:adId' as const;
  export const adNamePred = 'urn:leadography:predicate:adName' as const;
  export const placementPred = 'urn:leadography:predicate:placement' as const;
  export const publisherPred = 'urn:leadography:predicate:publisher' as const;

  // Join keys / identifiers
  export const clickIdPred = 'urn:leadography:predicate:clickId' as const;
  export const transactionIdPred = 'urn:leadography:predicate:transactionId' as const;
  export const conversionIdPred = 'urn:leadography:predicate:conversionId' as const;
  export const gclidPred = 'urn:leadography:predicate:gclid' as const;
  export const fbclidPred = 'urn:leadography:predicate:fbclid' as const;
  export const ttclidPred = 'urn:leadography:predicate:ttclid' as const;
  export const msclkidPred = 'urn:leadography:predicate:msclkid' as const;
  export const subidPred = 'urn:leadography:predicate:subid' as const;
  export const leadIdPred = 'urn:leadography:predicate:leadId' as const;
  export const offerIdPred = 'urn:leadography:predicate:offerId' as const;
  export const affiliateIdPred = 'urn:leadography:predicate:affiliateId' as const;
  export const eventNamePred = 'urn:leadography:predicate:eventName' as const;

  // Monetization / metrics
  export const spendPred = 'urn:leadography:predicate:spend' as const;
  export const revenuePred = 'urn:leadography:predicate:revenue' as const;
  export const payoutPred = 'urn:leadography:predicate:payout' as const;
  export const marginPred = 'urn:leadography:predicate:margin' as const;
  export const currencyPred = 'urn:leadography:predicate:currency' as const;
  export const impressionsPred = 'urn:leadography:predicate:impressions' as const;
  export const clicksPred = 'urn:leadography:predicate:clicks' as const;
  export const reportedConversionsPred = 'urn:leadography:predicate:reportedConversions' as const;
  export const saleValuePred = 'urn:leadography:predicate:saleValue' as const;
  export const refundValuePred = 'urn:leadography:predicate:refundValue' as const;

  // Lead / contact quality
  export const statusPred = 'urn:leadography:predicate:status' as const;
  export const crmStatusPred = 'urn:leadography:predicate:crmStatus' as const;
  export const lifecycleStagePred = 'urn:leadography:predicate:lifecycleStage' as const;
  export const qualityStatusPred = 'urn:leadography:predicate:qualityStatus' as const;
  export const emailPred = 'urn:leadography:predicate:email' as const;
  export const phonePred = 'urn:leadography:predicate:phone' as const;
  export const emailValidPred = 'urn:leadography:predicate:emailValid' as const;
  export const phoneValidPred = 'urn:leadography:predicate:phoneValid' as const;
  export const duplicateFlagPred = 'urn:leadography:predicate:duplicateFlag' as const;
  export const unsubscribePred = 'urn:leadography:predicate:unsubscribe' as const;
  export const complaintPred = 'urn:leadography:predicate:complaint' as const;
  export const notesPred = 'urn:leadography:predicate:notes' as const;
  export const landingPageUrlPred = 'urn:leadography:predicate:landingPageUrl' as const;

  // Web / device
  export const ipPred = 'urn:leadography:predicate:ip' as const;
  export const userAgentPred = 'urn:leadography:predicate:userAgent' as const;
  export const devicePred = 'urn:leadography:predicate:device' as const;

  // Geo
  export const countryPred = 'urn:leadography:predicate:country' as const;
  export const regionPred = 'urn:leadography:predicate:region' as const;
  export const cityPred = 'urn:leadography:predicate:city' as const;
  export const postalCodePred = 'urn:leadography:predicate:postalCode' as const;
  export const latitudePred = 'urn:leadography:predicate:latitude' as const;
  export const longitudePred = 'urn:leadography:predicate:longitude' as const;
  export const geohashPred = 'urn:leadography:predicate:geohash' as const;

  // Provenance / source lineage
  export const sourceFileIdPred = 'urn:leadography:predicate:sourceFileId' as const;
  export const sourceRowNumberPred = 'urn:leadography:predicate:sourceRowNumber' as const;
  export const sourceSystemPred = 'urn:leadography:predicate:sourceSystem' as const;

  // ── External equivalence-target IRIs ────────────────────────────────────────
  // Used as `equivalentTo` values on properties that align with well-known
  // external vocabularies (schema:, geo:, prov:).

  // Schema.org address terms
  export const schemaAddressCountry = 'https://schema.org/addressCountry' as const;
  export const schemaAddressRegion = 'https://schema.org/addressRegion' as const;
  export const schemaAddressLocality = 'https://schema.org/addressLocality' as const;
  export const schemaPostalCode = 'https://schema.org/postalCode' as const;

  // WGS84 geo terms
  export const geoLat = 'http://www.w3.org/2003/01/geo/wgs84_pos#lat' as const;
  export const geoLong = 'http://www.w3.org/2003/01/geo/wgs84_pos#long' as const;

  // Schema.org contact / web terms
  export const schemaEmail = 'https://schema.org/email' as const;
  export const schemaTelephone = 'https://schema.org/telephone' as const;
  export const schemaUrl = 'https://schema.org/url' as const;

  // PROV-O terms
  export const provGeneratedAtTime = 'http://www.w3.org/ns/prov#generatedAtTime' as const;
  export const provWasAttributedTo = 'http://www.w3.org/ns/prov#wasAttributedTo' as const;
  export const provWasDerivedFrom = 'http://www.w3.org/ns/prov#wasDerivedFrom' as const;
  export const provAgent = 'http://www.w3.org/ns/prov#Agent' as const;

  // RDF / RDFS terms used in fixed ontology declarations (REQ-PLAT-2 source agents)
  export const rdfType = 'http://www.w3.org/1999/02/22-rdf-syntax-ns#type' as const;
  export const rdfsLabel = 'http://www.w3.org/2000/01/rdf-schema#label' as const;

  // ── Named graph IRIs ─────────────────────────────────────────────────────────

  export const dataGraph = 'urn:leadography:graph:data' as const;
  /** Named graph for validation failures and dead-letter items. */
  export const deadLetterGraph = 'urn:leadography:graph:dead-letter' as const;
  export const identityGraph = 'urn:leadography:graph:identity' as const;
  /** Named graph for entailed / reasoner-derived triples. */
  export const inferredGraph = 'urn:leadography:graph:inferred' as const;
  export const provenanceGraph = 'urn:leadography:graph:provenance' as const;
  export const tboxGraph = 'urn:leadography:graph:tbox' as const;

  // ── Provenance activity IRI bases ───────────────────────────────────────────
  // Base IRIs for deterministically minted PROV-O activity individual IRIs.
  // Callers append `:<hash>` (activity) or `<hash>` (merge) to obtain the full IRI.

  /** Base IRI for PROV-O Activity individuals (suffix: `:<hash>`). */
  export const provenanceActivityBase = 'urn:leadography:provenance:activity' as const;
  /** Base IRI for merge-correlation Activity individuals (suffix: `<hash>`). */
  export const provenanceMergeBase = 'urn:leadography:provenance:merge:' as const;

  // ── Dead-letter / reject IRIs ───────────────────────────────────────────────

  export const rejectClass = 'urn:leadography:entity:reject' as const;
  export const rejectReasonPred = 'urn:leadography:predicate:rejectReason' as const;
  export const rejectStagePred = 'urn:leadography:predicate:rejectStage' as const;
  export const rejectFileIdPred = 'urn:leadography:predicate:rejectFileId' as const;
  export const rejectRowIndexPred = 'urn:leadography:predicate:rejectRowIndex' as const;
  export const rejectDetectedModelPred = 'urn:leadography:predicate:rejectDetectedModel' as const;
  export const rejectTimestampPred = 'urn:leadography:predicate:rejectTimestamp' as const;
  export const rejectRawRowPred = 'urn:leadography:predicate:rejectRawRow' as const;

  // ── Platform / source individual IRIs ───────────────────────────────────────
  // REQ-PLAT-2: each platform is modelled as a prov:Agent individual.

  export const metaSource = 'urn:leadography:source:meta' as const;
  export const googleSource = 'urn:leadography:source:google' as const;
  export const tiktokSource = 'urn:leadography:source:tiktok' as const;
  export const taboolaSource = 'urn:leadography:source:taboola' as const;
  export const everflowSource = 'urn:leadography:source:everflow' as const;
  export const tuneSource = 'urn:leadography:source:tune' as const;
  export const cakeSource = 'urn:leadography:source:cake' as const;
  export const redtrackSource = 'urn:leadography:source:redtrack' as const;
  export const hubspotSource = 'urn:leadography:source:hubspot' as const;
  export const highlevelSource = 'urn:leadography:source:highlevel' as const;
  export const klaviyoSource = 'urn:leadography:source:klaviyo' as const;
  export const mailchimpSource = 'urn:leadography:source:mailchimp' as const;

}
