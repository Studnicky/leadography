/**
 * Scenario — deterministic cross-platform world built from the seed.
 * All generators read from the same Scenario so campaign IDs, click IDs,
 * transaction IDs, geos, and dayparts are coherent across files and joinable.
 *
 * Three planted findings are embedded in every Scenario:
 *   Finding 1 — "cheap but rotten" publisher: one subid with high ad-side
 *               volume but overwhelmingly rejected postbacks.
 *   Finding 2 — geo×daypart pocket: Phoenix, AZ (America/Phoenix) in local
 *               evening hours (18:00–22:00) has elevated approval rate and payout.
 *   Finding 3 — "platform metrics lie" campaign: the first campaign of every
 *               ad platform that emits spend_fact (meta/google/tiktok/taboola)
 *               has high platform-reported conversions but mostly disqualified
 *               CRM outcomes — whichever of those platforms a given generation
 *               run actually selects, its lying candidate is present, so the
 *               finding survives any ad-platform subset. `lyingCampaignId`
 *               (singular) is the first candidate; `lyingCampaignIds` lists all.
 *
 * @module
 */

import type { PlatformId } from '../types/PlatformId.js';
import type { ResolvedOptions } from '../types/ResolvedOptions.js';

import { CountryCentroid } from '../../geo/CountryCentroid.js';
import { GeohashTzMap } from '../../geo/GeohashTzMap.js';
import { Rng } from '../internal/Rng.js';

export namespace Scenario {

  // ── Canonical Scenario Date Anchor ───────────────────────────────────────
  // 2025-11-01T00:00:00Z ≈ 1 761 868 800 000 ms
  const BASE_ANCHOR_MS = 1_761_868_800_000;
  const WINDOW_DAYS = 30;
  const HIGH_VALUE_GEO_IDX = 0; // Phoenix is always index 0

  // ── Geo-clustering constants ───────────────────────────────────────────────
  //
  // ANCHOR_SEED_XOR: XOR offset into anchorRng seed so geo decisions use a
  // disjoint RNG stream from click data. "ANCH" in ASCII big-endian.
  // This is an implementation detail for RNG stream isolation — not user-facing.
  const ANCHOR_SEED_XOR = 0x414E_4348;

  // Countries whose geo entries are curated in the 14-city GEOS table.
  const GEOS_COUNTRIES = new Set(['AU', 'CA', 'GB', 'US']);

  // Index range [lo, hi] of GEOS entries for each tier-1 country.
  const GEO_COUNTRY_RANGES: Readonly<Record<string, readonly [number, number]>> = {
    'AU': [13, 13],
    'CA': [10, 11],
    'GB': [12, 12],
    'US': [0, 9]
  };

  // Lazy module-level GeohashTzMap singleton: loaded once per process on first
  // Scenario.create() call, reused for all subsequent anchor validations.
  let _geoMapCache: GeohashTzMap | null = null;
  const getGeoMap = (): GeohashTzMap => {
    _geoMapCache ??= new GeohashTzMap();
    return _geoMapCache;
  };

  // ── Sub-types ─────────────────────────────────────────────────────────────

  /** A campaign on a specific ad platform with a platform-native ID format. */
  export type CampaignType = {
    'campaignId': string;
    'campaignName': string;
    'offerId': string;
    'platform': PlatformId.Type;
  };

  /**
   * A click event with platform-specific tracking IDs and join keys.
   * geoIdx is a stable index into DataType.geos.
   * lat/lng are campaign-anchored jittered coordinates (±0.10°) so all
   * generators for the same click produce the same geohash-3 bucket.
   */
  export type ClickType = {
    'campaignId': string;
    'clickId': string;
    'device': 'desktop' | 'mobile' | 'tablet';
    'epochMs': number;
    'fbclid': string | null;
    'gclid': string | null;
    'geoIdx': number;
    'lat': number;
    'lng': number;
    'subid': string;
    'transactionId': string;
    'ttclid': string | null;
  };

  /** A geo entry with coordinates, IANA timezone, and pre-computed UTC offset. */
  export type GeoType = {
    'city': string;
    'country': string;
    'lat': number;
    'lng': number;
    'region': string;
    'tz': string;
    'utcOffsetMinutes': number;
    'zip': string;
  };

