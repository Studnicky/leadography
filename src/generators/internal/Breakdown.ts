/**
 * Breakdown — shared deterministic dimension helpers for ad/affiliate generators.
 *
 * Provides geo tuples with international country diversity, weighted device picks,
 * per-platform placement picks, realistic IPv4 addresses, realistic GCLID strings,
 * and a per-run optional-field emptiness rate. All eight ad/affiliate generators in
 * Wave 2 import this module so dimension data is consistent across files and seeds.
 *
 * All output is deterministic under a fixed seed via the caller's Rng instance.
 * No external I/O. No side effects on global state. V8-monomorphic object shapes
 * (all properties defined at creation time).
 *
 * ── Wave 2 row-multiplication contract ────────────────────────────────────────
 *
 * Ad platforms (google / meta / tiktok / taboola):
 *   Emit one row per (campaign × day × device × geo × placement) sample.
 *   Cap at SAMPLING_LIMITS.maxRowsPerCampaignDay per campaign-day group.
 *   Split aggregated metrics (impressions, cost, conversions) proportionally:
 *     rowMetric = totalMetric / rowCount.
 *   Canonical field mappings per row:
 *     geoEntry.city       → GeoBlock.city
 *     geoEntry.country    → GeoBlock.country
 *     geoEntry.lat        → GeoPointBlock.latitude
 *     geoEntry.lng        → GeoPointBlock.longitude
 *     geoEntry.postalCode → GeoBlock.postalCode
 *     geoEntry.region     → GeoBlock.region
 *     geoEntry.timezone   → GeoBlock.timezone
 *     deviceEntry         → ClickEntity.device / SpendEntity.device
 *     placementEntry      → SpendEntity.placement
 *
 * Affiliate networks (cake / everflow / tune / redtrack):
 *   Each click → 1 row (no placement breakdown). placement() returns null.
 *   Use rng.pick({ 'items': Breakdown.GEO_TABLE }) for geo context,
 *   rng.pick({ 'items': Breakdown.DEVICE_POOL }) for device,
 *   Breakdown.ipv4({ 'rng': rng }) for the ip column,
 *   Breakdown.gclid({ 'rng': rng }) only for the Google generator.
 *
 * ── Optional-field emptiness contract ─────────────────────────────────────────
 *
 * Every per-platform generator MUST emit the COMPLETE real-format column set for
 * that vendor — all columns the real export carries, not a subset. Each column is
 * designated REQUIRED or OPTIONAL:
 *   REQUIRED — fields the adapter needs to decode the record and mint its IRI
 *              (e.g. event timestamp / occurredAt, recordType-driving fields, the
 *              primary metric or identifier). Always present and valid.
 *   OPTIONAL — every other field (secondary dimensions, enriched attributes,
 *              demographic segments, etc.). Emptied at the per-run rate.
 *
 * Usage pattern in each generator:
 *   const emptyRate = Breakdown.emptinessRate({ 'rng': rng });      // once at init
 *   // for each optional column:
 *   Chaos.maybeDrop({ 'probability': emptyRate, 'rng': rng, 'value': field });
 *
 * emptinessRate() consumes exactly one float from the rng on call.
 * Chaos.maybeDrop is already in src/generators/internal/Chaos.ts — no new helper needed.
 *
 * @module
 */

import type { Rng } from './Rng.js';

import { CountryCentroid } from '../../geo/CountryCentroid.js';
import { Dates } from './Dates.js';

// ---------------------------------------------------------------------------
// Public namespace — one exported symbol per file
// ---------------------------------------------------------------------------

export namespace Breakdown {

  // ── Exported types ─────────────────────────────────────────────────────────

  /**
   * The eight ad/affiliate platforms whose Wave 2 generators receive breakdown dimensions.
   * CRM/ESP platforms (hubspot/klaviyo/mailchimp/highlevel) are excluded — they emit
   * one lead row per click with no ad-side dimension breakdown.
   */
  export type AdPlatformType =
    | 'cake'
    | 'everflow'
    | 'google'
    | 'meta'
    | 'redtrack'
    | 'taboola'
    | 'tiktok'
    | 'tune';

