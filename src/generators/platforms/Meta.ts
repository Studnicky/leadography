/**
 * Meta — Meta Ads Manager CSV export generator.
 * Emits aggregated day × campaign × ad-set rows that faithfully replicate a
 * real Meta Ads Manager breakdown report (Reporting starts/ends, Campaign,
 * Ad set, Ad, Account name, Amount spent, Impressions, Reach, Frequency,
 * Link clicks, CTR, CPC, Results, Result indicator).
 * Finding 3 is reflected: the lying campaign carries inflated Results values
 * that downstream CRM will largely disqualify.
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

export namespace Meta {

  const ACCOUNT_NAME = 'Acme Lead Gen LLC';
  const AD_SET_LABELS = ['18-34 Mobile', '35-64 Desktop'] as const;
  const RESULT_INDICATOR = 'actions:onsite_conversion.lead_grouped';

  const emitRows = async function* (input: {
    readonly 'options': ResolvedOptions.Type;
    readonly 'scenario': Scenario.DataType;
  }): AsyncIterable<RawRow.Type> {
    // Satisfies require-await: all data is synchronous but the contract is AsyncIterable
    await Promise.resolve();
    const { options, scenario } = input;
    const rng = Rng.create({ 'seed': options.seed + 1 });
    const values = Values.create({ 'rng': rng });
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

    // Emit rows: campaign × day × ad-set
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

          // Scenario clicks gate which campaign×day×ad-set rows exist; the
          // literal count is not the reported magnitude.
          const slotsPerSet = Math.ceil(dayClicks.length / AD_SET_LABELS.length);
          const startIdx = ai * slotsPerSet;
          const endIdx = Math.min(startIdx + slotsPerSet, dayClicks.length);
          const scenarioSlotClicks = endIdx - startIdx;
          if (scenarioSlotClicks <= 0) {
            continue;
          }

          const adSetId = `${campaign.campaignId}_as${String(ai + 1)}`;
          const adId = `${campaign.campaignId}_ad${String(ai + 1)}`;
          const adSetName = `${campaign.campaignName} | ${adSetLabel}`;
          const adName = `${campaign.campaignName} — Ad ${String(ai + 1)}`;

          // Realistic aggregate magnitudes: draw CTR and clicks, derive
          // impressions = clicks ÷ (CTR/100) so clicks ≤ impressions and the
          // reported CTR sits in a media-realistic band by construction.
          const ctr = values.number({ 'schema': FieldSchemas.ctrMeta });
          const linkClicks = values.integer({ 'schema': FieldSchemas.clicksMeta });
          const impressions = Math.round(linkClicks / (ctr / 100));
          const frequency = values.number({ 'schema': FieldSchemas.frequency });
          const reach = Math.round(impressions / frequency);
          const cpc = values.number({ 'schema': FieldSchemas.cpc });
          const spendRaw = linkClicks * cpc;
          // Per-click conversion model: each link click is reported as a lead with
          // a campaign-typed probability. Genuine campaigns report a modest share
          // (~8-18%); the lying campaign (Finding 3) reports an inflated share
          // (~70-95%) that downstream CRM approval will not corroborate. Counting
          // converted clicks keeps Results an integer ≤ Link clicks by construction,
          // while a campaign's file-total stays positive and the lying campaign's
          // summed Results land several-fold above a genuine campaign of comparable
          // click volume — making the over-reporting visible on a Meta↔CRM join.
          const conversionProbability = isLying
            ? rng.float({ 'max': 0.95, 'min': 0.70 })
            : rng.float({ 'max': 0.18, 'min': 0.08 });
          let results = 0;
          for (let cc = 0; cc < linkClicks; cc += 1) {
            if (rng.bool({ 'probability': conversionProbability })) {
              results += 1;
            }
          }

          const chaosP = options.chaos;

          // Mostly iso_date; chaos injects occasional us_slash
          const reportingDate = Dates.mixedFormat({
            'epochMs': dayEpochMs,
            'offsetMinutes': 0,
            'rng': rng,
            'styles': ['iso_date', 'iso_date', 'us_slash']
          });

          const row: RawRow.Type = {};

          row['Reporting starts'] = Chaos.maybeDrop({
            'probability': chaosP * 0.05,
            'rng': rng,
            'value': reportingDate
          });
          row['Reporting ends'] = Chaos.maybeDrop({
            'probability': chaosP * 0.05,
            'rng': rng,
            'value': reportingDate
          });
          row['Campaign name'] = Chaos.maybeDrop({
            'probability': chaosP * 0.10,
            'rng': rng,
            'value': campaign.campaignName
          });
          row['Campaign ID'] = Chaos.maybeDrop({
            'probability': chaosP * 0.05,
            'rng': rng,
            'value': campaign.campaignId
          });
          row['Ad set name'] = Chaos.maybeDrop({
            'probability': chaosP * 0.10,
            'rng': rng,
            'value': adSetName
          });
          row['Ad set ID'] = Chaos.maybeDrop({
            'probability': chaosP * 0.05,
            'rng': rng,
            'value': adSetId
          });
          row['Ad name'] = Chaos.maybeDrop({
            'probability': chaosP * 0.08,
            'rng': rng,
            'value': adName
          });
          row['Ad ID'] = Chaos.maybeDrop({
            'probability': chaosP * 0.05,
            'rng': rng,
            'value': adId
          });
          row['Account name'] = ACCOUNT_NAME;

          const spendVal = parseFloat(spendRaw.toFixed(2));
          row['Amount spent (USD)'] = rng.bool({ 'probability': chaosP * 0.15 })
            ? Chaos.garbleNumber({ 'rng': rng, 'value': spendVal })
            : spendVal;

          row['Impressions'] = rng.bool({ 'probability': chaosP * 0.12 })
            ? Chaos.garbleNumber({ 'rng': rng, 'value': impressions })
            : impressions;

          row['Reach'] = reach;
          row['Frequency'] = parseFloat(frequency.toFixed(2));

          row['Link clicks'] = rng.bool({ 'probability': chaosP * 0.10 })
            ? Chaos.garbleNumber({ 'rng': rng, 'value': linkClicks })
            : linkClicks;

          row['CTR (link click-through rate)'] = `${parseFloat(ctr.toFixed(4)).toString()}%`;
          row['CPC (cost per link click) (USD)'] = parseFloat(cpc.toFixed(2));

          row['Results'] = rng.bool({ 'probability': chaosP * 0.10 })
            ? Chaos.garbleNumber({ 'rng': rng, 'value': results })
            : results;

          row['Result indicator'] = RESULT_INDICATOR;

          yield row;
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
