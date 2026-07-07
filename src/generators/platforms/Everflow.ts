/**
 * Everflow — mock generator for Everflow conversion report CSV exports.
 * Produces postback_fact + click_fact rows in the vendor's native column order.
 *
 * Each scenario click generates two rows:
 *   (1) A standalone click row — Click Date present, Conversion Date empty,
 *       no payout/revenue/status. Decoded as click_fact.
 *   (2) A conversion row — both Click Date and Conversion Date present.
 *       Decoded as postback_fact.
 *
 * Three planted findings flow through:
 *   Finding 1 — rottenPublisherSubid clicks → Status=Rejected, Payout=0.00.
 *   Finding 2 — Phoenix geo in local evening (18–22 h) → Status=Approved with
 *               elevated Payout/Revenue to surface the geo×daypart signal.
 *   Finding 3 — lyingCampaignId clicks → Status=Rejected (disqualified→Rejected).
 *
 * Real envelope: flat CSV with header row. Column order is vendor-canonical.
 *
 * @module
 */

import type { Scenario } from '../scenario/Scenario.js';
import type { PlatformGenerator } from '../types/PlatformGenerator.js';
import type { RawRow } from '../types/RawRow.js';
import type { ResolvedOptions } from '../types/ResolvedOptions.js';

import { Breakdown } from '../internal/Breakdown.js';
import { Chaos } from '../internal/Chaos.js';
import { Dates } from '../internal/Dates.js';
import { Rng } from '../internal/Rng.js';

// Unique per-platform seed offset — keeps Everflow's RNG stream disjoint.
const SEED_OFFSET = 0x45_46_4c_4f; // "EFLO"

const HIGH_VALUE_MULT = 1.6;

const AFFILIATE_NAMES = [
  'MediaBridge LLC',
  'PulseLeads Inc',
  'SkyNet Affiliates',
  'PromoHub',
  'LeadStream Co'
] as const;

// Converts postback truth to Everflow's Status vocabulary.
class Status {
  static map(truth: Scenario.PostbackStatusType): string {
    if (truth === 'approved') {
      return 'Approved';
    }
    if (truth === 'rejected' || truth === 'disqualified') {
      return 'Rejected';
    }
    return 'Pending';
  }
}

const isPhoenixEvening = (epochMs: number, utcOffsetMinutes: number): boolean => {
  const localHour = Dates.localHour({ 'epochMs': epochMs, 'offsetMinutes': utcOffsetMinutes });
  return localHour >= 18 && localHour <= 22;
};