  /**
   * Canonical device categories. Matches DevicePrimitive enum in src/schemas/DevicePrimitive.ts
   * (the 'unknown' variant is not emitted by generators — only real device values).
   *
   * Weighted distribution in DEVICE_POOL: 60% mobile | 35% desktop | 5% tablet.
   */
  export type DeviceType = 'desktop' | 'mobile' | 'tablet';

  /**
   * Geo entry shape for GEO_TABLE entries. Field names map to canonical blocks:
   *   city       → GeoBlock.city
   *   country    → GeoBlock.country       (ISO 3166-1 alpha-2; resolves via CountryCentroid)
   *   lat        → GeoPointBlock.latitude  (city-level; more precise than country centroid)
   *   lng        → GeoPointBlock.longitude (city-level; more precise than country centroid)
   *   postalCode → GeoBlock.postalCode
   *   region     → GeoBlock.region
   *   timezone   → GeoBlock.timezone      (IANA identifier)
   */
  export type GeoEntryType = {
    'city': string;
    'country': string;
    'lat': number;
    'lng': number;
    'postalCode': string;
    'region': string;
    'timezone': string;
  };

  /**
   * One geo × device [× placement] breakdown row for a campaign-day group.
   * placement is present only when the caller's platform samples a placement
   * dimension (google/meta/tiktok); taboola omits it (geo × device only).
   */
  export type BreakdownComboType = {
    'device': DeviceType;
    'geo': GeoEntryType;
    'placement'?: string;
  };

  // ── Private namespace constants ────────────────────────────────────────────

  /**
   * Tier-1 geo indices within GEO_TABLE — US (5 entries), CA (2), GB (2), AU (2).
   * These 11 entries receive a combined ~70% of picks when targetCountry is null,
   * concentrating demo traffic in English-speaking lead-gen markets so pockets
   * accumulate enough records to score across the full scale/watchlist/poison range.
   */
  const TIER1_COUNTRIES = new Set(['AU', 'CA', 'GB', 'US']);

  /**
   * Placement vocabularies keyed by platform. Affiliate networks map to null —
   * they have no "placement" concept; callers omit the column entirely.
   */
  const PLACEMENT_MAP: Readonly<Record<AdPlatformType, readonly string[] | null>> = {
    'cake': null,
    'everflow': null,
    'google': ['search', 'display', 'youtube', 'discover'],
    'meta': ['feed', 'instagram_feed', 'stories', 'audience_network', 'reels'],
    'redtrack': null,
    'taboola': [
      'cnn_desktop', 'msn_tablet', 'foxnews_desktop', 'weather_mobile',
      'usatoday_desktop', 'yahoo_desktop', 'nbcnews_mobile', 'cbsnews_desktop'
    ],
    'tiktok': ['in_feed', 'top_view', 'branded_hashtag', 'branded_effect', 'search'],
    'tune': null
  };

  /** base64url character set for GCLID generation. */
  const GCLID_CHARS: readonly string[] = Array.from(
    'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_'
  );

  // EMPTY_RATE_MIN and EMPTY_RATE_MAX were removed — callers now pass
  // emptyRateMin/emptyRateMax from ResolvedOptions (sourced from GenConfigEntity.DEFAULTS).

  // ── Exported data ──────────────────────────────────────────────────────────

