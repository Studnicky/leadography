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

import { Chaos } from '../internal/Chaos.js';
import { Dates } from '../internal/Dates.js';
import { Rng } from '../internal/Rng.js';
import { Values } from '../internal/Values.js';
import { FieldSchemas } from '../schemas/FieldSchemas.js';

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

// Generates a plausible IPv4 address with optional chaos corruption.
class Ip {
  static generate(rng: Rng.ApiType, chaos: number): string {
    const a = rng.int({ 'max': 254, 'min': 1 });
    const b = rng.int({ 'max': 254, 'min': 0 });
    const c = rng.int({ 'max': 254, 'min': 0 });
    const d = rng.int({ 'max': 254, 'min': 1 });
    const clean = `${String(a)}.${String(b)}.${String(c)}.${String(d)}`;
    if (chaos > 0 && rng.bool({ 'probability': chaos * 0.08 })) {
      return Chaos.corruptCell({ 'rng': rng, 'value': clean });
    }
    return clean;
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

    const geo = scenario.geos[click.geoIdx];
    const country = geo?.country ?? 'US';

    const campaign = campaignMap.get(click.campaignId);
    const offerId = campaign?.offerId ?? 'offer_01_auto';
    const offerName = campaign?.campaignName ?? 'Unknown Offer';
    const campaignName = campaign?.campaignName ?? 'Unknown Campaign';

    const osValue = rng.pick({ 'items': OS_VALUES });
    const ip = Ip.generate(rng, chaos);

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
      'clickid': click.clickId,
      'country': country,
      'datetime': clickDatetime,
      'device': click.device,
      'ip': ip,
      'offer': offerName,
      'offer_id': offerId,
      'os': osValue,
      'payout': '',
      'revenue': '',
      'source': click.subid,
      'status': '',
      'sub1': click.subid,
      'sub2': null,
      'sub3': null,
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

    const payoutBase = values.number({ 'schema': FieldSchemas.payout });
    const revenueBase = values.number({ 'schema': FieldSchemas.revenue });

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
      'campaign': campaignName,
      'campaign_id': click.campaignId,
      'clickid': click.clickId,
      'country': country,
      'datetime': convDatetime,
      'device': click.device,
      'ip': ip,
      'offer': offerName,
      'offer_id': offerId,
      'os': osValue,
      'payout': payoutCell,
      'revenue': revenueCell,
      'source': click.subid,
      'status': statusCell,
      'sub1': click.subid,
      'sub2': null,
      'sub3': null,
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
    'recordKinds': ['click_fact', 'postback_fact'],
    'rows': emitRows
  };
}
