/**
 * Highlevel — mock generator for GoHighLevel Contacts CSV exports.
 * Produces lead_fact + quality_fact rows in the vendor's native column format.
 * Three planted findings flow through:
 *   Finding 1 — rottenPublisherSubid → Pipeline Stage=Disqualified, invalid contact flags.
 *   Finding 2 — Phoenix geo in local evening (18–22 h) → Pipeline Stage=Won, elevated Lead Value.
 *   Finding 3 — lyingCampaignId → Disqualified/Duplicate entries despite ad-side conversions.
 * Real envelope: flat CSV. Tags cell contains semicolon-joined free-text within a quoted field.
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

const HIGH_VALUE_MULT = 2.2;

const LAST_NAMES = [
  'Anderson', 'Brown', 'Davis', 'Garcia', 'Gonzalez',
  'Hernandez', 'Jackson', 'Johnson', 'Jones', 'Lopez',
  'Martin', 'Martinez', 'Miller', 'Moore', 'Rodriguez',
  'Smith', 'Taylor', 'Thomas', 'Williams', 'Wilson'
] as const;

// Shared person identity seed — identical constant in HubSpot, HighLevel, Klaviyo, Mailchimp.
const PERSON_SEED_OFFSET = 0x4C_45_41_44; // "LEAD"

const PHONE_AREAS = ['206', '213', '305', '312', '404', '480', '602', '702', '718', '972'] as const;

const SEED_OFFSET = 0x48_4C_56_4C; // "HLVL"

const SOURCE_MAP: Record<string, string> = {
  'google': 'Google Ads',
  'meta': 'Facebook',
  'taboola': 'Taboola',
  'tiktok': 'TikTok'
};

const TAG_PREFIXES: Record<string, string> = {
  'offer_01_auto': 'auto-insurance',
  'offer_02_medicare': 'medicare',
  'offer_03_solar': 'solar',
  'offer_04_debt': 'debt-relief'
};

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

  const clicks = scenario.clicksForPlatform('highlevel');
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
    const baseEmail = `${firstName.toLowerCase()}.${lastName.toLowerCase()}${String(emailNum)}@${domain}`;
    const areaCode = prng.pick({ 'items': PHONE_AREAS });
    const lineNum = prng.int({ 'max': 9999, 'min': 1000 });
    const basePhone = `(${areaCode}) 555-${String(lineNum)}`;

    // Quality signals from findings
    const emailValid = isRotten ? prng.bool({ 'probability': 0.3 }) : prng.bool({ 'probability': 0.92 });
    const phoneValid = isRotten ? prng.bool({ 'probability': 0.25 }) : prng.bool({ 'probability': 0.88 });
    const dnd = isRotten ? prng.bool({ 'probability': 0.45 }) : prng.bool({ 'probability': 0.08 });

    // Lead geo offset: CRM form address diverges from click IP by a few km.
    // Uses click.lat/click.lng (campaign-anchored coords) so the lead record
    // lands in the same geohash-3 cell as the affiliate postback for this click.
    // Drawn from prng (not rng) — keeps the main rng stream (Lead Value, etc.) unchanged.
    const leadGeo = GeoOffset.lead(click.lat, click.lng, prng);

    // Pipeline stage from findings
    let pipelineStage: string;
    if (isRotten || truth === 'disqualified') {
      pipelineStage = 'Disqualified';
    } else if (isLying) {
      pipelineStage = rng.pick({ 'items': ['Disqualified', 'Disqualified', 'Contacted'] });
    } else if (phoenixEvening && truth === 'approved') {
      pipelineStage = 'Won';
    } else if (truth === 'approved') {
      pipelineStage = rng.pick({ 'items': ['Qualified', 'Won', 'Contacted'] });
    } else if (truth === 'pending') {
      pipelineStage = rng.pick({ 'items': ['New Lead', 'Contacted'] });
    } else {
      pipelineStage = 'New Lead';
    }

    // Lead value — base drawn from canonical revenue schema; Finding 2 multiplier applied on top.
    const campaign = campaignMap.get(click.campaignId);
    const offerId = campaign?.offerId ?? 'offer_01_auto';
    const baseValue = values.number({ 'schema': FieldSchemas.revenue });
    const approvedValue = phoenixEvening ? baseValue * HIGH_VALUE_MULT : baseValue;
    const rawValue = truth === 'approved' ? approvedValue : 0;

    // Tags: semicolon-joined inside single CSV cell
    const tagPrefix = TAG_PREFIXES[offerId] ?? 'lead';
    const regionTag = geo.region.toLowerCase();
    const deviceTag = click.device;
    const qualityTag = pipelineStage === 'Disqualified' ? 'bad-quality' : 'paid';
    const tags = `${tagPrefix};${regionTag};${deviceTag};${qualityTag}`;

    // Attribution source
    const campPlatform = campaign?.platform ?? 'meta';
    const attributionSource = SOURCE_MAP[campPlatform] ?? 'Other';

    // Contact ID: UUID-style derived from personIdx (stable across exports)
    const hexIdx = personIdx.toString(16).padStart(8, '0');
    const contactId = `${hexIdx.slice(0, 4)}-${hexIdx.slice(4)}-${String(rng.int({ 'max': 65535, 'min': 4096 }).toString(16).padStart(4, '0'))}-${String(rng.int({ 'max': 65535, 'min': 4096 }).toString(16).padStart(4, '0'))}-${String(rng.int({ 'max': 9999999999, 'min': 1000000000 })).slice(0, 12)}`;

    // Chaos: garble phone/email
    const emailCell = (chaos > 0 && rng.bool({ 'probability': chaos * 0.12 }))
      ? Chaos.corruptCell({ 'rng': rng, 'value': baseEmail })
      : baseEmail;
    const phoneCell = (chaos > 0 && rng.bool({ 'probability': chaos * 0.15 }))
      ? Chaos.corruptCell({ 'rng': rng, 'value': basePhone })
      : basePhone;

    // Boolean encoding chaos — HighLevel exports use true/TRUE/yes inconsistently
    const truthy = ['TRUE', 'true', 'yes'] as const;
    const falsy = ['FALSE', 'false', 'no'] as const;
    const emailValidCell = Chaos.maybeDrop({
      'probability': chaos * 0.06,
      'rng': rng,
      'value': emailValid ? rng.pick({ 'items': truthy }) : rng.pick({ 'items': falsy })
    });
    const phoneValidCell = Chaos.maybeDrop({
      'probability': chaos * 0.06,
      'rng': rng,
      'value': phoneValid ? rng.pick({ 'items': truthy }) : rng.pick({ 'items': falsy })
    });
    const dndCell = dnd ? rng.pick({ 'items': truthy }) : rng.pick({ 'items': falsy });

    const createdDate = Dates.mixedFormat({
      'epochMs': click.epochMs,
      'offsetMinutes': scenario.offsetMinutes,
      'rng': rng,
      'styles': ['iso_datetime_z', 'sql', 'us_slash']
    });

    const leadValueCell = (chaos > 0 && rng.bool({ 'probability': chaos * 0.12 }))
      ? Chaos.garbleNumber({ 'rng': rng, 'value': rawValue })
      : rawValue.toFixed(2);

    // Row keys sorted alphabetically (perfectionist/sort-objects).
    const row: RawRow.Type = {
      'Attribution Source': attributionSource,
      'City': Chaos.maybeDrop({ 'probability': chaos * 0.05, 'rng': rng, 'value': geo.city }),
      'Contact Id': contactId,
      'Country': geo.country,
      'Created': createdDate,
      'DND': dndCell,
      'Email': Chaos.maybeDrop({ 'probability': chaos * 0.04, 'rng': rng, 'value': emailCell }),
      'Email Valid': emailValidCell,
      'First Name': Chaos.maybeDrop({ 'probability': chaos * 0.03, 'rng': rng, 'value': firstName }),
      'Last Name': Chaos.maybeDrop({ 'probability': chaos * 0.03, 'rng': rng, 'value': lastName }),
      'Latitude': leadGeo.lat,
      'Lead Value': leadValueCell,
      'Longitude': leadGeo.lng,
      'Phone': Chaos.maybeDrop({ 'probability': chaos * 0.06, 'rng': rng, 'value': phoneCell }),
      'Phone Valid': phoneValidCell,
      'Pipeline Stage': pipelineStage,
      'Postal Code': Chaos.maybeDrop({ 'probability': chaos * 0.07, 'rng': rng, 'value': geo.zip }),
      'Source': Chaos.maybeDrop({ 'probability': chaos * 0.05, 'rng': rng, 'value': attributionSource }),
      'State': geo.region,
      'Tags': Chaos.maybeDrop({ 'probability': chaos * 0.08, 'rng': rng, 'value': tags })
    };

    yield row;
    emitted += 1;
  }
};

export namespace Highlevel {
  export const generator: PlatformGenerator.Type = {
    'baseFilename': 'highlevel_contacts_export',
    'format': 'csv',
    'id': 'highlevel',
    'label': 'GoHighLevel',
    'mimeType': 'text/csv',
    'recordTypes': ['lead_fact', 'quality_fact'],
    'rows': (input) => {
      const result = emitRows(input);
      return result;
    }
  };
}