  /**
   * 30 real cities across 20 countries for deterministic geo sampling.
   * Every ISO 3166-1 alpha-2 code is present in CountryCentroid (src/geo/CountryCentroid.ts)
   * so centroid fallback is always available. lat/lng are city-level coordinates
   * (more precise than CountryCentroid's country-level average).
   *
   * Countries: US CA GB DE FR AU BR IN JP MX IT ES NL SE SG ZA NZ AR PL KR
   *
   * Usage: rng.pick({ 'items': Breakdown.GEO_TABLE })
   */
  export const GEO_TABLE: readonly GeoEntryType[] = [
    // ── United States (5) ──────────────────────────────────────────────────
    { 'city': 'New York',       'country': 'US', 'lat': 40.7128,  'lng': -74.0060,  'postalCode': '10001',     'region': 'NY',                      'timezone': 'America/New_York'               },
    { 'city': 'Los Angeles',    'country': 'US', 'lat': 34.0522,  'lng': -118.2437, 'postalCode': '90001',     'region': 'CA',                      'timezone': 'America/Los_Angeles'            },
    { 'city': 'Chicago',        'country': 'US', 'lat': 41.8781,  'lng': -87.6298,  'postalCode': '60601',     'region': 'IL',                      'timezone': 'America/Chicago'                },
    { 'city': 'Houston',        'country': 'US', 'lat': 29.7604,  'lng': -95.3698,  'postalCode': '77001',     'region': 'TX',                      'timezone': 'America/Chicago'                },
    { 'city': 'Phoenix',        'country': 'US', 'lat': 33.4484,  'lng': -112.0740, 'postalCode': '85004',     'region': 'AZ',                      'timezone': 'America/Phoenix'                },
    // ── Canada (2) ────────────────────────────────────────────────────────
    { 'city': 'Toronto',        'country': 'CA', 'lat': 43.6532,  'lng': -79.3832,  'postalCode': 'M5H 2N2',   'region': 'ON',                      'timezone': 'America/Toronto'                },
    { 'city': 'Vancouver',      'country': 'CA', 'lat': 49.2827,  'lng': -123.1207, 'postalCode': 'V5K 0A1',   'region': 'BC',                      'timezone': 'America/Vancouver'              },
    // ── United Kingdom (2) ────────────────────────────────────────────────
    { 'city': 'London',         'country': 'GB', 'lat': 51.5074,  'lng': -0.1278,   'postalCode': 'EC1A 1BB',  'region': 'England',                 'timezone': 'Europe/London'                  },
    { 'city': 'Manchester',     'country': 'GB', 'lat': 53.4808,  'lng': -2.2426,   'postalCode': 'M1 1AD',    'region': 'England',                 'timezone': 'Europe/London'                  },
    // ── Germany (2) ───────────────────────────────────────────────────────
    { 'city': 'Berlin',         'country': 'DE', 'lat': 52.5200,  'lng': 13.4050,   'postalCode': '10115',     'region': 'Berlin',                  'timezone': 'Europe/Berlin'                  },
    { 'city': 'Munich',         'country': 'DE', 'lat': 48.1351,  'lng': 11.5820,   'postalCode': '80331',     'region': 'Bavaria',                 'timezone': 'Europe/Berlin'                  },
    // ── France (1) ────────────────────────────────────────────────────────
    { 'city': 'Paris',          'country': 'FR', 'lat': 48.8566,  'lng': 2.3522,    'postalCode': '75001',     'region': 'Ile-de-France',           'timezone': 'Europe/Paris'                   },
    // ── Australia (2) ─────────────────────────────────────────────────────
    { 'city': 'Sydney',         'country': 'AU', 'lat': -33.8688, 'lng': 151.2093,  'postalCode': '2000',      'region': 'NSW',                     'timezone': 'Australia/Sydney'               },
    { 'city': 'Melbourne',      'country': 'AU', 'lat': -37.8136, 'lng': 144.9631,  'postalCode': '3000',      'region': 'VIC',                     'timezone': 'Australia/Melbourne'            },
    // ── Brazil (2) ────────────────────────────────────────────────────────
    { 'city': 'Sao Paulo',      'country': 'BR', 'lat': -23.5505, 'lng': -46.6333,  'postalCode': '01310-100', 'region': 'SP',                      'timezone': 'America/Sao_Paulo'              },
    { 'city': 'Rio de Janeiro', 'country': 'BR', 'lat': -22.9068, 'lng': -43.1729,  'postalCode': '20040-020', 'region': 'RJ',                      'timezone': 'America/Sao_Paulo'              },
    // ── India (2) ─────────────────────────────────────────────────────────
    { 'city': 'Mumbai',         'country': 'IN', 'lat': 19.0760,  'lng': 72.8777,   'postalCode': '400001',    'region': 'Maharashtra',             'timezone': 'Asia/Kolkata'                   },
    { 'city': 'Delhi',          'country': 'IN', 'lat': 28.6139,  'lng': 77.2090,   'postalCode': '110001',    'region': 'Delhi',                   'timezone': 'Asia/Kolkata'                   },
    // ── Japan (1) ─────────────────────────────────────────────────────────
    { 'city': 'Tokyo',          'country': 'JP', 'lat': 35.6762,  'lng': 139.6503,  'postalCode': '100-0001',  'region': 'Tokyo',                   'timezone': 'Asia/Tokyo'                     },
    // ── Mexico (1) ────────────────────────────────────────────────────────
    { 'city': 'Mexico City',    'country': 'MX', 'lat': 19.4326,  'lng': -99.1332,  'postalCode': '06600',     'region': 'CDMX',                    'timezone': 'America/Mexico_City'            },
    // ── Italy (1) ─────────────────────────────────────────────────────────
    { 'city': 'Rome',           'country': 'IT', 'lat': 41.9028,  'lng': 12.4964,   'postalCode': '00100',     'region': 'Lazio',                   'timezone': 'Europe/Rome'                    },
    // ── Spain (1) ─────────────────────────────────────────────────────────
    { 'city': 'Madrid',         'country': 'ES', 'lat': 40.4168,  'lng': -3.7038,   'postalCode': '28001',     'region': 'Community of Madrid',     'timezone': 'Europe/Madrid'                  },
    // ── Netherlands (1) ───────────────────────────────────────────────────
    { 'city': 'Amsterdam',      'country': 'NL', 'lat': 52.3676,  'lng': 4.9041,    'postalCode': '1011 AB',   'region': 'North Holland',           'timezone': 'Europe/Amsterdam'               },
    // ── Sweden (1) ────────────────────────────────────────────────────────
    { 'city': 'Stockholm',      'country': 'SE', 'lat': 59.3293,  'lng': 18.0686,   'postalCode': '111 22',    'region': 'Stockholm County',        'timezone': 'Europe/Stockholm'               },
    // ── Singapore (1) ─────────────────────────────────────────────────────
    { 'city': 'Singapore',      'country': 'SG', 'lat': 1.3521,   'lng': 103.8198,  'postalCode': '018956',    'region': 'Central Region',          'timezone': 'Asia/Singapore'                 },
    // ── South Africa (1) ──────────────────────────────────────────────────
    { 'city': 'Johannesburg',   'country': 'ZA', 'lat': -26.2041, 'lng': 28.0473,   'postalCode': '2000',      'region': 'Gauteng',                 'timezone': 'Africa/Johannesburg'            },
    // ── New Zealand (1) ───────────────────────────────────────────────────
    { 'city': 'Auckland',       'country': 'NZ', 'lat': -36.8485, 'lng': 174.7633,  'postalCode': '1010',      'region': 'Auckland Region',         'timezone': 'Pacific/Auckland'               },
    // ── Argentina (1) ─────────────────────────────────────────────────────
    { 'city': 'Buenos Aires',   'country': 'AR', 'lat': -34.6037, 'lng': -58.3816,  'postalCode': 'C1000',     'region': 'Buenos Aires Province',   'timezone': 'America/Argentina/Buenos_Aires' },
    // ── Poland (1) ────────────────────────────────────────────────────────
    { 'city': 'Warsaw',         'country': 'PL', 'lat': 52.2297,  'lng': 21.0122,   'postalCode': '00-001',    'region': 'Masovian Voivodeship',    'timezone': 'Europe/Warsaw'                  },
    // ── South Korea (1) ───────────────────────────────────────────────────
    { 'city': 'Seoul',          'country': 'KR', 'lat': 37.5665,  'lng': 126.9780,  'postalCode': '04524',     'region': 'Seoul',                   'timezone': 'Asia/Seoul'                     }
  ];

