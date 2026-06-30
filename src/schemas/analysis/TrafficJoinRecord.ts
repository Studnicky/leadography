/**
 * TrafficJoinRecord — JSON-schema for a single row-level cross-surface join.
 *
 * A TrafficJoinRecord is the atomic unit of attribution: one canonical record
 * formed by joining the spend, click, lead, postback, and quality surfaces on
 * the resolved IdentityBlock join keys (transactionId, clickId, leadId, etc.).
 * Traffic pockets (TrafficSegment) are produced by folding these rows into
 * geo × dimension buckets; each join record contributes exactly one row to the
 * fold.
 *
 * Only fields that actually exist in the source entities are represented.
 * All cross-surface fields are nullable — a record may be a partial join
 * (e.g. lead + postback only) when some surfaces were not present in the
 * ingested data.
 *
 * @module
 */

import { Ajv } from 'ajv';

import type { FromSchema } from '../FromSchema.js';

// ── Module-level AJV instance (one compile per module) ───────────────────────

const _ajv = new Ajv({ 'allErrors': true, 'strict': false });

// ── Namespace ────────────────────────────────────────────────────────────────

export namespace TrafficJoinRecord {

  export const Schema = {
    '$id': 'urn:leadography:analysis:traffic-join-record',
    'additionalProperties': false,
    'description': 'A single row-level attribution record formed by joining the spend, click, lead, postback, and quality surfaces on their resolved IdentityBlock keys. Each TrafficJoinRecord is the atomic evidence unit that a pocket fold aggregates over: its measures feed every counter (spend, clicks, leads, approved conversions, payout, revenue) and its segmentation dimensions (platform, device, geo, daypart, landing page) determine which pocket the row belongs to. Fields are null when the corresponding source surface was absent from the join for this record.',
    'properties': {

      // ── Record identity ───────────────────────────────────────────────────

      'approvedAt': {
        'description': 'ISO 8601 timestamp when the conversion was approved by the advertiser or network, sourced from PostbackEntity.approvedAt. Null when no postback surface was joined or the postback has not yet been approved. Used with leadAt to compute approval latency for the delayedValue signal.',
        'type': ['string', 'null']
      },
      'campaignId': {
        'description': 'Platform-assigned campaign identifier resolved from the IdentityBlock. The primary join key linking spend facts to campaign dimension records and click/lead events back to their funding campaign.',
        'type': ['string', 'null']
      },

      // ── Resolved join keys (IdentityBlock, normalised by ResolveJoinKeysNode) ──

      'clickAt': {
        'description': 'ISO 8601 timestamp of the click event, sourced from ClickEntity.occurredAt. Null when no click surface was joined. Used by the cadence signal to measure inter-click delivery regularity.',
        'type': ['string', 'null']
      },
      'clickId': {
        'description': 'Platform-native click identifier resolved from the IdentityBlock. Ties a click_fact to its downstream lead_fact and postback_fact by matching the clickId propagated through the tracking URL.',
        'type': ['string', 'null']
      },
      'clickIri': {
        'description': 'IRI of the click_fact canonical record that contributed to this join, or null when no click surface was joined. Use to fetch the full ClickEntity for evidence display.',
        'type': ['string', 'null']
      },
      'complaint': {
        'description': 'True if the contact filed a spam or abuse complaint, sourced from QualityEntity.complaint. Null when no quality surface was joined. Complaint flags contribute to the suppression penalty signal.',
        'type': ['boolean', 'null']
      },
      'currency': {
        'description': 'ISO 4217 currency code for the spend, payout, and revenue values in this record. Sourced from SpendEntity.currency or PostbackEntity.currency. Required for cross-currency aggregation before pocket scoring.',
        'type': ['string', 'null']
      },
      'daypart': {
        'description': 'Local hour-of-day [0–23] at which this record occurred, derived from TemporalBlock.localHour after geo-timezone enrichment. Null until the IANA timezone has been resolved. This is the daypart dimension used in the pocket key.',
        'maximum': 23,
        'minimum': 0,
        'type': ['integer', 'null']
      },
      'device': {
        'description': 'Device category for this record (e.g. "mobile", "desktop") sourced from ClickEntity.device or SpendEntity.device. Null when neither surface reported a device. This is the device dimension used in the pocket key.',
        'type': ['string', 'null']
      },
      'duplicateFlag': {
        'description': 'True if the lead record was identified as a duplicate of an earlier submission. Sourced from LeadEntity.duplicateFlag. Null when no lead surface was joined. Duplicate leads contribute to the contamination penalty signal.',
        'type': ['boolean', 'null']
      },
      'emailValid': {
        'description': 'True if the lead\'s email address passed deliverability validation (syntax + MX check). Sourced from LeadEntity.emailValid. Null when no lead surface was joined. Feeds the validity signal numerator.',
        'type': ['boolean', 'null']
      },
      'eventName': {
        'description': 'Conversion event type (e.g. "sale", "lead", "install") sourced from PostbackEntity.eventName. Null when no postback surface was joined. Determines payout tier and reporting category for the pocket.',
        'type': ['string', 'null']
      },

      // ── Contributing surface IRIs ─────────────────────────────────────────

      'fbclid': {
        'description': 'Facebook Click Identifier resolved from the IdentityBlock. Used to match Facebook ad clicks to downstream conversions when the platform-native clickId is absent.',
        'type': ['string', 'null']
      },
      'gclid': {
        'description': 'Google Click Identifier resolved from the IdentityBlock. Used to match Google Ads clicks to downstream conversions when the platform-native clickId is absent.',
        'type': ['string', 'null']
      },
      'h3Cell': {
        'description': 'Uber H3 hexagonal cell identifier (resolution 4) assigned to this record during geo enrichment. Null when coordinates could not be resolved. This is the geo dimension used to assign the record to a pocket bucket.',
        'type': ['string', 'null']
      },
      'impressions': {
        'description': 'Ad impressions reported by the platform for the spend row joined to this record. Sourced from SpendEntity.impressions. Null when no spend surface was joined. Used to compute CPM at the pocket level.',
        'minimum': 0,
        'type': ['integer', 'null']
      },
      'iri': {
        'description': 'Canonical IRI for this join record (e.g. "urn:leadography:join:<hash>"). Stable across re-ingest of the same source rows. Stored in TrafficSegment.sampleIris to back-reference the evidence rows that were folded into a pocket.',
        'minLength': 1,
        'type': 'string'
      },

      // ── Segmentation dimensions (pocket key components) ───────────────────

      'landingPageUrl': {
        'description': 'Canonical landing-page URL sourced from ClickEntity.landingPageUrl or LeadEntity.landingPageUrl. Null when neither surface provided a URL. This is the page dimension used in the pocket key.',
        'type': ['string', 'null']
      },
      'leadAt': {
        'description': 'ISO 8601 timestamp of the lead submission, sourced from LeadEntity.occurredAt. Null when no lead surface was joined. Used alongside postback approvedAt to compute the delayedValue approval-latency penalty.',
        'type': ['string', 'null']
      },
      'leadId': {
        'description': 'CRM or lead-management system identifier resolved from the IdentityBlock. The primary cross-platform join key for lead-to-postback attribution; present when the lead surface contributed to this record.',
        'type': ['string', 'null']
      },
      'leadIri': {
        'description': 'IRI of the lead_fact canonical record that contributed to this join, or null when no lead surface was joined. Use to fetch the full LeadEntity for contact-level drilldown.',
        'type': ['string', 'null']
      },
      'leadQualityStatus': {
        'description': 'Quality verdict assigned to the lead by the QA process (e.g. "approved", "rejected"). Sourced from LeadEntity.qualityStatus. Null when no lead surface was joined. Approved status feeds the validity signal and approved-lead rate.',
        'type': ['string', 'null']
      },

      // ── Spend surface measures (SpendEntity) ──────────────────────────────

      'lifecycleStage': {
        'description': 'CRM lifecycle stage at the time of the quality event (e.g. "subscriber", "customer", "churned"), sourced from QualityEntity.lifecycleStage. Null when no quality surface was joined. Informs downstream CRM value scoring.',
        'type': ['string', 'null']
      },
      'msclkid': {
        'description': 'Microsoft (Bing) Click Identifier resolved from the IdentityBlock. Used to match Microsoft Ads clicks to downstream conversions and postbacks.',
        'type': ['string', 'null']
      },
      'offerId': {
        'description': 'Offer or product identifier resolved from the IdentityBlock. Groups postbacks by the offer being promoted and aligns with the offer segmentation dimension in the pocket key.',
        'type': ['string', 'null']
      },

      // ── Click surface measures (ClickEntity) ──────────────────────────────

      'payout': {
        'description': 'Amount paid to the affiliate or publisher for this conversion in the postback currency, sourced from PostbackEntity.payout. Null when no postback surface was joined. Feeds the pocket-level margin and monetization signal calculations.',
        'minimum': 0,
        'type': ['number', 'null']
      },

      // ── Lead surface measures (LeadEntity) ────────────────────────────────

      'phoneValid': {
        'description': 'True if the lead\'s phone number passed format and carrier validation. Sourced from LeadEntity.phoneValid. Null when no lead surface was joined. Feeds the validity signal alongside emailValid.',
        'type': ['boolean', 'null']
      },
      'platform': {
        'description': 'Ad platform that originated this record (e.g. "meta", "google", "tiktok"), sourced from SourceBlock.platform of the contributing surface. This is the source dimension used in the pocket key.',
        'type': ['string', 'null']
      },
      'pocketId': {
        'description': 'Stable pocket identifier (geo × daypart × source × device × page × offer) that this record was folded into. Null during ingest before the pocket key has been assigned. Use to join with TrafficSegment and TrafficPocketScore.',
        'type': ['string', 'null']
      },
      'postbackAt': {
        'description': 'ISO 8601 timestamp of the postback event, sourced from PostbackEntity.occurredAt. Null when no postback surface was joined. Used with approvedAt to track conversion processing latency.',
        'type': ['string', 'null']
      },
      'postbackIri': {
        'description': 'IRI of the postback_fact canonical record that contributed to this join, or null when no postback surface was joined. Use to fetch the full PostbackEntity for conversion evidence.',
        'type': ['string', 'null']
      },

      // ── Postback surface measures (PostbackEntity) ────────────────────────

      'postbackMargin': {
        'description': 'Margin on this conversion: revenue minus payout, sourced from PostbackEntity.margin. Null when no postback surface was joined or margin was not computed. Feeds the pocket-level monetization signal.',
        'type': ['number', 'null']
      },
      'postbackStatus': {
        'description': 'Current status of the postback conversion (e.g. "approved", "pending", "rejected"), sourced from PostbackEntity.status. Null when no postback surface was joined. Approved status increments the pocket\'s approved-conversion counter for the platformTruth signal.',
        'type': ['string', 'null']
      },
      'qualityIri': {
        'description': 'IRI of the quality_fact canonical record that contributed to this join, or null when no quality surface was joined. Use to fetch the full QualityEntity for downstream engagement signals.',
        'type': ['string', 'null']
      },
      'refundValue': {
        'description': 'Monetary value of any refund issued for this contact, sourced from QualityEntity.refundValue. Null when no quality surface was joined. Non-zero values reduce effective revenue at the pocket level.',
        'minimum': 0,
        'type': ['number', 'null']
      },
      'revenue': {
        'description': 'Revenue attributed to this conversion — what the advertiser paid — sourced from PostbackEntity.revenue. Null when no postback surface was joined or the network did not report revenue. Feeds the pocket-level ROAS and monetization signal.',
        'minimum': 0,
        'type': ['number', 'null']
      },
      'saleValue': {
        'description': 'Monetary value of the sale or conversion attributed to this contact, sourced from QualityEntity.saleValue. Null when no quality surface was joined. The key revenue signal for downstream ROAS and monetization scoring.',
        'minimum': 0,
        'type': ['number', 'null']
      },
      'spend': {
        'description': 'Ad spend attributed to the spend row joined to this record, in the account currency. Sourced from SpendEntity.spend. Null when no spend surface was joined. Feeds the pocket-level CPL and ROAS calculations.',
        'minimum': 0,
        'type': ['number', 'null']
      },

      // ── Quality surface measures (QualityEntity) ──────────────────────────

      'spendIri': {
        'description': 'IRI of the spend_fact canonical record that contributed to this join, or null when no spend surface was joined. Use to fetch the full SpendEntity for cost-side evidence.',
        'type': ['string', 'null']
      },
      'subid': {
        'description': 'Affiliate sub-identifier resolved from the IdentityBlock. Enables publisher-level attribution within an affiliate program; propagated from the tracking URL through click and lead surfaces.',
        'type': ['string', 'null']
      },
      'transactionId': {
        'description': 'Network-assigned unique transaction identifier resolved from the IdentityBlock. The primary deduplication key for postback and spend data; present when the postback surface contributed to this record.',
        'type': ['string', 'null']
      },
      'ttclid': {
        'description': 'TikTok Click Identifier resolved from the IdentityBlock. Used to match TikTok ad clicks to downstream conversions and postbacks.',
        'type': ['string', 'null']
      },
      'unsubscribe': {
        'description': 'True if the contact unsubscribed from email communications, sourced from QualityEntity.unsubscribe. Null when no quality surface was joined. High unsubscribe rates contribute to the suppression penalty signal.',
        'type': ['boolean', 'null']
      }

    },
    'required': [
      'approvedAt',
      'campaignId',
      'clickAt',
      'clickId',
      'clickIri',
      'complaint',
      'currency',
      'daypart',
      'device',
      'duplicateFlag',
      'emailValid',
      'eventName',
      'fbclid',
      'gclid',
      'h3Cell',
      'impressions',
      'iri',
      'landingPageUrl',
      'leadAt',
      'leadId',
      'leadIri',
      'leadQualityStatus',
      'lifecycleStage',
      'msclkid',
      'offerId',
      'payout',
      'phoneValid',
      'platform',
      'pocketId',
      'postbackAt',
      'postbackIri',
      'postbackMargin',
      'postbackStatus',
      'qualityIri',
      'refundValue',
      'revenue',
      'saleValue',
      'spend',
      'spendIri',
      'subid',
      'transactionId',
      'ttclid',
      'unsubscribe'
    ],
    'title': 'Traffic Join Record',
    'type': 'object'
  } as const;

  export type Type = FromSchema<typeof Schema>;

  const _validateFn = _ajv.compile(Schema);

  /** Type-guard — returns true when `value` is a valid `TrafficJoinRecord.Type`. */
  export function validate(value: unknown): value is Type {
    const result = _validateFn(value);
    return result;
  }

}
