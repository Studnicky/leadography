/**
 * Klaviyo — mock generator for Klaviyo profiles/suppression CSV exports.
 * Produces quality_fact rows in the vendor's native column format.
 * Three planted findings flow through:
 *   Finding 1 — rottenPublisherSubid → HARD_BOUNCE/INVALID_EMAIL, Suppressed=true.
 *   Finding 2 — Phoenix geo in local evening (18–22 h) → SUBSCRIBED consent, high open activity.
 *   Finding 3 — lyingCampaignId → UNSUBSCRIBE suppressions, low engagement.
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

const SEED_OFFSET = 0x4B_4C_56_59; // "KLVY"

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

  const clicks = scenario.clicksForPlatform('klaviyo');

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
    const areaCode = prng.pick({ 'items': PHONE_AREAS });
    const lineNum = prng.int({ 'max': 9999, 'min': 1000 });
    const phone = `+1${areaCode}555${String(lineNum)}`;

    // Klaviyo ID: 10-char uppercase hex-based, stable per person
    const idHex = personIdx.toString(16).toUpperCase().padStart(4, '0');
    const idSuffix = rng.int({ 'max': 999999, 'min': 100000 }).toString(16).toUpperCase().padStart(6, '0');
    const klaviyoId = `K${idHex}${idSuffix}`;

    // Email marketing consent and suppression from findings
    let emailConsent: string;
    let suppressed: string;
    let suppressionReason: string;

    if (isRotten) {
      // Finding 1: rotten publisher traffic → invalid/bounced downstream in ESP
      const rottenOutcome = rng.pick({ 'items': ['HARD_BOUNCE', 'INVALID_EMAIL', 'SPAM_COMPLAINT', 'HARD_BOUNCE'] });
      emailConsent = 'UNSUBSCRIBED';
      suppressed = rng.pick({ 'items': ['true', 'TRUE', '1'] });
      suppressionReason = rottenOutcome;
    } else if (isLying) {
      // Finding 3: lying campaign → unsubscribes despite high ad-side conversions
      emailConsent = rng.bool({ 'probability': 0.6 }) ? 'UNSUBSCRIBED' : 'NEVER_SUBSCRIBED';
      suppressed = rng.bool({ 'probability': 0.55 }) ? rng.pick({ 'items': ['true', 'TRUE'] }) : rng.pick({ 'items': ['false', 'FALSE'] });
      suppressionReason = emailConsent === 'UNSUBSCRIBED' ? 'UNSUBSCRIBE' : '';
    } else if (phoenixEvening && truth === 'approved') {
      // Finding 2: Phoenix evening → engaged, subscribed
      emailConsent = 'SUBSCRIBED';
      suppressed = rng.pick({ 'items': ['false', 'FALSE', '0'] });
      suppressionReason = '';
    } else if (truth === 'approved') {
      emailConsent = rng.bool({ 'probability': 0.75 }) ? 'SUBSCRIBED' : 'UNSUBSCRIBED';
      suppressed = emailConsent === 'UNSUBSCRIBED' && rng.bool({ 'probability': 0.4 })
        ? rng.pick({ 'items': ['true', 'TRUE'] })
        : rng.pick({ 'items': ['false', 'FALSE'] });
      suppressionReason = emailConsent === 'UNSUBSCRIBED' ? 'UNSUBSCRIBE' : '';
    } else {
      emailConsent = rng.bool({ 'probability': 0.45 }) ? 'NEVER_SUBSCRIBED' : 'UNSUBSCRIBED';
      suppressed = rng.bool({ 'probability': 0.3 })
        ? rng.pick({ 'items': ['true', 'TRUE'] })
        : rng.pick({ 'items': ['false', 'FALSE'] });
      suppressionReason = emailConsent === 'UNSUBSCRIBED' ? rng.pick({ 'items': ['UNSUBSCRIBE', 'HARD_BOUNCE'] }) : '';
    }

    // SMS consent — independent but correlated with email
    let smsConsent: string;
    if (emailConsent === 'SUBSCRIBED' && rng.bool({ 'probability': 0.6 })) {
      smsConsent = 'SUBSCRIBED';
    } else if (rng.bool({ 'probability': 0.3 })) {
      smsConsent = 'UNSUBSCRIBED';
    } else {
      smsConsent = 'NEVER_SUBSCRIBED';
    }

    // Engagement metrics — schema-driven draw; zero applied for non-engaged profiles.
    const isEngaged = emailConsent === 'SUBSCRIBED' && suppressed === 'false';
    const engagedOpens = values.integer({ 'schema': FieldSchemas.historicOpens });
    const historicOpens = isEngaged ? engagedOpens : 0;

    // Last open / last click timestamps — only populated for engaged profiles
    let lastOpen: string;
    let lastClick: string;
    if (isEngaged) {
      const daysBack = rng.int({ 'max': 30, 'min': 1 });
      const openEpoch = click.epochMs - daysBack * 86_400_000;
      lastOpen = Dates.format({
        'epochMs': openEpoch,
        'offsetMinutes': scenario.offsetMinutes,
        'rng': rng,
        'style': 'iso_datetime_z'
      });
      lastClick = rng.bool({ 'probability': 0.6 })
        ? Dates.format({
          'epochMs': openEpoch + rng.int({ 'max': 3_600_000, 'min': 60_000 }),
          'offsetMinutes': scenario.offsetMinutes,
          'rng': rng,
          'style': 'iso_datetime_z'
        })
        : '';
    } else {
      lastOpen = '';
      lastClick = '';
    }

    // Row keys sorted alphabetically (perfectionist/sort-objects).
    const row: RawRow.Type = {
      'City': Chaos.maybeDrop({ 'probability': chaos * 0.05, 'rng': rng, 'value': geo.city }),
      'Country': geo.country,
      'Email': Chaos.maybeDrop({ 'probability': chaos * 0.04, 'rng': rng, 'value': email }),
      'Email Marketing Consent': emailConsent,
      'First Name': Chaos.maybeDrop({ 'probability': chaos * 0.03, 'rng': rng, 'value': firstName }),
      'Historic Number of Opens': Chaos.maybeDrop({ 'probability': chaos * 0.08, 'rng': rng, 'value': historicOpens }),
      'Klaviyo ID': klaviyoId,
      'Last Click': lastClick,
      'Last Name': Chaos.maybeDrop({ 'probability': chaos * 0.03, 'rng': rng, 'value': lastName }),
      'Last Open': lastOpen,
      'Phone Number': Chaos.maybeDrop({ 'probability': chaos * 0.1, 'rng': rng, 'value': phone }),
      'Region': geo.region,
      'SMS Marketing Consent': smsConsent,
      'Suppressed': Chaos.maybeDrop({ 'probability': chaos * 0.05, 'rng': rng, 'value': suppressed }),
      'Suppression Reason': suppressionReason,
      'Zip': Chaos.maybeDrop({ 'probability': chaos * 0.07, 'rng': rng, 'value': geo.zip })
    };

    yield row;
    emitted += 1;
  }
};

export namespace Klaviyo {
  export const generator: PlatformGenerator.Type = {
    'baseFilename': 'klaviyo_profiles_export',
    'format': 'csv',
    'id': 'klaviyo',
    'label': 'Klaviyo',
    'mimeType': 'text/csv',
    'recordTypes': ['quality_fact'],
    'rows': (input) => {
      const result = emitRows(input);
      return result;
    }
  };
}