  /**
   * Weighted device pool — 60% mobile | 35% desktop | 5% tablet.
   * Matches real ad-industry distribution across programmatic inventory.
   * Matches DevicePrimitive enum in src/schemas/DevicePrimitive.ts (no 'unknown').
   *
   * Usage: rng.pick({ 'items': Breakdown.DEVICE_POOL })
   */
  export const DEVICE_POOL: readonly DeviceType[] = [
    'mobile', 'mobile', 'mobile', 'mobile', 'mobile', 'mobile',
    'mobile', 'mobile', 'mobile', 'mobile', 'mobile', 'mobile',
    'desktop', 'desktop', 'desktop', 'desktop', 'desktop', 'desktop',
    'desktop',
    'tablet'
  ];

  /**
   * Recommended row-multiplication limits for Wave 2 per-platform generators.
   *
   * Suggested approach for ad platforms: sample up to geosPerCampaignDay geos,
   * devicesPerCampaignDay devices, and placementsPerCampaignDay placements per
   * (campaign × day) group, capped at maxRowsPerCampaignDay total rows.
   *
   * Example: 2 geos × 3 devices × 2 placements = 12 → capped at 8.
   * Each sampled row receives totalMetric / rowCount (proportional split).
   *
   * Affiliate networks (cake/everflow/tune/redtrack) ignore this — emit 1 row per click.
   */
  export const SAMPLING_LIMITS = {
    'devicesPerCampaignDay': 3,
    'geosPerCampaignDay': 2,
    'maxRowsPerCampaignDay': 8,
    'placementsPerCampaignDay': 2
  } as const;

