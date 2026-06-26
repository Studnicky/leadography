/**
 * Tune — mock generator for TUNE (HasOffers) Stats.getReport JSON exports.
 * Produces postback_fact rows as flat objects with dotted Stat.* keys.
 *
 * Real TUNE API envelope (not emitted by the row model — registry wave wraps it):
 *   { "response": { "status": 1, "httpStatus": 200,
 *       "data": { "count": N, "data": [ { "Stat": { ... } } ] } } }
 * Each row here is a FLAT object whose keys are the dotted names from the
 * nested Stat sub-object, e.g. "Stat.datetime", "Stat.offer_id", etc.
 *
 * Three planted findings flow through:
 *   Finding 1 — rottenPublisherSubid → Stat.conversion_status = "rejected".
 *   Finding 2 — Phoenix geo in local evening (18–22 h) → Stat.conversion_status =
 *               "approved" with elevated Stat.payout / Stat.revenue.
 *   Finding 3 — lyingCampaignId → Stat.conversion_status = "rejected"
 *               (disqualified mapped to rejected in TUNE's vocabulary).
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

// Unique per-platform seed offset
const SEED_OFFSET = 0x54_55_4e_45; // "TUNE"

const HIGH_VALUE_MULT = 1.6;

const AFFILIATE_IDS = [1001, 1042, 1078, 1113, 1200] as const;

// Converts postback truth to TUNE's lowercase conversion_status vocabulary.
class Status {
  static map(truth: Scenario.PostbackStatusType): string {
    if (truth === 'approved') {
      return 'approved';
    }
    if (truth === 'rejected' || truth === 'disqualified') {
      return 'rejected';
    }
    return 'pending';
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

  const clicks = scenario.clicksForPlatform('tune');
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

    const phoenixEvening = click.geoIdx === 0
      && isPhoenixEvening(click.epochMs, scenario.geos[0]?.utcOffsetMinutes ?? -420);

    const payoutBase = values.number({ 'schema': FieldSchemas.payout });
    const revenueBase = values.number({ 'schema': FieldSchemas.revenue });

    let rawPayout: number;
    let rawRevenue: number;
    if (status !== 'approved') {
      rawPayout = 0.0;
      rawRevenue = 0.0;
    } else {
      rawPayout = phoenixEvening ? payoutBase * HIGH_VALUE_MULT : payoutBase;
      const schemaRevenue = phoenixEvening ? revenueBase * HIGH_VALUE_MULT : revenueBase;
      rawRevenue = Math.max(schemaRevenue, rawPayout);
    }

    const affiliateId = rng.pick({ 'items': AFFILIATE_IDS });

    const statDatetime = Dates.mixedFormat({
      'epochMs': click.epochMs,
      'offsetMinutes': scenario.offsetMinutes,
      'rng': rng,
      'styles': ['iso_datetime_z', 'sql']
    });

    const payoutCell = (chaos > 0 && rng.bool({ 'probability': chaos * 0.15 }))
      ? Chaos.garbleNumber({ 'rng': rng, 'value': rawPayout })
      : rawPayout.toFixed(2);

    const revenueCell = (chaos > 0 && rng.bool({ 'probability': chaos * 0.15 }))
      ? Chaos.garbleNumber({ 'rng': rng, 'value': rawRevenue })
      : rawRevenue.toFixed(2);

    const affSub = Chaos.maybeDrop({
      'probability': chaos * 0.06,
      'rng': rng,
      'value': click.clickId
    });
    const affSub2 = Chaos.maybeDrop({
      'probability': chaos * 0.1,
      'rng': rng,
      'value': click.subid
    });
    const advertiserSub = Chaos.maybeDrop({
      'probability': chaos * 0.06,
      'rng': rng,
      'value': click.campaignId
    });

    const statusCell = (chaos > 0 && rng.bool({ 'probability': chaos * 0.1 }))
      ? Chaos.varyCase({ 'rng': rng, 'value': status })
      : status;

    yield {
      'Stat.advertiser_sub': advertiserSub,
      'Stat.aff_sub': affSub,
      'Stat.aff_sub2': affSub2,
      'Stat.aff_sub3': null,
      'Stat.affiliate_id': affiliateId,
      'Stat.affiliate_info1': click.transactionId,
      'Stat.conversion_status': statusCell,
      'Stat.currency': 'USD',
      'Stat.datetime': statDatetime,
      'Stat.offer_id': offerId,
      'Stat.payout': payoutCell,
      'Stat.revenue': revenueCell
    };
    emitted += 1;
  }
};

export namespace Tune {
  export const generator: PlatformGenerator.Type = {
    'baseFilename': 'tune_stats_report',
    'format': 'json',
    'id': 'tune',
    'label': 'TUNE (HasOffers)',
    'mimeType': 'application/json',
    'recordKinds': ['postback_fact'],
    'rows': emitRows
  };
}
