/**
 * DecodeDefaults — shared always-null field blocks for adapter `decode` methods.
 *
 * Each canonical record type has fields that a given source-row shape can never
 * populate (e.g. affiliate networks never carry ad-platform click identifiers
 * like `fbclid`/`gclid`). Adapters spread the matching constant into their
 * decode return literal instead of repeating the same null keys per vendor.
 *
 * @module
 */

export namespace DecodeDefaults {

  export const AFFILIATE_RECORD_NULL_DEFAULTS: Readonly<Record<string, null>> = {
    'eventName': null,
    'fbclid': null,
    'gclid': null,
    'leadId': null,
    'localHour': null,
    'localWeekday': null,
    'margin': null,
    'msclkid': null,
    'rejectedAt': null,
    'sourceFileId': null,
    'sourceRowNumber': null,
    'sourceSystem': null,
    'timezone': null,
    'ttclid': null
  };

  export const SPEND_RECORD_NULL_DEFAULTS: Readonly<Record<string, null>> = {
    'clickId': null,
    'fbclid': null,
    'gclid': null,
    'landingPageUrl': null,
    'latitude': null,
    'leadId': null,
    'localHour': null,
    'localWeekday': null,
    'longitude': null,
    'msclkid': null,
    'offerId': null,
    'postalCode': null,
    'sourceFileId': null,
    'sourceRowNumber': null,
    'sourceSystem': null,
    'subid': null,
    'timezone': null,
    'transactionId': null,
    'ttclid': null
  };

  export const LEAD_RECORD_NULL_DEFAULTS: Readonly<Record<string, null>> = {
    'campaignId': null,
    'clickId': null,
    'landingPageUrl': null,
    'localHour': null,
    'localWeekday': null,
    'msclkid': null,
    'offerId': null,
    'sourceFileId': null,
    'sourceRowNumber': null,
    'subid': null,
    'timezone': null,
    'transactionId': null,
    'ttclid': null
  };

  export const QUALITY_RECORD_NULL_DEFAULTS: Readonly<Record<string, null>> = {
    'campaignId': null,
    'clickId': null,
    'fbclid': null,
    'gclid': null,
    'lifecycleStage': null,
    'localHour': null,
    'localWeekday': null,
    'msclkid': null,
    'offerId': null,
    'refundValue': null,
    'saleValue': null,
    'sourceFileId': null,
    'sourceRowNumber': null,
    'subid': null,
    'transactionId': null,
    'ttclid': null
  };

}