  // ── Exported functions ─────────────────────────────────────────────────────

  /**
   * Sample a per-run optional-field emptiness rate uniformly in [emptyRateMin, emptyRateMax].
   *
   * Call ONCE at generator init and store the result. Then pass the stored rate to
   * Chaos.maybeDrop({ 'probability': rate, 'rng': rng, 'value': field }) for
   * every OPTIONAL column. Required columns must never be passed to maybeDrop.
   *
   * Consumes exactly one float from the rng — deterministic under a fixed seed.
   * Two generators using the same seed but different SEED_OFFSETs will each
   * independently sample their own rate, ensuring per-platform diversity.
   */
  export function emptinessRate(input: {
    readonly 'emptyRateMax': number;
    readonly 'emptyRateMin': number;
    readonly 'rng': Rng.ApiType;
  }): number {
    const rate = input.rng.float({ 'max': input.emptyRateMax, 'min': input.emptyRateMin });
    return rate;
  }

  /**
   * Resolve the per-run optional-field emptiness rate.
   *
   * When override is a finite number, clamp it to [0, 0.9] and return it — no rng draw.
   * When override is null, delegate to emptinessRate({ rng, emptyRateMin, emptyRateMax }),
   * consuming exactly one rng float.
   */
  export function resolveEmptyRate(input: {
    readonly 'emptyRateMax': number;
    readonly 'emptyRateMin': number;
    readonly 'override': number | null;
    readonly 'rng': Rng.ApiType;
  }): number {
    if (input.override !== null) {
      return Math.min(0.9, Math.max(0, input.override));
    }
    return emptinessRate({ 'emptyRateMax': input.emptyRateMax, 'emptyRateMin': input.emptyRateMin, 'rng': input.rng });
  }

  /**
   * Group clicks into `campaignId||isoDate` buckets, keyed by the click's
   * iso_date-formatted day (UTC, offsetMinutes: 0). Shared by every ad-platform
   * generator (google/meta/taboola/tiktok) that groups clicks into
   * campaign × day rows before sampling breakdown dimensions.
   *
   * Consumes zero rng draws — Dates.format({ 'style': 'iso_date' }) does not
   * touch the rng — so insertion order and grouping are deterministic under a
   * fixed seed independent of the caller's rng state.
   */
  export function groupClicksByDay<T extends { readonly 'campaignId': string; readonly 'epochMs': number }>(input: {
    readonly 'clicks': readonly T[];
    readonly 'rng': Rng.ApiType;
  }): Map<string, T[]> {
    const dayClickMap = new Map<string, T[]>();
    for (let i = 0; i < input.clicks.length; i += 1) {
      const click = input.clicks[i];
      if (click === undefined) {
        continue;
      }
      const dayStr = Dates.format({
        'epochMs': click.epochMs,
        'offsetMinutes': 0,
        'rng': input.rng,
        'style': 'iso_date'
      });
      const mapKey = `${click.campaignId}||${dayStr}`;
      const prior = dayClickMap.get(mapKey) ?? [];
      prior.push(click);
      dayClickMap.set(mapKey, prior);
    }
    return dayClickMap;
  }

