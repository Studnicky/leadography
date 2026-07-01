/**
 * Meta — Meta Ads Manager CSV export generator.
 *
 * Emits full-fidelity breakdown rows replicating a real Meta Ads Manager
 * Breakdown report: campaign × day × ad-set × (geo × device × placement),
 * capped at SAMPLING_LIMITS.maxRowsPerCampaignDay per campaign-day-adset.
 *
 * Column set (real Meta Ads Manager headers):
 *   REQUIRED  — Reporting starts, Reporting ends, Campaign name, Campaign ID,
 *               Ad set name, Ad set ID, Ad name, Ad ID, Account name,
 *               Amount spent (USD), Link clicks, Result indicator.
 *   OPTIONAL  — Impressions, Reach, Frequency, CTR (link click-through rate),
 *               CPC (cost per link click) (USD), Results,
 *               Country, Region, DMA region, Placement, Impression device.
 *
 * Finding 3 is reflected: the lying campaign carries inflated Results values
 * that downstream CRM will largely disqualify.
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
import { Values } from '../internal/Values.js';
import { FieldSchemas } from '../schemas/FieldSchemas.js';

export namespace Meta {

  const ACCOUNT_NAME = 'Acme Lead Gen LLC';
  const AD_SET_LABELS = ['18-34 Mobile', '35-64 Desktop'] as const;
  const RESULT_INDICATOR = 'actions:onsite_conversion.lead_grouped';

  /**
   * DMA region strings for US cities present in Breakdown.GEO_TABLE.
   * Non-US cities resolve to '' (no DMA concept outside the US).
   */
  const DMA_LOOKUP: ReadonlyMap<string, string> = new Map([
    ['Chicago', 'Chicago IL'],
    ['Houston', 'Houston TX'],
    ['Los Angeles', 'Los Angeles CA'],
    ['New York', 'New York NY'],
    ['Phoenix', 'Phoenix AZ']
  ]);

  type ComboType = {
    readonly 'device': Breakdown.DeviceType;
    readonly 'geo': Breakdown.GeoEntryType;
    readonly 'placement': string;
  };

  /**
   * Sample up to `count` unique strings from a pool. Deduplicates by value.
   * Returns at least one entry when the pool is non-empty.
   */
  const sampleUnique = (input: {
    readonly 'count': number;
    readonly 'pool': readonly string[];
    readonly 'rng': Rng.ApiType;
  }): string[] => {
    const seen = new Set<string>();
    const result: string[] = [];
    for (let i = 0; i < input.count * 2 && result.length < input.count; i += 1) {
      const val = input.rng.pick({ 'items': input.pool });
      if (!seen.has(val)) {
        seen.add(val);
        result.push(val);
      }
    }
    return result;
  };

  /**
   * Sample up to `count` unique device types from Breakdown.DEVICE_POOL.
   * Deduplicates by value; falls back to the last-picked device if all
   * attempts exhaust the dedup budget.
   */
  const sampleDevices = (input: {
    readonly 'count': number;
    readonly 'rng': Rng.ApiType;
  }): Breakdown.DeviceType[] => {
    const seen = new Set<string>();
    const result: Breakdown.DeviceType[] = [];
    for (let i = 0; i < input.count * 2 && result.length < input.count; i += 1) {
      const dev = input.rng.pick({ 'items': Breakdown.DEVICE_POOL });
      if (!seen.has(dev)) {
        seen.add(dev);
        result.push(dev);
      }
    }
    if (result.length === 0) {
      result.push(input.rng.pick({ 'items': Breakdown.DEVICE_POOL }));
    }
    return result;
  };

  /**
   * Build geo × device × placement combos capped at maxRowsPerCampaignDay.
   */
  const buildCombos = (input: {
    readonly 'devices': Breakdown.DeviceType[];
    readonly 'geos': Breakdown.GeoEntryType[];
    readonly 'placements': string[];
  }): ComboType[] => {
    const combos: ComboType[] = [];
    geoLoop: for (const geo of input.geos) {
      for (const device of input.devices) {
        for (const placement of input.placements) {
          if (combos.length >= Breakdown.SAMPLING_LIMITS.maxRowsPerCampaignDay) {
            break geoLoop;
          }
          combos.push({ 'device': device, 'geo': geo, 'placement': placement });
        }
      }
    }
    return combos;
  };

  const emitRows = async function* (input: {
    readonly 'options': ResolvedOptions.Type;
    readonly 'scenario': Scenario.DataType;
  }): AsyncIterable<RawRow.Type> {
    // Satisfies require-await: all data is synchronous but the contract is AsyncIterable
    await Promise.resolve();
    const { options, scenario } = input;
    const rng = Rng.create({ 'seed': options.seed + 1 });
    const values = Values.create({ 'rng': rng });
    // One per-run emptiness rate governs all OPTIONAL fields (REQ-GEN-3).
    const emptyRate = Breakdown.resolveEmptyRate({ 'emptyRateMax': options.emptyRateMax, 'emptyRateMin': options.emptyRateMin, 'override': options.blankFillRate, 'rng': rng });
    const campaigns = scenario.campaignsForPlatform('meta');
    const clicks = scenario.clicksForPlatform('meta');

    // Build day-click map: `campaignId||isoDate` → mutable click array
    const dayClickMap = new Map<string, Scenario.ClickType[]>();

    for (let i = 0; i < clicks.length; i += 1) {
      const click = clicks[i];
      if (click === undefined) {
        continue;
      }
      const dayStr = Dates.format({
        'epochMs': click.epochMs,
        'offsetMinutes': 0,
        'rng': rng,
        'style': 'iso_date'
      });
      const mapKey = `${click.campaignId}||${dayStr}`;
      const prior = dayClickMap.get(mapKey) ?? [];
      prior.push(click);
      dayClickMap.set(mapKey, prior);
    }

    const chaosP = options.chaos;

    // Emit rows: campaign × day × ad-set × breakdown combo
    for (let ci = 0; ci < campaigns.length; ci += 1) {
      const campaign = campaigns[ci];
      if (campaign === undefined) {
        continue;
      }
      const isLying = campaign.campaignId === scenario.lyingCampaignId;

      for (const [mapKey, dayClicks] of dayClickMap.entries()) {
        const prefix = `${campaign.campaignId}||`;
        if (!mapKey.startsWith(prefix)) {
          continue;
        }
        const firstClick = dayClicks[0];
        const dayEpochMs = firstClick !== undefined ? firstClick.epochMs : scenario.baseEpochMs;

        for (let ai = 0; ai < AD_SET_LABELS.length; ai += 1) {
          const adSetLabel = AD_SET_LABELS[ai];
          if (adSetLabel === undefined) {
            continue;
          }

          // Gate on scenario-slot presence (mirrors original behaviour)
          const slotsPerSet = Math.ceil(dayClicks.length / AD_SET_LABELS.length);
          const startIdx = ai * slotsPerSet;
          const endIdx = Math.min(startIdx + slotsPerSet, dayClicks.length);
          if (endIdx - startIdx <= 0) {
            continue;
          }

          const adSetId = `${campaign.campaignId}_as${String(ai + 1)}`;
          const adId = `${campaign.campaignId}_ad${String(ai + 1)}`;
          const adSetName = `${campaign.campaignName} | ${adSetLabel}`;
          const adName = `${campaign.campaignName} — Ad ${String(ai + 1)}`;

          // ── Aggregate metrics for this campaign-day-adset ──────────────────
          const ctr = values.number({ 'schema': FieldSchemas.ctrMeta });
          const totalLinkClicks = values.integer({ 'schema': FieldSchemas.clicksMeta });
          const totalImpressions = Math.round(totalLinkClicks / (ctr / 100));
          const frequency = values.number({ 'schema': FieldSchemas.frequency });
          const totalReach = Math.round(totalImpressions / frequency);
          const cpc = values.number({ 'schema': FieldSchemas.cpc });
          const totalSpend = totalLinkClicks * cpc;

          // Per-click conversion model (Finding 3 for the lying campaign)
          const conversionProbability = isLying
            ? rng.float({ 'max': 0.95, 'min': 0.70 })
            : rng.float({ 'max': 0.18, 'min': 0.08 });
          let totalResults = 0;
          for (let cc = 0; cc < totalLinkClicks; cc += 1) {
            if (rng.bool({ 'probability': conversionProbability })) {
              totalResults += 1;
            }
          }

          // ── Sample breakdown dimensions ────────────────────────────────────
          const sampledGeos: Breakdown.GeoEntryType[] = [];
          for (let g = 0; g < Breakdown.SAMPLING_LIMITS.geosPerCampaignDay; g += 1) {
            sampledGeos.push(Breakdown.pickGeo({ 'geoTierBias': options.geoTierBias, 'rng': rng, 'targetCountry': options.targetCountry }));
          }
          if (sampledGeos.length === 0) {
            sampledGeos.push(Breakdown.pickGeo({ 'geoTierBias': options.geoTierBias, 'rng': rng, 'targetCountry': options.targetCountry }));
          }

          const sampledDevices = sampleDevices({
            'count': Breakdown.SAMPLING_LIMITS.devicesPerCampaignDay,
            'rng': rng
          });

          // Build meta placement pool and sample unique placements
          const metaPlacements = ['feed', 'instagram_feed', 'stories', 'audience_network', 'reels'] as const;
          const sampledPlacements = sampleUnique({
            'count': Breakdown.SAMPLING_LIMITS.placementsPerCampaignDay,
            'pool': metaPlacements,
            'rng': rng
          });
          if (sampledPlacements.length === 0) {
            sampledPlacements.push(Breakdown.placement({ 'platform': 'meta', 'rng': rng }) ?? 'feed');
          }

          const combos = buildCombos({
            'devices': sampledDevices,
            'geos': sampledGeos,
            'placements': sampledPlacements
          });

          if (combos.length === 0) {
            continue;
          }
          const rowCount = combos.length;

          // Mostly iso_date; chaos injects occasional us_slash
          const reportingDate = Dates.mixedFormat({
            'epochMs': dayEpochMs,
            'offsetMinutes': 0,
            'rng': rng,
            'styles': ['iso_date', 'iso_date', 'us_slash']
          });

          for (let ri = 0; ri < rowCount; ri += 1) {
            const combo = combos[ri];
            if (combo === undefined) {
              continue;
            }

            // Proportional metric split across breakdown rows
            const rowLinkClicks = Math.max(1, Math.round(totalLinkClicks / rowCount));
            const rowImpressions = Math.round(totalImpressions / rowCount);
            const rowReach = Math.round(totalReach / rowCount);
            const rowSpend = parseFloat((totalSpend / rowCount).toFixed(2));
            const rowResults = Math.round(totalResults / rowCount);

            // DMA region: US cities only; empty for international geos
            const dmaRegion = combo.geo.country === 'US'
              ? (DMA_LOOKUP.get(combo.geo.city) ?? '')
              : '';

            const row: RawRow.Type = {};

            // ── REQUIRED columns (never emptied) ──────────────────────────────
            row['Reporting starts'] = reportingDate;
            row['Reporting ends'] = reportingDate;
            row['Campaign name'] = campaign.campaignName;
            row['Campaign ID'] = campaign.campaignId;
            row['Ad set name'] = adSetName;
            row['Ad set ID'] = adSetId;
            row['Ad name'] = adName;
            row['Ad ID'] = adId;
            row['Account name'] = ACCOUNT_NAME;
            row['Amount spent (USD)'] = rng.bool({ 'probability': chaosP * 0.15 })
              ? Chaos.garbleNumber({ 'rng': rng, 'value': rowSpend })
              : rowSpend;
            row['Link clicks'] = rng.bool({ 'probability': chaosP * 0.10 })
              ? Chaos.garbleNumber({ 'rng': rng, 'value': rowLinkClicks })
              : rowLinkClicks;
            row['Result indicator'] = RESULT_INDICATOR;

            // ── OPTIONAL columns (emptied at per-run emptyRate) ───────────────
            row['Impressions'] = Chaos.maybeDrop({
              'probability': emptyRate,
              'rng': rng,
              'value': rowImpressions
            });
            row['Reach'] = Chaos.maybeDrop({
              'probability': emptyRate,
              'rng': rng,
              'value': rowReach
            });
            row['Frequency'] = Chaos.maybeDrop({
              'probability': emptyRate,
              'rng': rng,
              'value': parseFloat(frequency.toFixed(2))
            });
            row['CTR (link click-through rate)'] = Chaos.maybeDrop({
              'probability': emptyRate,
              'rng': rng,
              'value': `${parseFloat(ctr.toFixed(4)).toString()}%`
            });
            row['CPC (cost per link click) (USD)'] = Chaos.maybeDrop({
              'probability': emptyRate,
              'rng': rng,
              'value': parseFloat(cpc.toFixed(2))
            });
            row['Results'] = Chaos.maybeDrop({
              'probability': emptyRate,
              'rng': rng,
              'value': rng.bool({ 'probability': chaosP * 0.10 })
                ? Chaos.garbleNumber({ 'rng': rng, 'value': rowResults })
                : rowResults
            });

            // Geo breakdown columns — OPTIONAL
            row['Country'] = Chaos.maybeDrop({
              'probability': emptyRate,
              'rng': rng,
              'value': combo.geo.country
            });
            row['Region'] = Chaos.maybeDrop({
              'probability': emptyRate,
              'rng': rng,
              'value': combo.geo.region
            });
            row['DMA region'] = Chaos.maybeDrop({
              'probability': emptyRate,
              'rng': rng,
              'value': dmaRegion
            });

            // Device / placement breakdown columns — OPTIONAL
            row['Placement'] = Chaos.maybeDrop({
              'probability': emptyRate,
              'rng': rng,
              'value': combo.placement
            });
            row['Impression device'] = Chaos.maybeDrop({
              'probability': emptyRate,
              'rng': rng,
              'value': combo.device
            });

            yield row;
          }
        }
      }
    }
  };

  export const generator: PlatformGenerator.Type = {
    'baseFilename': 'meta_ads_export',
    'format': 'csv',
    'id': 'meta',
    'label': 'Meta Ads',
    'mimeType': 'text/csv',
    'recordTypes': ['spend_fact'],
    'rows': (input) => {
      const iter = emitRows(input);
      return iter;
    }
  };

}
