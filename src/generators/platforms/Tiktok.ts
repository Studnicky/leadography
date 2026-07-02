/**
 * Tiktok — TikTok Ads Manager CSV export generator.
 *
 * Emits one row per (campaign × day × geo × device × placement) sample,
 * capped at SAMPLING_LIMITS.maxRowsPerCampaignDay (8) per campaign-day,
 * faithfully replicating a real TikTok Ads custom report export.
 *
 * Columns emitted (exact header match):
 *   Date, Campaign name, Campaign ID, Ad group name, Ad group ID,
 *   Ad name, Ad ID, Cost, Impressions, Clicks, CTR (%), CPC, Conversions,
 *   Cost per conversion, CPM,
 *   Country, Region, City, Device, Placement type.
 *
 * Required columns (never emptied):
 *   Date, Campaign ID, Ad group ID, Ad ID, Cost,
 *   CTR (%) / Cost per conversion / CPM (detectionSchema.required),
 *   Conversions (carries reportedConversions — the "platform metrics lie"
 *   planted finding's evidence column; never dropped or garbled into absence).
 *
 * Optional columns (emptied at per-run emptiness rate):
 *   Country, Region, City, Device, Placement type.
 *   Secondary metrics use chaos garble, not emptiness-rate drop.
 *
 * CTR (%) is a bare decimal (e.g. 1.23) per TikTok format.
 * Cost / Impressions / Clicks / Conversions are split proportionally across
 * breakdown rows for the campaign-day.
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

export namespace Tiktok {

  const AD_GROUP_LABELS: readonly string[] = ['Interest Targeting', 'Lookalike Audience'];
  const AD_CREATIVE_LABELS: readonly string[] = ['Video A', 'Video B'];

  type ComboType = {
    readonly 'device': Breakdown.DeviceType;
    readonly 'geo': Breakdown.GeoEntryType;
    readonly 'placementStr': string;
  };

  /**
   * Sample a geo × device × placement cartesian product for one campaign-day,
   * capped at SAMPLING_LIMITS.maxRowsPerCampaignDay.
   * Devices are de-duplicated so each row carries a distinct device type.
   * Placements fall back to 'in_feed' if the rng exhausts the pool.
   */
  const sampleCombos = (input: {
    readonly 'geoTierBias': number;
    readonly 'rng': Rng.ApiType;
    readonly 'targetCountry': string | null;
  }): readonly ComboType[] => {
    const { geoTierBias, rng, targetCountry } = input;

    const geos: Breakdown.GeoEntryType[] = [];
    for (let g = 0; g < Breakdown.SAMPLING_LIMITS.geosPerCampaignDay; g += 1) {
      geos.push(Breakdown.pickGeo({ 'geoTierBias': geoTierBias, 'rng': rng, 'targetCountry': targetCountry }));
    }

    const deviceSet = new Set<Breakdown.DeviceType>();
    let attempts = 0;
    while (deviceSet.size < Breakdown.SAMPLING_LIMITS.devicesPerCampaignDay && attempts < 30) {
      deviceSet.add(rng.pick({ 'items': Breakdown.DEVICE_POOL }));
      attempts += 1;
    }
    const devices = Array.from(deviceSet);

    const placementPool: string[] = [];
    for (let p = 0; p < Breakdown.SAMPLING_LIMITS.placementsPerCampaignDay; p += 1) {
      const pStr = Breakdown.placement({ 'platform': 'tiktok', 'rng': rng });
      if (pStr !== null) {
        placementPool.push(pStr);
      }
    }
    if (placementPool.length === 0) {
      placementPool.push('in_feed');
    }

    const combos: ComboType[] = [];
    let done = false;
    for (let gi = 0; gi < geos.length && !done; gi += 1) {
      const geo = geos[gi];
      if (geo === undefined) {
        continue;
      }
      for (let di = 0; di < devices.length && !done; di += 1) {
        const device = devices[di];
        if (device === undefined) {
          continue;
        }
        for (let pi = 0; pi < placementPool.length && !done; pi += 1) {
          const placementStr = placementPool[pi];
          if (placementStr === undefined) {
            continue;
          }
          combos.push({ 'device': device, 'geo': geo, 'placementStr': placementStr });
          if (combos.length >= Breakdown.SAMPLING_LIMITS.maxRowsPerCampaignDay) {
            done = true;
          }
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
    const rng = Rng.create({ 'seed': options.seed + 3 });
    const values = Values.create({ 'rng': rng });
    const emptyRate = Breakdown.resolveEmptyRate({ 'emptyRateMax': options.emptyRateMax, 'emptyRateMin': options.emptyRateMin, 'override': options.blankFillRate, 'rng': rng });
    const campaigns = scenario.campaignsForPlatform('tiktok');
    const clicks = scenario.clicksForPlatform('tiktok');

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

    // Emit rows: campaign × day × (geo × device × placement breakdown)
    for (let ci = 0; ci < campaigns.length; ci += 1) {
      const campaign = campaigns[ci];
      if (campaign === undefined) {
        continue;
      }

      for (const [mapKey, dayClicks] of dayClickMap.entries()) {
        const prefix = `${campaign.campaignId}||`;
        if (!mapKey.startsWith(prefix)) {
          continue;
        }
        if (dayClicks.length === 0) {
          continue;
        }

        const firstClick = dayClicks[0];
        const dayEpochMs = firstClick !== undefined ? firstClick.epochMs : scenario.baseEpochMs;

        const combos = sampleCombos({ 'geoTierBias': options.geoTierBias, 'rng': rng, 'targetCountry': options.targetCountry });
        if (combos.length === 0) {
          continue;
        }

        const rowCount = combos.length;

        // Total metrics for this campaign-day; split proportionally across breakdown rows
        const ctrRaw = values.number({ 'schema': FieldSchemas.ctrTiktok });
        const totalClicks = values.integer({ 'schema': FieldSchemas.clicksTiktok });
        const totalImpressions = Math.round(totalClicks / (ctrRaw / 100));
        const cpc = values.number({ 'schema': FieldSchemas.cpc });
        const totalCost = totalClicks * cpc;
        const totalConversions = Math.round(totalClicks * rng.float({ 'max': 0.10, 'min': 0 }));
        const cpm = (totalCost / Math.max(1, totalImpressions)) * 1000;
        const costPerConvTotal = totalConversions > 0 ? totalCost / totalConversions : 0;

        const chaosP = options.chaos;

        const dateCell = Dates.mixedFormat({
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

          // Ad-group and ad labels round-robined over breakdown rows
          const ai = ri % AD_GROUP_LABELS.length;
          const adi = Math.floor(ri / AD_GROUP_LABELS.length) % AD_CREATIVE_LABELS.length;
          const adGroupLabel: string = AD_GROUP_LABELS[ai] ?? 'Interest Targeting';
          const adCreativeLabel: string = AD_CREATIVE_LABELS[adi] ?? 'Video A';
          const adGroupId = `${campaign.campaignId}_ag${String(ai + 1)}`;
          const adId = `${campaign.campaignId}_ag${String(ai + 1)}_ad${String(adi + 1)}`;
          const adGroupName = `${campaign.campaignName} — ${adGroupLabel}`;
          const adName = `${campaign.campaignName} | ${adCreativeLabel}`;

          // Proportional metric split
          const rowClicks = Math.round(totalClicks / rowCount);
          const rowImpressions = Math.round(totalImpressions / rowCount);
          const rowCost = parseFloat((totalCost / rowCount).toFixed(2));
          const rowConversions = Math.round(totalConversions / rowCount);
          const rowCostPerConv = rowConversions > 0
            ? rowCost / rowConversions
            : parseFloat(costPerConvTotal.toFixed(2));

          const row: RawRow.Type = {};

          // ── REQUIRED — never emptied ─────────────────────────────────────
          row['Date'] = dateCell;
          row['Campaign ID'] = campaign.campaignId;
          row['Ad group ID'] = adGroupId;
          row['Ad ID'] = adId;

          // Cost is REQUIRED (primary metric): garble allowed, drop forbidden
          row['Cost'] = rng.bool({ 'probability': chaosP * 0.12 })
            ? Chaos.garbleNumber({ 'rng': rng, 'value': rowCost })
            : rowCost;

          // detectionSchema.required — never emptied
          row['CTR (%)'] = parseFloat(ctrRaw.toFixed(2));
          row['Cost per conversion'] = parseFloat(rowCostPerConv.toFixed(2));
          row['CPM'] = parseFloat(cpm.toFixed(2));

          // Conversions is REQUIRED (the "platform metrics lie" planted
          // finding's evidence column): plain assignment, no drop, no garble.
          row['Conversions'] = rowConversions;

          // ── Dimension labels — low-probability chaos drop ─────────────────
          row['Campaign name'] = Chaos.maybeDrop({
            'probability': chaosP * 0.08,
            'rng': rng,
            'value': campaign.campaignName
          });
          row['Ad group name'] = Chaos.maybeDrop({
            'probability': chaosP * 0.08,
            'rng': rng,
            'value': adGroupName
          });
          row['Ad name'] = Chaos.maybeDrop({
            'probability': chaosP * 0.08,
            'rng': rng,
            'value': adName
          });

          // ── Secondary metrics — chaos garble (not drop) ───────────────────
          row['Impressions'] = rng.bool({ 'probability': chaosP * 0.10 })
            ? Chaos.garbleNumber({ 'rng': rng, 'value': rowImpressions })
            : rowImpressions;

          row['Clicks'] = rng.bool({ 'probability': chaosP * 0.10 })
            ? Chaos.garbleNumber({ 'rng': rng, 'value': rowClicks })
            : rowClicks;

          row['CPC'] = parseFloat(cpc.toFixed(2));

          // ── OPTIONAL — geo / device / placement (per-run emptiness rate) ──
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
          row['City'] = Chaos.maybeDrop({
            'probability': emptyRate,
            'rng': rng,
            'value': combo.geo.city
          });
          row['Device'] = Chaos.maybeDrop({
            'probability': emptyRate,
            'rng': rng,
            'value': combo.device
          });
          row['Placement type'] = Chaos.maybeDrop({
            'probability': emptyRate,
            'rng': rng,
            'value': combo.placementStr
          });

          yield row;
        }
      }
    }
  };

  export const generator: PlatformGenerator.Type = {
    'baseFilename': 'tiktok_ads_export',
    'format': 'csv',
    'id': 'tiktok',
    'label': 'TikTok Ads',
    'mimeType': 'text/csv',
    'recordTypes': ['spend_fact'],
    'rows': (input) => {
      const iter = emitRows(input);
      return iter;
    }
  };

}
