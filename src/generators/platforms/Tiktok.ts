/**
 * Tiktok — TikTok Ads Manager CSV export generator.
 * Emits aggregated day × campaign × ad-group × ad rows that faithfully replicate
 * a real TikTok Ads custom report export (Date, Campaign name, Campaign ID,
 * Ad group name, Ad group ID, Ad name, Ad ID, Cost, Impressions, Clicks,
 * CTR (%), CPC, Conversions, Cost per conversion, CPM).
 * Cost values are plain decimals; CTR (%) is a bare decimal like "1.23".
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

export namespace Tiktok {

  const AD_GROUP_LABELS = ['Interest Targeting', 'Lookalike Audience'] as const;
  const AD_CREATIVE_LABELS = ['Video A', 'Video B'] as const;

  const emitRows = async function* (input: {
    readonly 'options': ResolvedOptions.Type;
    readonly 'scenario': Scenario.DataType;
  }): AsyncIterable<RawRow.Type> {
    // Satisfies require-await: all data is synchronous but the contract is AsyncIterable
    await Promise.resolve();
    const { options, scenario } = input;
    const rng = Rng.create({ 'seed': options.seed + 3 });
    const values = Values.create({ 'rng': rng });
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

    // Emit rows: campaign × day × ad-group × ad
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
        const firstClick = dayClicks[0];
        const dayEpochMs = firstClick !== undefined ? firstClick.epochMs : scenario.baseEpochMs;

        for (let ai = 0; ai < AD_GROUP_LABELS.length; ai += 1) {
          const adGroupLabel = AD_GROUP_LABELS[ai];
          if (adGroupLabel === undefined) {
            continue;
          }

          for (let adi = 0; adi < AD_CREATIVE_LABELS.length; adi += 1) {
            const adCreativeLabel = AD_CREATIVE_LABELS[adi];
            if (adCreativeLabel === undefined) {
              continue;
            }

            // Scenario clicks gate which campaign×day×ad-group×ad rows exist;
            // the literal count is not the reported magnitude.
            const slots = AD_GROUP_LABELS.length * AD_CREATIVE_LABELS.length;
            const slotIdx = ai * AD_CREATIVE_LABELS.length + adi;
            const slotsPerBucket = Math.ceil(dayClicks.length / slots);
            const startIdx = slotIdx * slotsPerBucket;
            const endIdx = Math.min(startIdx + slotsPerBucket, dayClicks.length);
            const scenarioSlotClicks = endIdx - startIdx;
            if (scenarioSlotClicks <= 0) {
              continue;
            }

            const adGroupId = `${campaign.campaignId}_ag${String(ai + 1)}`;
            const adId = `${campaign.campaignId}_ag${String(ai + 1)}_ad${String(adi + 1)}`;
            const adGroupName = `${campaign.campaignName} — ${adGroupLabel}`;
            const adName = `${campaign.campaignName} | ${adCreativeLabel}`;

            // Realistic aggregate magnitudes: draw CTR and clicks, derive
            // impressions = clicks ÷ (CTR/100) so clicks ≤ impressions.
            const ctrRaw = values.number({ 'schema': FieldSchemas.ctrTiktok });
            const slotClicks = values.integer({ 'schema': FieldSchemas.clicksTiktok });
            const impressions = Math.round(slotClicks / (ctrRaw / 100));
            const cpc = values.number({ 'schema': FieldSchemas.cpc });
            const cost = slotClicks * cpc;
            const cpm = (cost / Math.max(1, impressions)) * 1000;
            const conversions = Math.round(slotClicks * rng.float({ 'max': 0.10, 'min': 0 }));
            const costPerConv = conversions > 0 ? cost / conversions : 0;

            const chaosP = options.chaos;

            const dateCell = Dates.mixedFormat({
              'epochMs': dayEpochMs,
              'offsetMinutes': 0,
              'rng': rng,
              'styles': ['iso_date', 'iso_date', 'us_slash']
            });

            const row: RawRow.Type = {};

            row['Date'] = Chaos.maybeDrop({
              'probability': chaosP * 0.05,
              'rng': rng,
              'value': dateCell
            });
            row['Campaign name'] = Chaos.maybeDrop({
              'probability': chaosP * 0.08,
              'rng': rng,
              'value': campaign.campaignName
            });
            row['Campaign ID'] = campaign.campaignId;
            row['Ad group name'] = Chaos.maybeDrop({
              'probability': chaosP * 0.08,
              'rng': rng,
              'value': adGroupName
            });
            row['Ad group ID'] = adGroupId;
            row['Ad name'] = Chaos.maybeDrop({
              'probability': chaosP * 0.08,
              'rng': rng,
              'value': adName
            });
            row['Ad ID'] = adId;

            row['Cost'] = rng.bool({ 'probability': chaosP * 0.12 })
              ? Chaos.garbleNumber({ 'rng': rng, 'value': parseFloat(cost.toFixed(2)) })
              : parseFloat(cost.toFixed(2));

            row['Impressions'] = rng.bool({ 'probability': chaosP * 0.10 })
              ? Chaos.garbleNumber({ 'rng': rng, 'value': impressions })
              : impressions;

            row['Clicks'] = rng.bool({ 'probability': chaosP * 0.10 })
              ? Chaos.garbleNumber({ 'rng': rng, 'value': slotClicks })
              : slotClicks;

            // TikTok CTR (%) column is a bare decimal, e.g. "1.23"
            row['CTR (%)'] = parseFloat(ctrRaw.toFixed(2));
            row['CPC'] = parseFloat(cpc.toFixed(2));

            row['Conversions'] = rng.bool({ 'probability': chaosP * 0.10 })
              ? Chaos.garbleNumber({ 'rng': rng, 'value': conversions })
              : conversions;

            row['Cost per conversion'] = parseFloat(costPerConv.toFixed(2));
            row['CPM'] = parseFloat(cpm.toFixed(2));

            yield row;
          }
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