  /**
   * Pre-built tier-1 geo pool (US / CA / GB / AU entries from GEO_TABLE).
   * Derived once at module load time — avoids repeated filter calls per pick.
   */
  const TIER1_GEO_POOL: readonly GeoEntryType[] = GEO_TABLE.filter((e) => {
    const result = TIER1_COUNTRIES.has(e.country);
    return result;
  });

  /**
   * Pick a geo entry from GEO_TABLE, with optional country-bias policy.
   *
   * When targetCountry is non-null (explicit bias):
   *   ~80 % of picks draw from GEO_TABLE entries whose country matches targetCountry.
   *   ~20 % of picks draw uniformly from the full GEO_TABLE (geographic spread).
   *   When GEO_TABLE has no entry for targetCountry, a GeoEntryType is synthesised from
   *   CountryCentroid.lookup — lat/lng from the centroid; city, region, postalCode, and
   *   timezone are empty strings.
   *
   * When targetCountry is null (default demo distribution):
   *   ~70 % of picks draw from TIER1_GEO_POOL (US / CA / GB / AU entries).
   *   ~30 % of picks draw uniformly from the full GEO_TABLE.
   *   This concentrates traffic in English-speaking lead-gen markets so pockets
   *   accumulate enough records to reach scoring thresholds.
   */
  export function pickGeo(input: {
    readonly 'geoTierBias': number;
    readonly 'rng': Rng.ApiType;
    readonly 'targetCountry': string | null;
  }): GeoEntryType {
    const { geoTierBias, rng, targetCountry } = input;
    if (targetCountry === null) {
      // Default distribution: geoTierBias fraction goes to tier-1 (US/CA/GB/AU), rest global spread.
      const useTier1 = rng.bool({ 'probability': geoTierBias });
      if (useTier1 && TIER1_GEO_POOL.length > 0) {
        return rng.pick({ 'items': TIER1_GEO_POOL });
      }
      return rng.pick({ 'items': GEO_TABLE });
    }
    // Country-biased pick: 80% target, 20% global spread.
    const useTarget = rng.bool({ 'probability': 0.8 });
    if (!useTarget) {
      return rng.pick({ 'items': GEO_TABLE });
    }
    const targetEntries = GEO_TABLE.filter((e) => {
      return e.country === targetCountry;
    });
    if (targetEntries.length > 0) {
      return rng.pick({ 'items': targetEntries });
    }
    // Synthesise from centroid when the country has no entry in GEO_TABLE.
    const centroid = CountryCentroid.lookup({ 'country': targetCountry });
    return {
      'city': '',
      'country': targetCountry,
      'lat': centroid?.lat ?? 0,
      'lng': centroid?.lng ?? 0,
      'postalCode': '',
      'region': '',
      'timezone': ''
    };
  }

  /**
   * Pick a platform-specific placement string, or return null for affiliate networks
   * (cake/everflow/tune/redtrack) which have no ad-placement concept.
   *
   * Callers omit the placement column entirely when null is returned.
   * Maps to SpendEntity.placement via PlacementPrimitive (src/schemas/PlacementPrimitive.ts).
   *
   * Placement vocabularies:
   *   google:  search | display | youtube | discover
   *   meta:    feed | instagram_feed | stories | audience_network | reels
   *   tiktok:  in_feed | top_view | branded_hashtag | branded_effect | search
   *   taboola: cnn_desktop | msn_tablet | foxnews_desktop | weather_mobile |
   *            usatoday_desktop | yahoo_desktop | nbcnews_mobile | cbsnews_desktop
   *   cake, everflow, tune, redtrack: null
   */
  export function placement(input: {
    readonly 'platform': AdPlatformType;
    readonly 'rng': Rng.ApiType;
  }): string | null {
    const options = PLACEMENT_MAP[input.platform];
    if (options === null || options === undefined) {
      return null;
    }
    return input.rng.pick({ 'items': options });
  }