const emitRows = async function* (input: {
  readonly 'options': ResolvedOptions.Type;
  readonly 'scenario': Scenario.DataType;
}): AsyncGenerator<RawRow.Type> {
  // Yield a microtask tick so callers receive a true AsyncIterable.
  await Promise.resolve();

  const { options, scenario } = input;
  const rng = Rng.create({ 'seed': options.seed + SEED_OFFSET });
  const chaos = options.chaos;

  // Per-run optional-field emptiness rate — sampled once, applied to every optional column.
  const emptyRate = Breakdown.resolveEmptyRate({ 'emptyRateMax': options.emptyRateMax, 'emptyRateMin': options.emptyRateMin, 'override': options.blankFillRate, 'rng': rng });

  const clicks = scenario.clicksForPlatform('everflow');
  const campaignMap = new Map(
    scenario.campaigns.map((c) => {
      return [c.campaignId, c];
    })
  );

  let emitted = 0;
  const target = options.count;

  for (const click of clicks) {
    if (emitted >= target) {
      break;
    }

    const truth = scenario.postbackTruthFor(click.clickId);
    const status = Status.map(truth);

    const campaign = campaignMap.get(click.campaignId);
    const offerId = campaign?.offerId ?? 'offer_01_auto';
    const offerName = campaign?.campaignName ?? 'Unknown Offer';

    const phoenixEvening = click.geoIdx === 0
      && isPhoenixEvening(click.epochMs, scenario.geos[0]?.utcOffsetMinutes ?? -420);

    const payoutBase = rng.float({ 'max': options.payoutMax, 'min': options.payoutMin });
    const revenueBase = rng.float({ 'max': options.revenueMax, 'min': options.revenueMin });

    let rawPayout: number;
    let rawRevenue: number;
    if (status !== 'Approved') {
      rawPayout = 0.0;
      rawRevenue = 0.0;
    } else {
      rawPayout = phoenixEvening ? payoutBase * HIGH_VALUE_MULT : payoutBase;
      const schemaRevenue = phoenixEvening ? revenueBase * HIGH_VALUE_MULT : revenueBase;
      rawRevenue = Math.max(schemaRevenue, rawPayout);
    }

    const conversionDelayMs = rng.int({ 'max': 90 * 60_000, 'min': 5 * 60_000 });
    const conversionEpochMs = click.epochMs + conversionDelayMs;

    // Approval timestamp — emitted only for approved conversions.
    // Delay is 1–48 h after conversion, so latency is non-trivial and varies per row.
    const approvalDelayMs = truth === 'approved'
      ? rng.int({ 'max': 48 * 60 * 60_000, 'min': 60 * 60_000 })
      : 0;
    const approvalDate = truth === 'approved'
      ? Dates.format({ 'epochMs': conversionEpochMs + approvalDelayMs, 'offsetMinutes': 0, 'rng': rng, 'style': 'iso_datetime_z' })
      : null;

    const conversionId = `ev_${rng.int({ 'max': 9_999_999, 'min': 1_000_000 })}`;
    const affiliateId = rng.int({ 'max': 9999, 'min': 1000 });
    const affiliateName = rng.pick({ 'items': AFFILIATE_NAMES });

    // ── Geo / device / IP — per-click, shared across click_fact and postback_fact ──
    // Geo resolved from scenario's campaign-anchored geoIdx so country, city,
    // region, and zip are coherent with the click's lat/lng coordinates.
    const scenGeo = scenario.geos[click.geoIdx];
    const device = rng.pick({ 'items': Breakdown.DEVICE_POOL });
    const ip = Breakdown.ipv4({ 'rng': rng });

    // OPTIONAL geo/device/IP columns — emptied at per-run rate.
    const geoCountry = Chaos.maybeDrop({ 'probability': emptyRate, 'rng': rng, 'value': scenGeo?.country ?? '' });
    const geoRegion = Chaos.maybeDrop({ 'probability': emptyRate, 'rng': rng, 'value': scenGeo?.region ?? '' });
    const geoCity = Chaos.maybeDrop({ 'probability': emptyRate, 'rng': rng, 'value': scenGeo?.city ?? '' });
    const geoZip = Chaos.maybeDrop({ 'probability': emptyRate, 'rng': rng, 'value': scenGeo?.zip ?? '' });
    const geoDevice = Chaos.maybeDrop({ 'probability': emptyRate, 'rng': rng, 'value': device });
    const geoIp = Chaos.maybeDrop({ 'probability': emptyRate, 'rng': rng, 'value': ip });

    const payoutCell = (chaos > 0 && rng.bool({ 'probability': chaos * 0.2 }))
      ? Chaos.garbleNumber({ 'rng': rng, 'value': rawPayout })
      : rawPayout.toFixed(2);

    const revenueCell = (chaos > 0 && rng.bool({ 'probability': chaos * 0.2 }))
      ? Chaos.garbleNumber({ 'rng': rng, 'value': rawRevenue })
      : rawRevenue.toFixed(2);

    // REQUIRED sub-parameter (campaign join key — never dropped).
    const sub1 = click.campaignId;

    // OPTIONAL sub-parameters — emptied at per-run rate.
    const sub2 = Chaos.maybeDrop({ 'probability': emptyRate, 'rng': rng, 'value': click.clickId });
    const sub3 = Chaos.maybeDrop({ 'probability': emptyRate, 'rng': rng, 'value': click.subid });
    const sub4 = Chaos.maybeDrop({
      'probability': emptyRate,
      'rng': rng,
      'value': `trf_${String(rng.int({ 'max': 999, 'min': 100 }))}`
    });
    const sub5 = Chaos.maybeDrop({
      'probability': emptyRate,
      'rng': rng,
      'value': `cre_${String(rng.int({ 'max': 999, 'min': 100 }))}`
    });

    const clickDate = Dates.mixedFormat({
      'epochMs': click.epochMs,
      'offsetMinutes': scenario.offsetMinutes,
      'rng': rng,
      'styles': ['iso_datetime_z', 'sql', 'us_slash']
    });
    const convDate = Dates.mixedFormat({
      'epochMs': conversionEpochMs,
      'offsetMinutes': scenario.offsetMinutes,
      'rng': rng,
      'styles': ['iso_datetime_z', 'sql', 'us_slash']
    });

    // Standalone click row — Conversion Date is empty so the adapter classifies
    // this as click_fact. All conversion-specific fields are null/empty.
    yield {
      'Affiliate': affiliateName,
      'Affiliate ID': affiliateId,
      'Approval Date': null,
      'City': geoCity,
      'Click Date': clickDate,
      'Conversion Date': null,
      'Conversion ID': null,
      'Country': geoCountry,
      'Currency': 'USD',
      'Device': geoDevice,
      'IP': geoIp,
      'Latitude': click.lat,
      'Longitude': click.lng,
      'Offer': offerName,
      'Offer ID': offerId,
      'Payout': null,
      'Region (State)': geoRegion,
      'Revenue': null,
      'Status': null,
      'Sub1': sub1,
      'Sub2': sub2,
      'Sub3': sub3,
      'Sub4': sub4,
      'Sub5': sub5,
      'Transaction ID': click.transactionId,
      'Zip': geoZip
    };
    emitted += 1;

    if (emitted >= target) {
      break;
    }

    // Conversion row — both Click Date and Conversion Date present; adapter
    // classifies this as postback_fact. Approval Date is set for approved rows.
    yield {
      'Affiliate': affiliateName,
      'Affiliate ID': affiliateId,
      'Approval Date': approvalDate,
      'City': geoCity,
      'Click Date': clickDate,
      'Conversion Date': convDate,
      'Conversion ID': conversionId,
      'Country': geoCountry,
      'Currency': 'USD',
      'Device': geoDevice,
      'IP': geoIp,
      'Latitude': click.lat,
      'Longitude': click.lng,
      'Offer': offerName,
      'Offer ID': offerId,
      'Payout': payoutCell,
      'Region (State)': geoRegion,
      'Revenue': revenueCell,
      'Status': status,
      'Sub1': sub1,
      'Sub2': sub2,
      'Sub3': sub3,
      'Sub4': sub4,
      'Sub5': sub5,
      'Transaction ID': click.transactionId,
      'Zip': geoZip
    };
    emitted += 1;

    // Chaos: duplicate row (status=Pending, 0.00 payout, no approval)
    if (chaos > 0 && rng.bool({ 'probability': chaos * 0.06 }) && emitted < target) {
      yield {
        'Affiliate': affiliateName,
        'Affiliate ID': affiliateId,
        'Approval Date': null,
        'City': geoCity,
        'Click Date': clickDate,
        'Conversion Date': convDate,
        'Conversion ID': `${conversionId}_dup`,
        'Country': geoCountry,
        'Currency': 'USD',
        'Device': geoDevice,
        'IP': geoIp,
        'Latitude': click.lat,
        'Longitude': click.lng,
        'Offer': offerName,
        'Offer ID': offerId,
        'Payout': '0.00',
        'Region (State)': geoRegion,
        'Revenue': '0.00',
        'Status': 'Pending',
        'Sub1': sub1,
        'Sub2': sub2,
        'Sub3': sub3,
        'Sub4': sub4,
        'Sub5': sub5,
        'Transaction ID': click.transactionId,
        'Zip': geoZip
      };
      emitted += 1;
    }
  }
};

export namespace Everflow {
  export const generator: PlatformGenerator.Type = {
    'baseFilename': 'everflow_conversions_export',
    'format': 'csv',
    'id': 'everflow',
    'label': 'Everflow',
    'mimeType': 'text/csv',
    'recordTypes': ['postback_fact', 'click_fact'],
    'rows': emitRows
  };
}