  /** The truth status of a click as seen by the affiliate network. */
  export type PostbackStatusType = 'approved' | 'disqualified' | 'pending' | 'rejected';

  /** A geo anchor for a campaign: 1–2 entries per campaign mapping campaign to area. */
  export type CampaignAnchorType = {
    'country': string;
    'lat': number;
    'lng': number;
  };

  /**
   * The fully-realized scenario world. Function properties are pre-computed
   * closures over the generated data — they do not advance RNG state on call.
   */
  export type DataType = {
    'baseEpochMs': number;
    'campaignAnchors': ReadonlyMap<string, readonly CampaignAnchorType[]>;
    'campaigns': CampaignType[];
    'campaignsForPlatform': (platformId: PlatformId.Type) => CampaignType[];
    'clicks': ClickType[];
    'clicksForPlatform': (platformId: PlatformId.Type) => ClickType[];
    'geos': GeoType[];
    'highValueGeoIdx': number;
    'lyingCampaignId': string;
    /** Every ad-platform's "lying" candidate (meta/google/tiktok/taboola first campaign) — `lyingCampaignId` is `lyingCampaignIds[0]`. */
    'lyingCampaignIds': string[];
    'offsetMinutes': number;
    'postbackTruthFor': (clickId: string) => PostbackStatusType;
    'rottenPublisherSubid': string;
  };

  // ── Private helpers ────────────────────────────────────────────────────────

  const hexSegment = (rng: Rng.ApiType, digits: number): string => {
    const hex = rng.int({ 'max': Math.pow(16, digits) - 1, 'min': 0 })
      .toString(16)
      .padStart(digits, '0');
    return hex;
  };

  const metaCampId = (rng: Rng.ApiType): string => {
    const id = `fb_camp_${String(rng.int({ 'max': 99_999_999, 'min': 10_000_000 }))}`;
    return id;
  };

  const googleCampId = (rng: Rng.ApiType): string => {
    const id = String(rng.int({ 'max': 9_999_999_999, 'min': 1_000_000_000 }));
    return id;
  };

  const tiktokCampId = (rng: Rng.ApiType): string => {
    const id = `7${String(rng.int({ 'max': 999_999_999, 'min': 100_000_000 }))}`;
    return id;
  };

  const tabolaCampId = (rng: Rng.ApiType): string => {
    const id = `tab_${String(rng.int({ 'max': 99_999, 'min': 10_000 }))}`;
    return id;
  };

  const OFFER_IDS = ['offer_01_auto', 'offer_02_medicare', 'offer_03_solar', 'offer_04_debt'] as const;

  const DEVICES = ['desktop', 'mobile', 'tablet'] as const;

  // Platforms whose generators see all clicks (they are cross-source truth layers)
  const isGlobalPlatform = (platformId: PlatformId.Type): boolean => {
    return platformId === 'cake'
      || platformId === 'everflow'
      || platformId === 'highlevel'
      || platformId === 'hubspot'
      || platformId === 'klaviyo'
      || platformId === 'mailchimp'
      || platformId === 'redtrack'
      || platformId === 'tune';
  };

  const localHourFromEpoch = (epochMs: number, utcOffsetMinutes: number): number => {
    const localMs = epochMs + utcOffsetMinutes * 60_000;
    return new Date(localMs).getUTCHours();
  };

  // ── Static geo table ───────────────────────────────────────────────────────
  //
  // Geo quality tiers govern default postback approval probability (absent
  // planted findings). Tier A (US) = 78% approval; Tier B (CA/GB/AU) = 62%;
  // tier is determined by country at runtime rather than storing it here.
  //
  // Click generation weights: ~65% US (indices 0–9), ~35% tier-B intl (10–13).
  // Finding 2 (Phoenix evening) is always index 0.