  /**
   * Sample up to `count` values via repeated `pick()` calls.
   *
   * When `dedupe` is false: calls `pick()` exactly `count` times, pushing every
   * result unconditionally (no filtering).
   *
   * When `dedupe` is true: calls `pick()` up to `attemptsCap` times, keeping only
   * first-seen values (keyed by `keyOf`, or `String(value)` when omitted), and
   * stops early once `count` unique values have been collected. Mirrors the
   * `for (i = 0; i < attemptsCap && result.length < count; i += 1)` shape used
   * across the ad-platform generators — every iteration consumes exactly one
   * `pick()` call regardless of whether it was a dedup hit, so callers that
   * need an exact rng-draw count for a fixed seed must pass the same
   * `attemptsCap` the original call site used.
   */
  export function sampleDimension<T>(input: {
    readonly 'attemptsCap': number;
    readonly 'count': number;
    readonly 'dedupe': boolean;
    readonly 'keyOf'?: (value: T) => string;
    readonly 'pick': () => T;
  }): T[] {
    if (!input.dedupe) {
      const result: T[] = [];
      for (let i = 0; i < input.count; i += 1) {
        result.push(input.pick());
      }
      return result;
    }
    const seen = new Set<string>();
    const result: T[] = [];
    for (let i = 0; i < input.attemptsCap && result.length < input.count; i += 1) {
      const val = input.pick();
      const key = input.keyOf !== undefined ? input.keyOf(val) : String(val);
      if (!seen.has(key)) {
        seen.add(key);
        result.push(val);
      }
    }
    return result;
  }

  /**
   * Build the geo × device [× placement] cartesian product for one campaign-day
   * group, capped at `maxRows` total combos. Iterates geo (outer) × device
   * (middle) × placement (inner, when supplied) and stops as soon as the cap is
   * reached. Omitting `placements` degrades to a 2D geo × device product (each
   * combo carries no `placement` field) — the taboola shape.
   *
   * Pure iteration — consumes no rng draws, so combo count and order are
   * fully determined by the already-sampled dimension arrays.
   */
  export function buildBreakdownCombos(input: {
    readonly 'devices': readonly DeviceType[];
    readonly 'geos': readonly GeoEntryType[];
    readonly 'maxRows': number;
    readonly 'placements'?: readonly string[];
  }): BreakdownComboType[] {
    const combos: BreakdownComboType[] = [];
    const placementList: readonly (string | undefined)[] = input.placements ?? [undefined];
    geoLoop: for (const geo of input.geos) {
      for (const device of input.devices) {
        for (const placement of placementList) {
          if (combos.length >= input.maxRows) {
            break geoLoop;
          }
          combos.push(placement === undefined
            ? { 'device': device, 'geo': geo }
            : { 'device': device, 'geo': geo, 'placement': placement });
        }
      }
    }
    return combos;
  }

  /**
   * Generate a realistic public IPv4 address (a.b.c.d format).
   * Used by affiliate-network generators (cake/everflow/tune/redtrack) that carry
   * an ip column matching IpAddressPrimitive (format: 'ipv4') in src/schemas/IpAddressPrimitive.ts.
   * Avoids 0 and 255 in first/last octets (network/broadcast addresses).
   * Deterministic under the caller's seeded Rng.
   */
  export function ipv4(input: { readonly 'rng': Rng.ApiType }): string {
    const a = input.rng.int({ 'max': 254, 'min': 1 });
    const b = input.rng.int({ 'max': 254, 'min': 0 });
    const c = input.rng.int({ 'max': 254, 'min': 0 });
    const d = input.rng.int({ 'max': 254, 'min': 1 });
    return `${String(a)}.${String(b)}.${String(c)}.${String(d)}`;
  }

  /**
   * Generate a realistic Google Click Identifier (GCLID) — a base64url string
   * of 55–68 characters matching real GCLIDs (e.g. EAIaIQobChMI…D_BwE).
   * Used by the Google Ads generator when emitting click-level breakdown rows.
   * Maps to IdentityBlock.gclid (GclidPrimitive) in src/schemas/blocks.ts.
   * Deterministic under the caller's seeded Rng.
   */
  export function gclid(input: { readonly 'rng': Rng.ApiType }): string {
    const len = input.rng.int({ 'max': 68, 'min': 55 });
    const parts: string[] = [];
    for (let i = 0; i < len; i += 1) {
      parts.push(input.rng.pick({ 'items': GCLID_CHARS }));
    }
    return parts.join('');
  }

}
