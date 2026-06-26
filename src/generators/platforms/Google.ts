/**
 * Google — Google Ads UI CSV export generator.
 * Emits aggregated day × campaign × ad-group rows that faithfully replicate a
 * real Google Ads report export (Day, Campaign, Campaign ID, Campaign state,
 * Ad group, Ad group ID, Currency code, Clicks, Impr., CTR, Avg. CPC, Cost,
 * Conversions, Conv. value, Conv. rate). A final totals row with blank dimension
 * cells and summed metrics mirrors the "Total" row Google appends to UI exports.
 * Note: the 2-line preamble Google prepends (report title + date range) is
 * omitted because the row-object model is header-driven and cannot represent
 * free-form text rows above the header without corrupting the column schema.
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

export namespace Google {

  const AD_GROUP_LABELS = ['Exact Match', 'Broad Match'] as const;
  const CAMPAIGN_STATE = 'enabled';
  const CURRENCY_CODE = 'USD';

  const emitRows = async function* (input: {
    readonly 'options': ResolvedOptions.Type;
    readonly 'scenario': Scenario.DataType;
  }): AsyncIterable<RawRow.Type> {
    // Satisfies require-await: all data is synchronous but the contract is AsyncIterable
    await Promise.resolve();
    const { options, scenario } = input;
    const rng = Rng.create({ 'seed': options.seed + 2 });
    const values = Values.create({ 'rng': rng });
    const campaigns = scenario.campaignsForPlatform('google');
    const clicks = scenario.clicksForPlatform('google');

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

    // Accumulators for the totals footer row
    let totalClicks = 0;
    let totalImpressions = 0;
    let totalCost = 0;
    let totalConversions = 0;
    let totalConvValue = 0;

    // Emit rows: campaign × day × ad-group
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

          // Scenario clicks gate which campaign×day×ad-group rows exist; the
          // literal count is not the reported magnitude.
          const slotsPerGroup = Math.ceil(dayClicks.length / AD_GROUP_LABELS.length);
          const startIdx = ai * slotsPerGroup;
          const endIdx = Math.min(startIdx + slotsPerGroup, dayClicks.length);
          const scenarioSlotClicks = endIdx - startIdx;
          if (scenarioSlotClicks <= 0) {
            continue;
          }

          const adGroupId = `${campaign.campaignId}_ag${String(ai + 1)}`;
          const adGroupName = `${campaign.campaignName} — ${adGroupLabel}`;

          // Realistic aggregate magnitudes: draw CTR and clicks, derive
          // impressions = clicks ÷ (CTR/100) so clicks ≤ impressions.
          const ctr = values.number({ 'schema': FieldSchemas.ctrGoogle });
          const groupClicks = values.integer({ 'schema': FieldSchemas.clicksGoogle });
          const impressions = Math.round(groupClicks / (ctr / 100));
          const cpc = values.number({ 'schema': FieldSchemas.cpc });
          const cost = groupClicks * cpc;
          const conversions = rng.float({ 'max': groupClicks * 0.15, 'min': 0 });
          const convRate = (conversions / Math.max(1, groupClicks)) * 100;
          const convValue = conversions * rng.float({ 'max': 85, 'min': 20 });

          // Google formats CTR as "4.21%" and Conv. rate as "12.50%"
          const ctrStr = `${parseFloat(ctr.toFixed(2)).toString()}%`;
          const convRateStr = `${parseFloat(convRate.toFixed(2)).toString()}%`;

          totalClicks += groupClicks;
          totalImpressions += impressions;
          totalCost += cost;
          totalConversions += conversions;
          totalConvValue += convValue;

          const chaosP = options.chaos;

          // Google uses iso_date for Day column
          const dayCell = Dates.mixedFormat({
            'epochMs': dayEpochMs,
            'offsetMinutes': 0,
            'rng': rng,
            'styles': ['iso_date', 'iso_date', 'iso_date', 'us_slash']
          });

          const row: RawRow.Type = {};

          row['Day'] = Chaos.maybeDrop({
            'probability': chaosP * 0.05,
            'rng': rng,
            'value': dayCell
          });
          row['Campaign'] = Chaos.maybeDrop({
            'probability': chaosP * 0.08,
            'rng': rng,
            'value': campaign.campaignName
          });
          row['Campaign ID'] = campaign.campaignId;
          row['Campaign state'] = CAMPAIGN_STATE;
          row['Ad group'] = Chaos.maybeDrop({
            'probability': chaosP * 0.08,
            'rng': rng,
            'value': adGroupName
          });
          row['Ad group ID'] = adGroupId;
          row['Currency code'] = CURRENCY_CODE;

          row['Clicks'] = rng.bool({ 'probability': chaosP * 0.10 })
            ? Chaos.garbleNumber({ 'rng': rng, 'value': groupClicks })
            : groupClicks;

          row['Impr.'] = rng.bool({ 'probability': chaosP * 0.10 })
            ? Chaos.garbleNumber({ 'rng': rng, 'value': impressions })
            : impressions;

          row['CTR'] = ctrStr;
          row['Avg. CPC'] = parseFloat(cpc.toFixed(2));

          row['Cost'] = rng.bool({ 'probability': chaosP * 0.12 })
            ? Chaos.garbleNumber({ 'rng': rng, 'value': parseFloat(cost.toFixed(2)) })
            : parseFloat(cost.toFixed(2));

          row['Conversions'] = parseFloat(conversions.toFixed(2));
          row['Conv. value'] = parseFloat(convValue.toFixed(2));
          row['Conv. rate'] = convRateStr;

          yield row;
        }
      }
    }

    // Totals footer row — Campaign/Day blank, metrics summed
    const totalCtrRaw = (totalClicks / Math.max(1, totalImpressions)) * 100;
    const totalConvRateRaw = (totalConversions / Math.max(1, totalClicks)) * 100;

    const totalsRow: RawRow.Type = {};
    totalsRow['Day'] = '';
    totalsRow['Campaign'] = '';
    totalsRow['Campaign ID'] = '';
    totalsRow['Campaign state'] = '';
    totalsRow['Ad group'] = '';
    totalsRow['Ad group ID'] = '';
    totalsRow['Currency code'] = CURRENCY_CODE;
    totalsRow['Clicks'] = totalClicks;
    totalsRow['Impr.'] = totalImpressions;
    totalsRow['CTR'] = `${parseFloat(totalCtrRaw.toFixed(2)).toString()}%`;
    totalsRow['Avg. CPC'] = totalClicks > 0 ? parseFloat((totalCost / totalClicks).toFixed(2)) : 0;
    totalsRow['Cost'] = parseFloat(totalCost.toFixed(2));
    totalsRow['Conversions'] = parseFloat(totalConversions.toFixed(2));
    totalsRow['Conv. value'] = parseFloat(totalConvValue.toFixed(2));
    totalsRow['Conv. rate'] = `${parseFloat(totalConvRateRaw.toFixed(2)).toString()}%`;

    yield totalsRow;
  };

  export const generator: PlatformGenerator.Type = {
    'baseFilename': 'google_ads_export',
    'format': 'csv',
    'id': 'google',
    'label': 'Google Ads',
    'mimeType': 'text/csv',
    'recordKinds': ['spend_fact'],
    'rows': (input) => {
      const iter = emitRows(input);
      return iter;
    }
  };

}