  const GEOS: GeoType[] = [
    // Index 0 — HIGH VALUE (Finding 2): Phoenix, AZ (America/Phoenix, UTC-7, no DST)
    {
      'city': 'Phoenix',
      'country': 'US',
      'lat': 33.4484,
      'lng': -112.074,
      'region': 'AZ',
      'tz': 'America/Phoenix',
      'utcOffsetMinutes': -420,
      'zip': '85004'
    },
    // Indices 1–9: remaining US cities (Tier A)
    {
      'city': 'Los Angeles',
      'country': 'US',
      'lat': 34.0522,
      'lng': -118.2437,
      'region': 'CA',
      'tz': 'America/Los_Angeles',
      'utcOffsetMinutes': -480,
      'zip': '90001'
    },
    {
      'city': 'Denver',
      'country': 'US',
      'lat': 39.7392,
      'lng': -104.9903,
      'region': 'CO',
      'tz': 'America/Denver',
      'utcOffsetMinutes': -420,
      'zip': '80201'
    },
    {
      'city': 'Chicago',
      'country': 'US',
      'lat': 41.8781,
      'lng': -87.6298,
      'region': 'IL',
      'tz': 'America/Chicago',
      'utcOffsetMinutes': -360,
      'zip': '60601'
    },
    {
      'city': 'New York',
      'country': 'US',
      'lat': 40.7128,
      'lng': -74.006,
      'region': 'NY',
      'tz': 'America/New_York',
      'utcOffsetMinutes': -300,
      'zip': '10001'
    },
    {
      'city': 'Dallas',
      'country': 'US',
      'lat': 32.7767,
      'lng': -96.797,
      'region': 'TX',
      'tz': 'America/Chicago',
      'utcOffsetMinutes': -360,
      'zip': '75201'
    },
    {
      'city': 'Miami',
      'country': 'US',
      'lat': 25.7617,
      'lng': -80.1918,
      'region': 'FL',
      'tz': 'America/New_York',
      'utcOffsetMinutes': -300,
      'zip': '33101'
    },
    {
      'city': 'Seattle',
      'country': 'US',
      'lat': 47.6062,
      'lng': -122.3321,
      'region': 'WA',
      'tz': 'America/Los_Angeles',
      'utcOffsetMinutes': -480,
      'zip': '98101'
    },
    {
      'city': 'Atlanta',
      'country': 'US',
      'lat': 33.749,
      'lng': -84.388,
      'region': 'GA',
      'tz': 'America/New_York',
      'utcOffsetMinutes': -300,
      'zip': '30301'
    },
    {
      'city': 'Las Vegas',
      'country': 'US',
      'lat': 36.1699,
      'lng': -115.1398,
      'region': 'NV',
      'tz': 'America/Los_Angeles',
      'utcOffsetMinutes': -480,
      'zip': '89101'
    },
    // Indices 10–13: Tier B (CA / GB / AU) — solid international lead-gen markets
    {
      'city': 'Toronto',
      'country': 'CA',
      'lat': 43.6532,
      'lng': -79.3832,
      'region': 'ON',
      'tz': 'America/Toronto',
      'utcOffsetMinutes': -300,
      'zip': 'M5H 2N2'
    },
    {
      'city': 'Vancouver',
      'country': 'CA',
      'lat': 49.2827,
      'lng': -123.1207,
      'region': 'BC',
      'tz': 'America/Vancouver',
      'utcOffsetMinutes': -480,
      'zip': 'V5K 0A1'
    },
    {
      'city': 'London',
      'country': 'GB',
      'lat': 51.5074,
      'lng': -0.1278,
      'region': 'England',
      'tz': 'Europe/London',
      'utcOffsetMinutes': 0,
      'zip': 'EC1A 1BB'
    },
    {
      'city': 'Sydney',
      'country': 'AU',
      'lat': -33.8688,
      'lng': 151.2093,
      'region': 'NSW',
      'tz': 'Australia/Sydney',
      'utcOffsetMinutes': 600,
      'zip': '2000'
    }
  ];

  // Last index of US geos (indices 0–9) — used for weighted click geo selection.
  const US_GEO_MAX_IDX = 9;

  // ── Geo-clustering helpers ─────────────────────────────────────────────────

  /**
   * Weighted campaign country selector: 72% US | 15% CA | 8% GB | 5% AU.
   * Mirrors the click-level tier-1 concentration while assigning per-campaign
   * identity. Uses anchorRng — disjoint from the main click-generation stream.
   */
  const selectCampaignCountry = (anchorRng: Rng.ApiType): string => {
    const p = anchorRng.float({ 'max': 1, 'min': 0 });
    if (p < 0.72) { return 'US'; }
    if (p < 0.87) { return 'CA'; }
    if (p < 0.95) { return 'GB'; }
    return 'AU';
  };

