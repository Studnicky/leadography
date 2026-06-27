/**
 * Everflow — mock generator for Everflow conversion report CSV exports.
 * Produces postback_fact + click_fact rows in the vendor's native column order.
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

import { Chaos } from '../internal/Chaos.js';
import { Dates } from '../internal/Dates.js';
import { Rng } from '../internal/Rng.js';
import { Values } from '../internal/Values.js';
import { FieldSchemas } from '../schemas/FieldSchemas.js';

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
  const localMs = epochMs + utcOffsetMinutes * 60_000;
  const localHour = new Date(localMs).getUTCHours();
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
  const values = Values.create({ 'rng': rng });
  const chaos = options.chaos;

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

    const payoutBase = values.number({ 'schema': FieldSchemas.payout });
    const revenueBase = values.number({ 'schema': FieldSchemas.revenue });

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

    const conversionId = `ev_${rng.int({ 'max': 9_999_999, 'min': 1_000_000 })}`;
    const affiliateId = rng.int({ 'max': 9999, 'min': 1000 });
    const affiliateName = rng.pick({ 'items': AFFILIATE_NAMES });

    const payoutCell = (chaos > 0 && rng.bool({ 'probability': chaos * 0.2 }))
      ? Chaos.garbleNumber({ 'rng': rng, 'value': rawPayout })
      : rawPayout.toFixed(2);

    const revenueCell = (chaos > 0 && rng.bool({ 'probability': chaos * 0.2 }))
      ? Chaos.garbleNumber({ 'rng': rng, 'value': rawRevenue })
      : rawRevenue.toFixed(2);

    const sub1 = Chaos.maybeDrop({
      'probability': chaos * 0.08,
      'rng': rng,
      'value': click.campaignId
    });
    const sub2 = Chaos.maybeDrop({
      'probability': chaos * 0.05,
      'rng': rng,
      'value': click.clickId
    });
    const sub3 = Chaos.maybeDrop({
      'probability': chaos * 0.12,
      'rng': rng,
      'value': click.subid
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

    yield {
      'Affiliate': affiliateName,
      'Affiliate ID': affiliateId,
      'Click Date': clickDate,
      'Conversion Date': convDate,
      'Conversion ID': conversionId,
      'Currency': 'USD',
      'Offer': offerName,
      'Offer ID': offerId,
      'Payout': payoutCell,
      'Revenue': revenueCell,
      'Status': status,
      'Sub1': sub1,
      'Sub2': sub2,
      'Sub3': sub3,
      'Sub4': null,
      'Sub5': null,
      'Transaction ID': click.transactionId
    };
    emitted += 1;

    // Chaos: duplicate row (status=Pending, 0.00 payout)
    if (chaos > 0 && rng.bool({ 'probability': chaos * 0.06 }) && emitted < target) {
      yield {
        'Affiliate': affiliateName,
        'Affiliate ID': affiliateId,
        'Click Date': clickDate,
        'Conversion Date': convDate,
        'Conversion ID': `${conversionId}_dup`,
        'Currency': 'USD',
        'Offer': offerName,
        'Offer ID': offerId,
        'Payout': '0.00',
        'Revenue': '0.00',
        'Status': 'Pending',
        'Sub1': sub1,
        'Sub2': sub2,
        'Sub3': sub3,
        'Sub4': null,
        'Sub5': null,
        'Transaction ID': click.transactionId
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
