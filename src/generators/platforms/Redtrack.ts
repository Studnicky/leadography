/**
 * Redtrack — mock generator for RedTrack conversion/click log NDJSON exports.
 * Produces click_fact + postback_fact rows as one JSON object per line.
 * Emits a click record followed by a conversion record for each scenario click.
 *
 * Three planted findings flow through:
 *   Finding 1 — rottenPublisherSubid → status=DECLINED, payout/revenue=0.
 *   Finding 2 — Phoenix geo in local evening (18–22 h) → status=APPROVED with
 *               elevated payout/revenue to surface the geo×daypart signal.
 *   Finding 3 — lyingCampaignId → status=DECLINED (disqualified→DECLINED).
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
const SEED_OFFSET = 0x52_54_52_4b; // "RTRK"

const HIGH_VALUE_MULT = 1.6;

const OS_VALUES = ['Windows', 'macOS', 'Android', 'iOS', 'Linux'] as const;

// Converts postback truth to RedTrack's UPPERCASE status vocabulary.
class Status {
  static map(truth: Scenario.PostbackStatusType): string {
    if (truth === 'approved') {
      return 'APPROVED';
    }
    if (truth === 'rejected' || truth === 'disqualified') {
      return 'DECLINED';
    }
    return 'PENDING';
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

  const emptyRate = Breakdown.resolveEmptyRate({ 'emptyRateMax': options.emptyRateMax, 'emptyRateMin': options.emptyRateMin, 'override': options.blankFillRate, 'rng': rng });

  const clicks = scenario.clicksForPlatform('redtrack');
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

    const campaign = campaignMap.get(click.campaignId);
    const offerId = campaign?.offerId ?? 'offer_01_auto';
    const offerName = campaign?.campaignName ?? 'Unknown Offer';
    const campaignName = campaign?.campaignName ?? 'Unknown Campaign';

    const scenGeo = scenario.geos[click.geoIdx];
    const country = scenGeo?.country ?? '';
    const region = Chaos.maybeDrop({ 'probability': emptyRate, 'rng': rng, 'value': scenGeo?.region ?? '' });
    const city = Chaos.maybeDrop({ 'probability': emptyRate, 'rng': rng, 'value': scenGeo?.city ?? '' });
    const postal = Chaos.maybeDrop({ 'probability': emptyRate, 'rng': rng, 'value': scenGeo?.zip ?? '' });

    const osValue = Chaos.maybeDrop({ 'probability': emptyRate, 'rng': rng, 'value': rng.pick({ 'items': OS_VALUES }) });

    const rawIp = Breakdown.ipv4({ 'rng': rng });
    const ip = (chaos > 0 && rng.bool({ 'probability': chaos * 0.08 }))
      ? Chaos.corruptCell({ 'rng': rng, 'value': rawIp })
      : rawIp;

    const clickDatetime = Dates.mixedFormat({
      'epochMs': click.epochMs,
      'offsetMinutes': scenario.offsetMinutes,
      'rng': rng,
      'styles': ['iso_datetime_z', 'sql', 'iso_offset']
    });

    // Click record — payout/status are empty on raw click events
    yield {
      'campaign': campaignName,
      'campaign_id': click.campaignId,
      'city': city,
      'clickid': click.clickId,
      'country': country,
      'datetime': clickDatetime,
      'device': click.device,
      'ip': ip,
      'latitude': click.lat,
      'longitude': click.lng,
      'offer': offerName,
      'offer_id': offerId,
      'os': osValue,
      'payout': '',
      'postal': postal,
      'region': region,
      'revenue': '',
      'source': click.subid,
      'status': '',
      'sub1': click.subid,
      'sub2': Chaos.maybeDrop({ 'probability': emptyRate, 'rng': rng, 'value': null }),
      'sub3': Chaos.maybeDrop({ 'probability': emptyRate, 'rng': rng, 'value': null }),
      'type': 'click'
    };
    emitted += 1;

    if (emitted >= target) {
      break;
    }

    // Conversion record
    const truth = scenario.postbackTruthFor(click.clickId);
    const status = Status.map(truth);

    const phoenixEvening = click.geoIdx === 0
      && isPhoenixEvening(click.epochMs, scenario.geos[0]?.utcOffsetMinutes ?? -420);

    const payoutBase = rng.float({ 'max': options.payoutMax, 'min': options.payoutMin });
    const revenueBase = rng.float({ 'max': options.revenueMax, 'min': options.revenueMin });

    let rawPayout: number;
    let rawRevenue: number;
    if (status !== 'APPROVED') {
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
    // Delay is 1–48 h after conversion so latency is non-trivial and varies per row.
    const approvalDelayMs = truth === 'approved'
      ? rng.int({ 'max': 48 * 60 * 60_000, 'min': 60 * 60_000 })
      : 0;
    const approvedAt = truth === 'approved'
      ? Dates.format({ 'epochMs': conversionEpochMs + approvalDelayMs, 'offsetMinutes': 0, 'rng': rng, 'style': 'iso_datetime_z' })
      : null;

    const convDatetime = Dates.mixedFormat({
      'epochMs': conversionEpochMs,
      'offsetMinutes': scenario.offsetMinutes,
      'rng': rng,
      'styles': ['iso_datetime_z', 'sql', 'iso_offset']
    });

    const payoutCell = (chaos > 0 && rng.bool({ 'probability': chaos * 0.15 }))
      ? Chaos.garbleNumber({ 'rng': rng, 'value': rawPayout })
      : rawPayout.toFixed(2);

    const revenueCell = (chaos > 0 && rng.bool({ 'probability': chaos * 0.15 }))
      ? Chaos.garbleNumber({ 'rng': rng, 'value': rawRevenue })
      : rawRevenue.toFixed(2);

    const statusCell = (chaos > 0 && rng.bool({ 'probability': chaos * 0.08 }))
      ? Chaos.varyCase({ 'rng': rng, 'value': status })
      : status;

    yield {
      'approved_at': approvedAt,
      'campaign': campaignName,
      'campaign_id': click.campaignId,
      'city': city,
      'clickid': click.clickId,
      'country': country,
      'datetime': convDatetime,
      'device': click.device,
      'ip': ip,
      'latitude': click.lat,
      'longitude': click.lng,
      'offer': offerName,
      'offer_id': offerId,
      'os': osValue,
      'payout': payoutCell,
      'postal': postal,
      'region': region,
      'revenue': revenueCell,
      'source': click.subid,
      'status': statusCell,
      'sub1': click.subid,
      'sub2': Chaos.maybeDrop({ 'probability': emptyRate, 'rng': rng, 'value': null }),
      'sub3': Chaos.maybeDrop({ 'probability': emptyRate, 'rng': rng, 'value': null }),
      'type': 'conversion'
    };
    emitted += 1;
  }
};

export namespace Redtrack {
  export const generator: PlatformGenerator.Type = {
    'baseFilename': 'redtrack_conversions_export',
    'format': 'ndjson',
    'id': 'redtrack',
    'label': 'RedTrack',
    'mimeType': 'application/x-ndjson',
    'recordTypes': ['click_fact', 'postback_fact'],
    'rows': emitRows
  };
}
