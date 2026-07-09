/**
 * Hubspot — mock generator for HubSpot Contacts CSV exports.
 * Produces lead_fact + quality_fact rows in the vendor's native column format.
 * Three planted findings flow through:
 *   Finding 1 — rottenPublisherSubid → Lead Quality=low, Lead Status=UNQUALIFIED.
 *   Finding 2 — Phoenix geo in local evening (18–22 h) → QUALIFIED leads, elevated Deal Value.
 *   Finding 3 — lyingCampaignId → Duplicate Contact=true, mostly UNQUALIFIED.
 * Real envelope: flat CSV with HubSpot property label headers (Title Case + custom fields).
 *
 * Person identity is derived from the numeric index embedded in clickId, seeded with
 * PERSON_SEED_OFFSET. All four CRM/ESP generators (HubSpot, HighLevel, Klaviyo, Mailchimp)
 * share this constant so the same click produces the same name/email/phone across files,
 * enabling cross-platform identity-resolution without a shared lookup table.
 *
 * @module
 */

import type { Scenario } from '../scenario/Scenario.js';
import type { PlatformGenerator } from '../types/PlatformGenerator.js';
import type { RawRow } from '../types/RawRow.js';
import type { ResolvedOptions } from '../types/ResolvedOptions.js';

import { Chaos } from '../internal/Chaos.js';
import { Dates } from '../internal/Dates.js';
import { GeoOffset } from '../internal/GeoOffset.js';
import { PersonIdentity } from '../internal/PersonIdentity.js';
import { Rng } from '../internal/Rng.js';

// Unique per-platform seed offset — keeps HubSpot's formatting RNG stream disjoint.
const CONTACT_OWNERS = [
  'alex.morgan@company.com',
  'casey.rivera@company.com',
  'jamie.chen@company.com',
  'morgan.lee@company.com',
  'riley.kim@company.com'
] as const;

const HIGH_VALUE_MULT = 2.5;

const SEED_OFFSET = 0x48_53_50_54; // "HSPT"

const SOURCE_MAP: Record<string, string> = {
  'google': 'PAID_SEARCH',
  'meta': 'PAID_SOCIAL',
  'taboola': 'PAID_OTHER',
  'tiktok': 'PAID_SOCIAL'
};