  /**
   * Derive 1–2 area anchor geoIdxs for a campaign in the given GEOS country.
   * Each candidate is validated via GeohashTzMap.lookup to confirm the curated
   * coordinate is actually inside the expected country. Falls back to [lo].
   */
  const deriveAnchorIdxs = (
    country: string,
    anchorRng: Rng.ApiType,
    geos: GeoType[]
  ): readonly number[] => {
    const range = GEO_COUNTRY_RANGES[country];
    if (range === undefined) { return [0]; }

    const [lo, hi] = range;
    const wantTwo = hi > lo && anchorRng.bool({ 'probability': 0.5 });
    const targetCount = wantTwo ? 2 : 1;
    const picked: number[] = [];
    const seen = new Set<number>();

    for (let attempt = 0; attempt < 20 && picked.length < targetCount; attempt++) {
      const idx = anchorRng.int({ 'max': hi, 'min': lo });
      if (seen.has(idx)) { continue; }
      seen.add(idx);
      const geo = geos[idx];
      if (geo === undefined) { continue; }
      const resolved = getGeoMap().lookup(geo.lat, geo.lng);
      if (resolved.country === country) {
        picked.push(idx);
      }
    }

    return picked.length > 0 ? picked : [lo];
  };

  // ── create ─────────────────────────────────────────────────────────────────

