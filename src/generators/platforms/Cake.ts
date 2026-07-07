/**
 * Cake — mock generator for CAKE conversion report CSV exports.
 * Produces postback_fact rows in the vendor's native column order.
 *
 * Full 22-column set matching a real CAKE conversion CSV export:
 *   Affiliate ID, Affiliate Name, Approval Date, City, Click Date,
 *   Conversion Date, Conversion ID, Conversion Status, Country, Device,
 *   Disposition, IP Address, Offer ID, Offer Name, Price Paid,
 *   Price Received, Region (State), Request Date, Request Session ID,
 *   Sub ID, Transaction ID, Zip
 *
 * Three planted findings flow through:
 *   Finding 1 — rottenPublisherSubid → Conversion Status=Rejected,
 *               Disposition=Invalid Phone, prices=0.00.
 *   Finding 2 — Phoenix geo in local evening (18–22 h) → Conversion Status=Approved
 *               with elevated Price Paid / Price Received.
 *   Finding 3 — lyingCampaignId → Conversion Status=Rejected,
 *               Disposition=Duplicate (disqualified→Rejected+Duplicate).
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

// Unique per-platform seed offset
const SEED_OFFSET = 0x43_41_4b_45; // "CAKE"

const HIGH_VALUE_MULT = 1.6;

const AFFILIATE_NAMES = [
  'MediaBridge LLC',
  'PulseLeads Inc',
  'SkyNet Affiliates',
  'PromoHub',
  'LeadStream Co'
] as const;

// Converts postback truth to CAKE's Conversion Status vocabulary.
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

// Maps postback truth to a CAKE Disposition reason string.
class Disposition {
  static map(truth: Scenario.PostbackStatusType): string {
    if (truth === 'approved') {
      return 'Valid';
    }
    if (truth === 'disqualified') {
      return 'Duplicate';
    }
    if (truth === 'rejected') {
      return 'Invalid Phone';
    }
    return 'Test Lead';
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

  // Sample the per-run optional-field emptiness rate once at init.
  const emptyRate = Breakdown.resolveEmptyRate({ 'emptyRateMax': options.emptyRateMax, 'emptyRateMin': options.emptyRateMin, 'override': options.blankFillRate, 'rng': rng });

  const clicks = scenario.clicksForPlatform('cake');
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
    const disposition = Disposition.map(truth);

    const campaign = campaignMap.get(click.campaignId);
    const offerId = campaign?.offerId ?? 'offer_01_auto';
    const offerName = campaign?.campaignName ?? 'Unknown Offer';

    // Geo — resolved from scenario's pre-assigned geo index for this click.
    const geoEntry = scenario.geos[click.geoIdx];
    const geoCity = geoEntry?.city ?? '';
    const geoCountry = geoEntry?.country ?? '';
    const geoRegion = geoEntry?.region ?? '';
    const geoZip = geoEntry?.zip ?? '';

    // Device — pre-assigned by the scenario.
    const deviceValue = click.device;

    // IP — generated fresh per click.
    const ipValue = Breakdown.ipv4({ 'rng': rng });

    const phoenixEvening = click.geoIdx === 0
      && isPhoenixEvening(click.epochMs, scenario.geos[0]?.utcOffsetMinutes ?? -420);

    const pricePaidBase = rng.float({ 'max': options.payoutMax, 'min': options.payoutMin });
    const priceReceivedBase = rng.float({ 'max': options.revenueMax, 'min': options.revenueMin });

    let rawPricePaid: number;
    let rawPriceReceived: number;
    if (status !== 'Approved') {
      rawPricePaid = 0.0;
      rawPriceReceived = 0.0;
    } else {
      rawPricePaid = phoenixEvening ? pricePaidBase * HIGH_VALUE_MULT : pricePaidBase;
      const schemaReceived = phoenixEvening ? priceReceivedBase * HIGH_VALUE_MULT : priceReceivedBase;
      rawPriceReceived = Math.max(schemaReceived, rawPricePaid);
    }

    const conversionDelayMs = rng.int({ 'max': 90 * 60_000, 'min': 5 * 60_000 });
    const conversionEpochMs = click.epochMs + conversionDelayMs;

    // Approval timestamp — emitted only for approved conversions.
    // Delay is 1–48 h after conversion so latency is non-trivial and varies per row.
    const approvalDelayMs = truth === 'approved'
      ? rng.int({ 'max': 48 * 60 * 60_000, 'min': 60 * 60_000 })
      : 0;
    const approvalDate = truth === 'approved'
      ? Dates.format({ 'epochMs': conversionEpochMs + approvalDelayMs, 'offsetMinutes': 0, 'rng': rng, 'style': 'iso_datetime_z' })
      : null;

    const conversionId = `ck_${rng.int({ 'max': 99_999_999, 'min': 10_000_000 })}`;
    const affiliateId = rng.int({ 'max': 9999, 'min': 1000 });
    const affiliateName = rng.pick({ 'items': AFFILIATE_NAMES });

    // Click Date — the click event timestamp (same epoch as Request Date).
    const clickDate = Chaos.maybeDrop({
      'probability': emptyRate,
      'rng': rng,
      'value': Dates.mixedFormat({
        'epochMs': click.epochMs,
        'offsetMinutes': scenario.offsetMinutes,
        'rng': rng,
        'styles': ['iso_datetime_z', 'sql', 'us_slash']
      })
    });

    const requestDate = Dates.mixedFormat({
      'epochMs': click.epochMs,
      'offsetMinutes': scenario.offsetMinutes,
      'rng': rng,
      'styles': ['iso_datetime_z', 'sql', 'us_slash']
    });
    const conversionDate = Dates.mixedFormat({
      'epochMs': conversionEpochMs,
      'offsetMinutes': scenario.offsetMinutes,
      'rng': rng,
      'styles': ['iso_datetime_z', 'sql', 'us_slash']
    });

    const pricePaidCell = (chaos > 0 && rng.bool({ 'probability': chaos * 0.15 }))
      ? Chaos.garbleNumber({ 'rng': rng, 'value': rawPricePaid })
      : rawPricePaid.toFixed(2);

    const priceReceivedCell = (chaos > 0 && rng.bool({ 'probability': chaos * 0.15 }))
      ? Chaos.garbleNumber({ 'rng': rng, 'value': rawPriceReceived })
      : rawPriceReceived.toFixed(2);

    // Optional fields — emptied at the per-run emptyRate.
    const subId = Chaos.maybeDrop({
      'probability': emptyRate,
      'rng': rng,
      'value': click.subid
    });
    const dispositionCell = Chaos.maybeDrop({
      'probability': emptyRate,
      'rng': rng,
      'value': disposition
    });
    const ipCell = Chaos.maybeDrop({
      'probability': emptyRate,
      'rng': rng,
      'value': ipValue
    });
    const countryCell = Chaos.maybeDrop({
      'probability': emptyRate,
      'rng': rng,
      'value': geoCountry
    });
    const regionCell = Chaos.maybeDrop({
      'probability': emptyRate,
      'rng': rng,
      'value': geoRegion
    });
    const cityCell = Chaos.maybeDrop({
      'probability': emptyRate,
      'rng': rng,
      'value': geoCity
    });
    const zipCell = Chaos.maybeDrop({
      'probability': emptyRate,
      'rng': rng,
      'value': geoZip
    });
    const deviceCell = Chaos.maybeDrop({
      'probability': emptyRate,
      'rng': rng,
      'value': deviceValue
    });

    yield {
      'Affiliate ID': affiliateId,
      'Affiliate Name': affiliateName,
      'Approval Date': approvalDate,
      'City': cityCell,
      'Click Date': clickDate,
      'Conversion Date': conversionDate,
      'Conversion ID': conversionId,
      'Conversion Status': status,
      'Country': countryCell,
      'Device': deviceCell,
      'Disposition': dispositionCell,
      'IP Address': ipCell,
      'Latitude': click.lat,
      'Longitude': click.lng,
      'Offer ID': offerId,
      'Offer Name': offerName,
      'Price Paid': pricePaidCell,
      'Price Received': priceReceivedCell,
      'Region (State)': regionCell,
      'Request Date': requestDate,
      'Request Session ID': click.clickId,
      'Sub ID': subId,
      'Transaction ID': click.transactionId,
      'Zip': zipCell
    };
    emitted += 1;

    // Chaos: inject a duplicate row (Pending, 0.00 prices, Disposition=Duplicate, no approval)
    if (chaos > 0 && rng.bool({ 'probability': chaos * 0.05 }) && emitted < target) {
      yield {
        'Affiliate ID': affiliateId,
        'Affiliate Name': affiliateName,
        'Approval Date': null,
        'City': cityCell,
        'Click Date': clickDate,
        'Conversion Date': conversionDate,
        'Conversion ID': `${conversionId}_dup`,
        'Conversion Status': 'Pending',
        'Country': countryCell,
        'Device': deviceCell,
        'Disposition': 'Duplicate',
        'IP Address': ipCell,
        'Latitude': click.lat,
        'Longitude': click.lng,
        'Offer ID': offerId,
        'Offer Name': offerName,
        'Price Paid': '0.00',
        'Price Received': '0.00',
        'Region (State)': regionCell,
        'Request Date': requestDate,
        'Request Session ID': click.clickId,
        'Sub ID': subId,
        'Transaction ID': click.transactionId,
        'Zip': zipCell
      };
      emitted += 1;
    }
  }
};

export namespace Cake {
  export const generator: PlatformGenerator.Type = {
    'baseFilename': 'cake_conversions_export',
    'format': 'csv',
    'id': 'cake',
    'label': 'CAKE',
    'mimeType': 'text/csv',
    'recordTypes': ['postback_fact'],
    'rows': emitRows
  };
}