const emitRows = async function* (input: {
  readonly 'options': ResolvedOptions.Type;
  readonly 'scenario': Scenario.DataType;
}): AsyncIterable<RawRow.Type> {
  const { options, scenario } = input;
  // await ensures this async generator composes correctly with async pipelines.
  const rng = await Promise.resolve(Rng.create({ 'seed': options.seed + SEED_OFFSET }));
  const chaos = options.chaos;

  const clicks = scenario.clicksForPlatform('hubspot');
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
    const geo = scenario.geos[click.geoIdx];
    if (geo === undefined) {
      continue;
    }

    const isRotten = click.subid === scenario.rottenPublisherSubid;
    const isLying = click.campaignId === scenario.lyingCampaignId;
    const phoenixEvening = click.geoIdx === scenario.highValueGeoIdx
      && Dates.isPhoenixEvening(click.epochMs, geo.utcOffsetMinutes);

    // Person identity — deterministic per clickId, shared derivation with other CRM/ESP files.
    const { baseEmail, firstName, lastName, personIdx, 'phone': basePhone, prng } = PersonIdentity.derive({
      'clickId': click.clickId,
      'phoneFormat': 'parens'
    });

    // Quality signals from findings
    const emailValid = isRotten ? prng.bool({ 'probability': 0.3 }) : prng.bool({ 'probability': 0.92 });
    const phoneValid = isRotten ? prng.bool({ 'probability': 0.25 }) : prng.bool({ 'probability': 0.88 });

    // Lead geo offset: CRM form address diverges from click IP by a few km.
    // Uses click.lat/click.lng (campaign-anchored coords) so the lead record
    // lands in the same geohash-3 cell as the affiliate postback for this click.
    // Drawn from prng (not rng) — keeps the main rng stream (Deal Value, etc.) unchanged.
    const leadGeo = GeoOffset.lead(click.lat, click.lng, prng);

    const isDuplicate = isLying ? rng.bool({ 'probability': 0.7 }) : rng.bool({ 'probability': 0.04 });

    // Lead quality tier
    let leadQuality: string;
    if (phoenixEvening && truth === 'approved') {
      leadQuality = 'high';
    } else if (isRotten || isLying || truth === 'rejected' || truth === 'disqualified') {
      leadQuality = 'low';
    } else if (truth === 'approved') {
      leadQuality = 'medium';
    } else {
      leadQuality = 'low';
    }

    // Lifecycle stage
    let lifecycleStage: string;
    if (truth === 'approved' && phoenixEvening) {
      lifecycleStage = 'customer';
    } else if (truth === 'approved') {
      lifecycleStage = rng.pick({ 'items': ['marketingqualifiedlead', 'salesqualifiedlead'] });
    } else if (truth === 'pending') {
      lifecycleStage = 'lead';
    } else {
      lifecycleStage = 'lead';
    }

    // Lead status
    let leadStatus: string;
    if (isRotten || truth === 'disqualified') {
      leadStatus = 'UNQUALIFIED';
    } else if (isLying) {
      leadStatus = isDuplicate ? 'BAD_TIMING' : 'UNQUALIFIED';
    } else if (truth === 'approved' && phoenixEvening) {
      leadStatus = 'QUALIFIED';
    } else if (truth === 'approved') {
      leadStatus = rng.pick({ 'items': ['QUALIFIED', 'OPEN'] });
    } else if (truth === 'pending') {
      leadStatus = rng.pick({ 'items': ['NEW', 'OPEN'] });
    } else {
      leadStatus = 'OPEN';
    }

    // Deal value — base drawn from revenue range; Finding 2 multiplier applied on top.
    const campaign = campaignMap.get(click.campaignId);
    const baseDeal = rng.float({ 'max': options.revenueMax, 'min': options.revenueMin });
    const approvedDeal = phoenixEvening ? baseDeal * HIGH_VALUE_MULT : baseDeal;
    const rawDeal = truth === 'approved' ? approvedDeal : 0;

    // Traffic source
    const campPlatform = campaign?.platform ?? 'meta';
    const trafficSource = SOURCE_MAP[campPlatform] ?? 'PAID_OTHER';
    const drillDown1 = campaign?.campaignName ?? '';

    // Chaos: garble email/phone
    const emailCell = (chaos > 0 && rng.bool({ 'probability': chaos * 0.12 }))
      ? Chaos.corruptCell({ 'rng': rng, 'value': baseEmail })
      : baseEmail;
    const phoneCell = (chaos > 0 && rng.bool({ 'probability': chaos * 0.15 }))
      ? Chaos.corruptCell({ 'rng': rng, 'value': basePhone })
      : basePhone;

    // Boolean encoding chaos — HubSpot exports inconsistently encode booleans
    const boolEncodings = ['TRUE', 'true', 'yes', '1'] as const;
    const falseBoolEncodings = ['FALSE', 'false', 'no', '0'] as const;
    const emailValidCell = Chaos.maybeDrop({
      'probability': chaos * 0.06,
      'rng': rng,
      'value': Chaos.encodeBool({ 'falsy': falseBoolEncodings, 'rng': rng, 'truthy': boolEncodings, 'value': emailValid })
    });
    const phoneValidCell = Chaos.maybeDrop({
      'probability': chaos * 0.06,
      'rng': rng,
      'value': Chaos.encodeBool({ 'falsy': falseBoolEncodings, 'rng': rng, 'truthy': boolEncodings, 'value': phoneValid })
    });
    const dupCell = Chaos.encodeBool({ 'falsy': falseBoolEncodings, 'rng': rng, 'truthy': boolEncodings, 'value': isDuplicate });

    const createDate = Dates.mixedFormat({
      'epochMs': click.epochMs,
      'offsetMinutes': scenario.offsetMinutes,
      'rng': rng,
      'styles': ['iso_datetime_z', 'iso_date', 'sql']
    });

    const dealCell = (chaos > 0 && rng.bool({ 'probability': chaos * 0.15 }))
      ? Chaos.garbleNumber({ 'rng': rng, 'value': rawDeal })
      : rawDeal.toFixed(2);

    const owner = Chaos.maybeDrop({
      'probability': chaos * 0.08,
      'rng': rng,
      'value': rng.pick({ 'items': CONTACT_OWNERS })
    });

    const recordId = String(1_000_000 + personIdx);

    // Row keys sorted alphabetically (perfectionist/sort-objects).
    // Vendor column order is maintained in the consuming CSV serializer's headers array.
    const row: RawRow.Type = {
      'City': Chaos.maybeDrop({ 'probability': chaos * 0.05, 'rng': rng, 'value': geo.city }),
      'Contact owner': owner,
      'Country/Region': geo.country,
      'Create Date': createDate,
      'Deal Value': dealCell,
      'Duplicate Contact': dupCell,
      'Email': Chaos.maybeDrop({ 'probability': chaos * 0.04, 'rng': rng, 'value': emailCell }),
      'Email Validation Status': emailValidCell,
      'fbclid': Chaos.maybeDrop({ 'probability': chaos * 0.05, 'rng': rng, 'value': click.fbclid }),
      'First Name': Chaos.maybeDrop({ 'probability': chaos * 0.03, 'rng': rng, 'value': firstName }),
      'gclid': Chaos.maybeDrop({ 'probability': chaos * 0.05, 'rng': rng, 'value': click.gclid }),
      'Last Name': Chaos.maybeDrop({ 'probability': chaos * 0.03, 'rng': rng, 'value': lastName }),
      'Latitude': leadGeo.lat,
      'Lead Quality': Chaos.maybeDrop({ 'probability': chaos * 0.05, 'rng': rng, 'value': leadQuality }),
      'Lead Status': leadStatus,
      'Lifecycle Stage': lifecycleStage,
      'Longitude': leadGeo.lng,
      'Original Traffic Source': trafficSource,
      'Original Traffic Source Drill-Down 1': Chaos.maybeDrop({ 'probability': chaos * 0.1, 'rng': rng, 'value': drillDown1 }),
      'Phone Number': Chaos.maybeDrop({ 'probability': chaos * 0.06, 'rng': rng, 'value': phoneCell }),
      'Phone Validation Status': phoneValidCell,
      'Postal Code': Chaos.maybeDrop({ 'probability': chaos * 0.07, 'rng': rng, 'value': geo.zip }),
      'Record ID': recordId,
      'State/Region': geo.region
    };

    yield row;
    emitted += 1;
  }
};

export namespace Hubspot {
  export const generator: PlatformGenerator.Type = {
    'baseFilename': 'hubspot_contacts_export',
    'format': 'csv',
    'id': 'hubspot',
    'label': 'HubSpot',
    'mimeType': 'text/csv',
    'recordTypes': ['lead_fact', 'quality_fact'],
    'rows': (input) => {
      const result = emitRows(input);
      return result;
    }
  };
}