  /** Builds a fully-realized Scenario world from the resolved options. */
  export const create = (input: { readonly 'options': ResolvedOptions.Type }): DataType => {
    const { options } = input;
    const rng = Rng.create({ 'seed': options.seed });

    // Base epoch: anchor + seed-derived day offset (0–29 days)
    const baseEpochMs = BASE_ANCHOR_MS + (options.seed % WINDOW_DAYS) * 86_400_000;

    // UTC offset for the scenario window (fixed at -420, Phoenix anchor)
    const offsetMinutes = -420;

    // ── Campaigns ──────────────────────────────────────────────────────────
    const campaigns: CampaignType[] = [
      // Meta — 3 campaigns; first is the "lying campaign" (Finding 3)
      {
        'campaignId': metaCampId(rng),
        'campaignName': rng.pick({ 'items': ['Medicare Advantage Push', 'AZ Medicare Q4', 'Medicare Leads - Desktop'] }),
        'offerId': OFFER_IDS[1] ?? 'offer_02_medicare',
        'platform': 'meta'
      },
      {
        'campaignId': metaCampId(rng),
        'campaignName': rng.pick({ 'items': ['Auto Insurance - Mobile', 'Auto Leads West Coast', 'Car Insurance AZ+NV'] }),
        'offerId': OFFER_IDS[0] ?? 'offer_01_auto',
        'platform': 'meta'
      },
      {
        'campaignId': metaCampId(rng),
        'campaignName': rng.pick({ 'items': ['Solar Panel Leads', 'Residential Solar SW', 'Solar - AZ Desktop'] }),
        'offerId': OFFER_IDS[2] ?? 'offer_03_solar',
        'platform': 'meta'
      },
      // Google — 2 campaigns
      {
        'campaignId': googleCampId(rng),
        'campaignName': rng.pick({ 'items': ['Medicare Advantage|Search|Exact', 'Medicare Sup|BMM|US'] }),
        'offerId': OFFER_IDS[1] ?? 'offer_02_medicare',
        'platform': 'google'
      },
      {
        'campaignId': googleCampId(rng),
        'campaignName': rng.pick({ 'items': ['Auto Insurance|Search|Broad', 'Car Insurance|Display|US'] }),
        'offerId': OFFER_IDS[0] ?? 'offer_01_auto',
        'platform': 'google'
      },
      // TikTok — 2 campaigns
      {
        'campaignId': tiktokCampId(rng),
        'campaignName': rng.pick({ 'items': ['Debt Relief - Video Feed', 'Debt Settlement TikTok'] }),
        'offerId': OFFER_IDS[3] ?? 'offer_04_debt',
        'platform': 'tiktok'
      },
      {
        'campaignId': tiktokCampId(rng),
        'campaignName': rng.pick({ 'items': ['Solar Awareness - Video', 'Go Solar TikTok US'] }),
        'offerId': OFFER_IDS[2] ?? 'offer_03_solar',
        'platform': 'tiktok'
      },
      // Taboola — 2 campaigns
      {
        'campaignId': tabolaCampId(rng),
        'campaignName': rng.pick({ 'items': ['Medicare Native US', 'Medicare - Taboola Desktop'] }),
        'offerId': OFFER_IDS[1] ?? 'offer_02_medicare',
        'platform': 'taboola'
      },
      {
        'campaignId': tabolaCampId(rng),
        'campaignName': rng.pick({ 'items': ['Auto Insurance Native', 'Car Ins - Taboola Mobile'] }),
        'offerId': OFFER_IDS[0] ?? 'offer_01_auto',
        'platform': 'taboola'
      }
    ];

    // Finding 3: the first campaign of every ad platform that emits spend_fact
    // (meta/google/tiktok/taboola) is a "lying" candidate — not just Meta's.
    // Which one actually surfaces in a given generation run depends entirely
    // on which ad platform is selected; marking all four guarantees the
    // finding survives any platform subset, not only ones that include meta.
    // lyingCampaignId (singular) stays the first candidate for backward
    // compatibility with existing scenario consumers.
    const AD_PLATFORMS_WITH_SPEND: readonly PlatformId.Type[] = ['meta', 'google', 'tiktok', 'taboola'];
    const lyingCampaignIds: string[] = AD_PLATFORMS_WITH_SPEND
      .map((platformId) => { const result = campaigns.find((c) => { return c.platform === platformId; });
        return result; })
      .filter((c): c is CampaignType => { return c !== undefined; })
      .map((c) => { const result = c.campaignId;
        return result; });
    const lyingCampaignIdSet = new Set(lyingCampaignIds);
    const lyingCampaignId = lyingCampaignIds[0] ?? '';

    // Finding 1: rotten publisher subid
    const rottenPublisherSubid = `pub_rotten_${String(options.seed % 999).padStart(3, '0')}`;

    // ── Geo-clustering setup ───────────────────────────────────────────────
    //
    // anchorRng: a disjoint RNG stream (seed XOR ANCHOR_SEED_XOR) used for
    // all geo anchor and jitter decisions. This keeps the main `rng` stream
    // (device, timestamp, clickHex, subid, txnId) byte-identical with the
    // pre-clustering behaviour, so non-geo fields are unaffected.

    // Build the live geos array. For targetCountry values outside GEOS_COUNTRIES
    // (e.g. 'DE', 'ZW'), append a synthetic entry from CountryCentroid so that
    // all generators (affiliate + CRM) can resolve the correct country + coords.
    const geos: GeoType[] = [...GEOS];
    let targetCountryGeoIdx: number | null = null;

    if (options.targetCountry !== null && !GEOS_COUNTRIES.has(options.targetCountry)) {
      const centroid = CountryCentroid.lookup({ 'country': options.targetCountry });
      if (centroid !== null) {
        geos.push({
          'city': '',
          'country': options.targetCountry,
          'lat': centroid.lat,
          'lng': centroid.lng,
          'region': '',
          'tz': 'UTC',
          'utcOffsetMinutes': 0,
          'zip': ''
        });
        targetCountryGeoIdx = geos.length - 1;
      }
    }

    const anchorRng = Rng.create({ 'seed': options.seed ^ ANCHOR_SEED_XOR });

    // Pre-compute per-campaign anchor geoIdx arrays (1–2 per campaign).
    // When targetCountry is set, all campaigns anchor to that country.
    const campaignAnchorIdxMap = new Map<string, readonly number[]>();
    const campaignAnchorEntries = new Map<string, readonly CampaignAnchorType[]>();
    const geoClusterProb = options.geoClusterProb;
    const anchorJitterDeg = options.anchorJitterDeg;

    for (const campaign of campaigns) {
      let anchorIdxs: readonly number[];

      if (options.targetCountry !== null) {
        // targetCountry mode: every campaign anchors to the target country.
        if (targetCountryGeoIdx !== null) {
          // Non-GEOS country: all campaigns use the synthetic entry.
          anchorIdxs = [targetCountryGeoIdx];
        } else {
          // GEOS country (US/CA/GB/AU): pick from that country's geoIdx range.
          anchorIdxs = deriveAnchorIdxs(options.targetCountry, anchorRng, geos);
        }
      } else {
        // Demo mode: weighted tier selection → US 72%, CA 15%, GB 8%, AU 5%.
        const country = selectCampaignCountry(anchorRng);
        anchorIdxs = deriveAnchorIdxs(country, anchorRng, geos);
      }

      campaignAnchorIdxMap.set(campaign.campaignId, anchorIdxs);
      campaignAnchorEntries.set(
        campaign.campaignId,
        anchorIdxs.map((idx) => {
          const g = geos[idx] ?? geos[0]!;
          return { 'country': g.country, 'lat': g.lat, 'lng': g.lng } satisfies CampaignAnchorType;
        })
      );
    }

    // ── Clicks ─────────────────────────────────────────────────────────────
    const clickCount = Math.max(50, options.count);
    const clicks: ClickType[] = [];

    for (let i = 0; i < clickCount; i += 1) {
      const campaign = rng.pick({ 'items': campaigns });
      // main rng: unchanged from pre-clustering — device, timestamp, etc. unaffected.

      // Campaign-anchored geo selection via anchorRng (disjoint from main rng).
      // 80% draws from the campaign's 1–2 area anchors → dense pocket clusters.
      // 20% spread across the full geos range → realistic long-tail diversity.
      const anchors = campaignAnchorIdxMap.get(campaign.campaignId) ?? [0];
      let geoIdx: number;
      if (anchorRng.bool({ 'probability': geoClusterProb })) {
        // Clustered: pick from campaign anchor geoIdxs.
        const pickIdx = anchors.length === 1
          ? 0
          : anchorRng.int({ 'max': anchors.length - 1, 'min': 0 });
        geoIdx = anchors[pickIdx] ?? 0;
      } else {
        // Spread: weighted random from full geos table (65% US, 35% tier-B+long-tail).
        geoIdx = anchorRng.bool({ 'probability': 0.65 })
          ? anchorRng.int({ 'max': US_GEO_MAX_IDX, 'min': 0 })
          : anchorRng.int({ 'max': geos.length - 1, 'min': 0 });
      }

      // Jitter lat/lng ±0.10° around the geoIdx city coords. Stays within
      // the same geohash-3 cell (~5° × 5°) as the anchor city, so every
      // generator that emits click.lat/click.lng lands in the same bucket.
      const anchorGeo = geos[geoIdx] ?? geos[0]!;
      const lat = anchorGeo.lat + anchorRng.float({ 'max': anchorJitterDeg, 'min': -anchorJitterDeg });
      const lng = anchorGeo.lng + anchorRng.float({ 'max': anchorJitterDeg, 'min': -anchorJitterDeg });

      const device = rng.pick({ 'items': DEVICES });

      // Timestamp: spread uniformly across the 30-day window
      const dayOffset = rng.int({ 'max': WINDOW_DAYS - 1, 'min': 0 });
      const secondOffset = rng.int({ 'max': 86_399, 'min': 0 });
      const epochMs = baseEpochMs - dayOffset * 86_400_000 - secondOffset * 1_000;

      // Platform-specific click IDs
      const clickHex = hexSegment(rng, 8);
      const fbclid = campaign.platform === 'meta' ? `fb_clk_${clickHex}` : null;
      const gclid = campaign.platform === 'google' ? `GCLID${clickHex.toUpperCase()}` : null;
      const ttclid = campaign.platform === 'tiktok' ? `tt_${clickHex}` : null;

      // Finding 1: 25% of clicks are from the rotten publisher
      const isRotten = rng.bool({ 'probability': 0.25 });
      const subid = isRotten
        ? rottenPublisherSubid
        : `sub_${String(i).padStart(4, '0')}_${hexSegment(rng, 4)}`;

      clicks.push({
        'campaignId': campaign.campaignId,
        'clickId': `clk_${String(i).padStart(6, '0')}`,
        'device': device,
        'epochMs': epochMs,
        'fbclid': fbclid,
        'gclid': gclid,
        'geoIdx': geoIdx,
        'lat': lat,
        'lng': lng,
        'subid': subid,
        'transactionId': `txn_${String(i).padStart(6, '0')}_${hexSegment(rng, 4)}`,
        'ttclid': ttclid
      });
    }

    // ── Postback truth map (pre-computed, not RNG-on-call) ─────────────────
    const postbackTruth = new Map<string, PostbackStatusType>();
    const clicksLen = clicks.length;

    for (let i = 0; i < clicksLen; i += 1) {
      const click = clicks[i];
      if (click === undefined) {
        continue;
      }

      let truth: PostbackStatusType;

      if (click.subid === rottenPublisherSubid) {
        // Finding 1: rotten publisher → mostly rejected, some disqualified
        truth = rng.bool({ 'probability': 0.85 }) ? 'rejected' : 'disqualified';
      } else if (lyingCampaignIdSet.has(click.campaignId)) {
        // Finding 3: any lying campaign candidate → mostly disqualified (duplicates)
        truth = rng.bool({ 'probability': 0.75 }) ? 'disqualified' : 'rejected';
      } else if (click.geoIdx === HIGH_VALUE_GEO_IDX) {
        // Finding 2: Phoenix geo — check local evening hours
        const geo = geos[click.geoIdx];
        const localHour = geo !== undefined
          ? localHourFromEpoch(click.epochMs, geo.utcOffsetMinutes)
          : localHourFromEpoch(click.epochMs, -420);
        if (localHour >= 18 && localHour <= 22) {
          // Evening pocket: always approved, higher payout handled by postback generators
          truth = 'approved';
        } else {
          // Phoenix outside evening — still good US traffic, Tier A rate
          truth = rng.bool({ 'probability': options.approvalRateTierA }) ? 'approved' : 'rejected';
        }
      } else {
        // Geo-tier approval rates: Tier A (US) uses approvalRateTierA,
        // Tier B (CA/GB/AU) uses approvalRateTierB — both from resolved options.
        // Concentrating traffic in these markets AND varying quality by tier creates
        // the pocket-level differentiation needed for scale/watchlist/poison scoring.
        const clickGeo = geos[click.geoIdx];
        const country = clickGeo?.country ?? 'US';
        const approvalProb = country === 'US' ? options.approvalRateTierA : options.approvalRateTierB;
        truth = rng.bool({ 'probability': approvalProb }) ? 'approved' : 'rejected';
      }

      postbackTruth.set(click.clickId, truth);
    }

    // ── Accessors ──────────────────────────────────────────────────────────

    const campaignsForPlatform = (platformId: PlatformId.Type): CampaignType[] => {
      if (isGlobalPlatform(platformId)) {
        return campaigns;
      }
      return campaigns.filter((c) => {
        return c.platform === platformId;
      });
    };

    const clicksForPlatform = (platformId: PlatformId.Type): ClickType[] => {
      if (isGlobalPlatform(platformId)) {
        return clicks;
      }
      const platCampaignIds = new Set<string>(
        campaigns
          .filter((c) => {
            return c.platform === platformId;
          })
          .map((c) => {
            const id = c.campaignId;
            return id;
          })
      );
      return clicks.filter((c) => {
        const inSet = platCampaignIds.has(c.campaignId);
        return inSet;
      });
    };

    const postbackTruthFor = (clickId: string): PostbackStatusType => {
      return postbackTruth.get(clickId) ?? 'rejected';
    };

    return {
      'baseEpochMs': baseEpochMs,
      'campaignAnchors': campaignAnchorEntries,
      'campaigns': campaigns,
      'campaignsForPlatform': campaignsForPlatform,
      'clicks': clicks,
      'clicksForPlatform': clicksForPlatform,
      'geos': geos,
      'highValueGeoIdx': HIGH_VALUE_GEO_IDX,
      'lyingCampaignId': lyingCampaignId,
      'lyingCampaignIds': lyingCampaignIds,
      'offsetMinutes': offsetMinutes,
      'postbackTruthFor': postbackTruthFor,
      'rottenPublisherSubid': rottenPublisherSubid
    };
  };

}
