/**
 * TrafficJoinProjector — projects a raw canonical entity sample record
 * (click_fact, lead_fact, postback_fact, etc.) onto TrafficJoinRecord.Type.
 *
 * Raw sample records from the ingest pipeline are individual entity rows, not
 * cross-surface join records. This projector maps the subset of fields that
 * exist on raw records to their TrafficJoinRecord counterparts and fills all
 * other required-but-absent fields with null.
 *
 * ## Field mapping
 *
 *   raw.sourceFileId + raw.sourceRowNumber → iri (stable per-row identifier)
 *   raw.status           → leadQualityStatus  (approvedLeadRate signal)
 *   raw.platform         → platform           (dimension field)
 *   raw.campaignId       → campaignId         (dimension field)
 *   raw.offerId          → offerId            (dimension field)
 *   raw.subid            → subid              (dimension field)
 *   raw.localHour        → daypart            (integer 0–23, else null)
 *   raw.payout           → payout             (non-negative number, else null)
 *   raw.revenue          → revenue            (non-negative number, else null)
 *   all other required fields → null
 *
 * ## Validation policy
 *
 * Each produced object is validated with `TrafficJoinRecord.validate`. The
 * method returns `null` when validation fails so callers can filter invalid
 * records out of downstream pipelines. Validation failures should not occur
 * for well-formed ingest output — if they do the raw record is missing
 * required structure and should be excluded from analysis.
 *
 * @module
 */

import { TrafficJoinRecord } from './TrafficJoinRecord.js';

// ── Namespace ─────────────────────────────────────────────────────────────────

export namespace TrafficJoinProjector {

  /**
   * Project a single raw canonical entity record to a validated
   * `TrafficJoinRecord.Type`. Returns `null` when validation fails.
   */
  export function fromSampleRecord(raw: Record<string, unknown>): TrafficJoinRecord.Type | null {
    const sfid = typeof raw['sourceFileId'] === 'string' ? raw['sourceFileId'] : 'unknown';
    const srow = typeof raw['sourceRowNumber'] === 'number' ? String(raw['sourceRowNumber']) : '0';
    const iri = `urn:leadography:join:${sfid}:${srow}`;

    const daypartRaw = raw['localHour'];
    const daypart =
      typeof daypartRaw === 'number'
      && Number.isInteger(daypartRaw)
      && daypartRaw >= 0
      && daypartRaw <= 23
        ? daypartRaw
        : null;

    const payoutRaw = raw['payout'];
    const payout = typeof payoutRaw === 'number' && payoutRaw >= 0 ? payoutRaw : null;

    const revenueRaw = raw['revenue'];
    const revenue = typeof revenueRaw === 'number' && revenueRaw >= 0 ? revenueRaw : null;

    const record: TrafficJoinRecord.Type = {
      'approvedAt': typeof raw['approvedAt'] === 'string' ? raw['approvedAt'] : null,
      'campaignId': typeof raw['campaignId'] === 'string' ? raw['campaignId'] : null,
      'clickAt': null,
      'clickId': typeof raw['clickId'] === 'string' ? raw['clickId'] : null,
      'clickIri': null,
      'complaint': null,
      'currency': typeof raw['currency'] === 'string' ? raw['currency'] : null,
      'daypart': daypart,
      'device': typeof raw['device'] === 'string' ? raw['device'] : null,
      'duplicateFlag': null,
      'emailValid': null,
      'eventName': typeof raw['eventName'] === 'string' ? raw['eventName'] : null,
      'fbclid': typeof raw['fbclid'] === 'string' ? raw['fbclid'] : null,
      'gclid': typeof raw['gclid'] === 'string' ? raw['gclid'] : null,
      'geohashCell': null,
      'impressions': null,
      'iri': iri,
      'landingPageUrl': null,
      'leadAt': null,
      'leadId': typeof raw['leadId'] === 'string' ? raw['leadId'] : null,
      'leadIri': null,
      'leadQualityStatus': typeof raw['status'] === 'string' ? raw['status'] : null,
      'lifecycleStage': null,
      'msclkid': typeof raw['msclkid'] === 'string' ? raw['msclkid'] : null,
      'offerId': typeof raw['offerId'] === 'string' ? raw['offerId'] : null,
      'payout': payout,
      'phoneValid': null,
      'platform': typeof raw['platform'] === 'string' ? raw['platform'] : null,
      'pocketId': null,
      'postbackAt': null,
      'postbackIri': null,
      'postbackMargin': null,
      'postbackStatus': null,
      'qualityIri': null,
      'refundValue': null,
      'revenue': revenue,
      'saleValue': null,
      'spend': null,
      'spendIri': null,
      'subid': typeof raw['subid'] === 'string' ? raw['subid'] : null,
      'transactionId': typeof raw['transactionId'] === 'string' ? raw['transactionId'] : null,
      'ttclid': typeof raw['ttclid'] === 'string' ? raw['ttclid'] : null,
      'unsubscribe': null
    };

    return TrafficJoinRecord.validate(record) ? record : null;
  }

}
