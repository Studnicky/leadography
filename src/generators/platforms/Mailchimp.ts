/**
 * Mailchimp — mock generator for Mailchimp audience/unsubscribes CSV exports.
 * Produces quality_fact rows in the vendor's native UPPERCASE merge-tag column format.
 * Three planted findings flow through:
 *   Finding 1 — rottenPublisherSubid → UNSUB_REASON=ABUSE or MANUAL, low MEMBER_RATING.
 *   Finding 2 — Phoenix geo in local evening (18–22 h) → high MEMBER_RATING, no unsubscribe.
 *   Finding 3 — lyingCampaignId → NORMAL unsubscribes, low engagement ratings.
 * Real envelope: flat CSV. No click IDs; joins to CRM records via stable email address.
 *
 * Person identity is derived from the numeric index embedded in clickId, seeded with
 * PERSON_SEED_OFFSET. All four CRM/ESP generators (HubSpot, HighLevel, Klaviyo, Mailchimp)
 * share this constant so the same click produces the same name/email across files,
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
import { Rng } from '../internal/Rng.js';
import { Values } from '../internal/Values.js';
import { FieldSchemas } from '../schemas/FieldSchemas.js';

const EMAIL_DOMAINS = [
  'aol.com',
  'gmail.com',
  'hotmail.com',
  'icloud.com',
  'outlook.com',
  'yahoo.com'
] as const;

const FIRST_NAMES = [
  'Barbara', 'Christopher', 'David', 'James', 'Jennifer',
  'Jessica', 'John', 'Joseph', 'Karen', 'Linda',
  'Lisa', 'Mary', 'Michael', 'Patricia', 'Richard',
  'Robert', 'Sarah', 'Susan', 'Thomas', 'William'
] as const;

const LAST_NAMES = [
  'Anderson', 'Brown', 'Davis', 'Garcia', 'Gonzalez',
  'Hernandez', 'Jackson', 'Johnson', 'Jones', 'Lopez',
  'Martin', 'Martinez', 'Miller', 'Moore', 'Rodriguez',
  'Smith', 'Taylor', 'Thomas', 'Williams', 'Wilson'
] as const;

// Shared person identity seed — identical constant in HubSpot, HighLevel, Klaviyo, Mailchimp.
const PERSON_SEED_OFFSET = 0x4C_45_41_44; // "LEAD"

const PHONE_AREAS = ['206', '213', '305', '312', '404', '480', '602', '702', '718', '972'] as const;

const SEED_OFFSET = 0x4D_43_48_50; // "MCHP"

const isPhoenixEvening = (epochMs: number, utcOffsetMinutes: number): boolean => {
  const localMs = epochMs + utcOffsetMinutes * 60_000;
  const localHour = new Date(localMs).getUTCHours();
  return localHour >= 18 && localHour <= 22;
};

const emitRows = async function* (input: {
  readonly 'options': ResolvedOptions.Type;
  readonly 'scenario': Scenario.DataType;
}): AsyncIterable<RawRow.Type> {
  const { options, scenario } = input;
  // await ensures this async generator composes correctly with async pipelines.
  const rng = await Promise.resolve(Rng.create({ 'seed': options.seed + SEED_OFFSET }));
  const values = Values.create({ 'rng': rng });
  const chaos = options.chaos;

  const clicks = scenario.clicksForPlatform('mailchimp');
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
      && isPhoenixEvening(click.epochMs, geo.utcOffsetMinutes);

    // Person identity — deterministic per clickId, shared constant with other CRM/ESP files.
    const personIdx = parseInt(click.clickId.slice(4), 10);
    const prng = Rng.create({ 'seed': personIdx + PERSON_SEED_OFFSET });
    const firstName = prng.pick({ 'items': FIRST_NAMES });
    const lastName = prng.pick({ 'items': LAST_NAMES });
    const domain = prng.pick({ 'items': EMAIL_DOMAINS });
    const emailNum = prng.int({ 'max': 999, 'min': 1 });
    const email = `${firstName.toLowerCase()}.${lastName.toLowerCase()}${String(emailNum)}@${domain}`;

    // Consume prng calls to stay in sync with HubSpot/HighLevel (areaCode + lineNum)
    prng.pick({ 'items': PHONE_AREAS });
    prng.int({ 'max': 9999, 'min': 1000 });

    // Member rating (1–5): draw from canonical schema; remap to finding-appropriate tier
    // via zero-cost modular arithmetic (no additional rng calls).
    const rawRating = values.integer({ 'schema': FieldSchemas.memberRating });
    let memberRating: number;
    if (isRotten || truth === 'disqualified' || truth === 'rejected') {
      // F1: low tier [1, 2]
      memberRating = 1 + ((rawRating - 1) % 2);
    } else if (phoenixEvening && truth === 'approved') {
      // F2: high tier [4, 5]
      memberRating = 4 + ((rawRating - 1) % 2);
    } else if (isLying) {
      // F3: below-average tier [1, 3]
      memberRating = 1 + ((rawRating - 1) % 3);
    } else if (truth === 'approved') {
      // normal approved: mid-high tier [3, 4]
      memberRating = 3 + ((rawRating - 1) % 2);
    } else {
      // pending/other: mid tier [2, 3]
      memberRating = 2 + ((rawRating - 1) % 2);
    }

    // Unsubscribe signals from findings
    let unsubTime: string;
    let unsubReason: string;

    if (isRotten) {
      // Finding 1: rotten traffic → abuse reports and manual removals
      const rottenReason = rng.pick({ 'items': ['ABUSE', 'ABUSE', 'MANUAL', 'INAPPROPRIATE'] });
      const daysBack = rng.int({ 'max': 28, 'min': 1 });
      unsubTime = Dates.format({
        'epochMs': click.epochMs - daysBack * 86_400_000,
        'offsetMinutes': scenario.offsetMinutes,
        'rng': rng,
        'style': 'iso_datetime_z'
      });
      unsubReason = rottenReason;
    } else if (isLying) {
      // Finding 3: lying campaign → normal unsubscribes
      const hasUnsub = rng.bool({ 'probability': 0.55 });
      if (hasUnsub) {
        const daysBack = rng.int({ 'max': 28, 'min': 1 });
        unsubTime = Dates.format({
          'epochMs': click.epochMs - daysBack * 86_400_000,
          'offsetMinutes': scenario.offsetMinutes,
          'rng': rng,
          'style': 'iso_datetime_z'
        });
        unsubReason = 'NORMAL';
      } else {
        unsubTime = '';
        unsubReason = '';
      }
    } else if (phoenixEvening && truth === 'approved') {
      // Finding 2: Phoenix evening → no unsubscribe
      unsubTime = '';
      unsubReason = '';
    } else {
      const hasUnsub = rng.bool({ 'probability': 0.15 });
      if (hasUnsub) {
        const daysBack = rng.int({ 'max': 28, 'min': 1 });
        unsubTime = Dates.format({
          'epochMs': click.epochMs - daysBack * 86_400_000,
          'offsetMinutes': scenario.offsetMinutes,
          'rng': rng,
          'style': 'iso_datetime_z'
        });
        unsubReason = rng.pick({ 'items': ['NORMAL', 'MANUAL'] });
      } else {
        unsubTime = '';
        unsubReason = '';
      }
    }

    // Timestamps — optin/confirm/last changed
    const optinTime = Dates.format({
      'epochMs': click.epochMs,
      'offsetMinutes': scenario.offsetMinutes,
      'rng': rng,
      'style': 'iso_datetime_z'
    });
    const confirmDelayMs = rng.int({ 'max': 30 * 60_000, 'min': 60_000 });
    const confirmTime = Dates.format({
      'epochMs': click.epochMs + confirmDelayMs,
      'offsetMinutes': scenario.offsetMinutes,
      'rng': rng,
      'style': 'iso_datetime_z'
    });
    const lastChanged = Dates.mixedFormat({
      'epochMs': click.epochMs + rng.int({ 'max': 7 * 86_400_000, 'min': 0 }),
      'offsetMinutes': scenario.offsetMinutes,
      'rng': rng,
      'styles': ['iso_datetime_z', 'sql']
    });

    // Geo fields from the click's geo entry
    const gmtOff = Math.floor(geo.utcOffsetMinutes / 60);

    // Campaign title for the row (Mailchimp tracks which campaign triggered the record)
    const campaign = campaignMap.get(click.campaignId);
    const campaignTitle = Chaos.maybeDrop({
      'probability': chaos * 0.1,
      'rng': rng,
      'value': campaign?.campaignName ?? ''
    });

    // Tags: Mailchimp audience tags — free text, comma-separated in one cell
    const offerTag = campaign?.offerId?.replace('offer_0', 'offer-') ?? 'lead';
    const stateTag = geo.region;
    const tags = `${offerTag}, ${stateTag}`;

    // Row keys sorted alphabetically (perfectionist/sort-objects).
    // UPPERCASE merge-tag columns are Mailchimp's canonical export format.
    const row: RawRow.Type = {
      'CAMPAIGN_TITLE': campaignTitle,
      'CC': geo.country,
      'CONFIRM_TIME': confirmTime,
      'Email Address': Chaos.maybeDrop({ 'probability': chaos * 0.04, 'rng': rng, 'value': email }),
      'First Name': Chaos.maybeDrop({ 'probability': chaos * 0.03, 'rng': rng, 'value': firstName }),
      'GMTOFF': gmtOff,
      'LAST_CHANGED': lastChanged,
      'Last Name': Chaos.maybeDrop({ 'probability': chaos * 0.03, 'rng': rng, 'value': lastName }),
      'LATITUDE': Chaos.maybeDrop({ 'probability': chaos * 0.06, 'rng': rng, 'value': click.lat }),
      'LONGITUDE': Chaos.maybeDrop({ 'probability': chaos * 0.06, 'rng': rng, 'value': click.lng }),
      'MEMBER_RATING': Chaos.maybeDrop({ 'probability': chaos * 0.05, 'rng': rng, 'value': memberRating }),
      'OPTIN_TIME': optinTime,
      'REGION': geo.region,
      'TAGS': Chaos.maybeDrop({ 'probability': chaos * 0.08, 'rng': rng, 'value': tags }),
      'TIMEZONE': geo.tz,
      'UNSUB_REASON': unsubReason,
      'UNSUB_TIME': unsubTime
    };

    yield row;
    emitted += 1;
  }
};

export namespace Mailchimp {
  export const generator: PlatformGenerator.Type = {
    'baseFilename': 'mailchimp_unsubscribes_export',
    'format': 'csv',
    'id': 'mailchimp',
    'label': 'Mailchimp',
    'mimeType': 'text/csv',
    'recordTypes': ['quality_fact'],
    'rows': (input) => {
      const result = emitRows(input);
      return result;
    }
  };
}
