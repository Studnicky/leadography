/**
 * Taboola — Taboola Backstage campaign-summary JSON export generator.
 * Emits aggregated day × campaign × site rows that faithfully replicate the
 * Taboola Backstage API campaign-summary report response shape (snake_case,
 * JSON-first). The registry wave serializes rows under { "results": [...],
 * "metadata": { ... } } via Json.serialize with wrapKey: 'results'.
 * date uses Taboola's native format: "YYYY-MM-DD HH:MM:SS.0" (sql + ".0").
 * The site dimension reflects Taboola's publisher-level breakdown — key for
 * detecting the rotten-publisher pocket (Finding 1).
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

export namespace Taboola {

  type SiteEntryType = {
    readonly 'displayName': string;
    readonly 'domain': string;
  };

  const SITES: readonly SiteEntryType[] = [
    { 'displayName': 'MSN', 'domain': 'msn.com' },
    { 'displayName': 'Fox News', 'domain': 'foxnews.com' },
    { 'displayName': 'The Weather Channel', 'domain': 'weather.com' },
    { 'displayName': 'CBS News', 'domain': 'cbsnews.com' },
    { 'displayName': 'USA Today', 'domain': 'usatoday.com' }
  ];

  const emitRows = async function* (input: {
    readonly 'options': ResolvedOptions.Type;
    readonly 'scenario': Scenario.DataType;
  }): AsyncIterable<RawRow.Type> {
    // Satisfies require-await: all data is synchronous but the contract is AsyncIterable
    await Promise.resolve();
    const { options, scenario } = input;
    const rng = Rng.create({ 'seed': options.seed + 4 });
    const values = Values.create({ 'rng': rng });
    const campaigns = scenario.campaignsForPlatform('taboola');
    const clicks = scenario.clicksForPlatform('taboola');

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

    // Emit rows: campaign × day × site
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

        // Taboola sql date format + ".0" suffix, e.g. "2026-06-24 00:00:00.0"
        const sqlDate = Dates.format({
          'epochMs': dayEpochMs,
          'offsetMinutes': 0,
          'rng': rng,
          'style': 'sql'
        });
        const tabDate = `${sqlDate}.0`;

        for (let si = 0; si < SITES.length; si += 1) {
          const site = SITES[si];
          if (site === undefined) {
            continue;
          }

          // Scenario clicks gate which campaign×day×site rows exist; the
          // literal count is not the reported magnitude.
          const slotsPerSite = Math.ceil(dayClicks.length / SITES.length);
          const startIdx = si * slotsPerSite;
          const endIdx = Math.min(startIdx + slotsPerSite, dayClicks.length);
          const scenarioSlotClicks = endIdx - startIdx;
          if (scenarioSlotClicks <= 0) {
            continue;
          }

          // Realistic aggregate magnitudes: draw CTR and clicks, derive
          // impressions = clicks ÷ (CTR/100) so clicks ≤ impressions.
          const ctr = values.number({ 'schema': FieldSchemas.ctrTaboola });
          const siteClicks = values.integer({ 'schema': FieldSchemas.clicksTaboola });
          const impressions = Math.round(siteClicks / (ctr / 100));
          const cpcBase = values.number({ 'schema': FieldSchemas.cpc });
          const spent = siteClicks * cpcBase;
          const cpc = siteClicks > 0 ? spent / siteClicks : 0;
          const cpaConversions = Math.round(siteClicks * rng.float({ 'max': 0.08, 'min': 0 }));
          const cpa = cpaConversions > 0 ? spent / cpaConversions : 0;

          const chaosP = options.chaos;

          const row: RawRow.Type = {};

          // Taboola date format: "YYYY-MM-DD HH:MM:SS.0"
          row['date'] = Chaos.maybeDrop({
            'probability': chaosP * 0.05,
            'rng': rng,
            'value': tabDate
          });

          row['campaign'] = campaign.campaignId;

          row['campaign_name'] = Chaos.maybeDrop({
            'probability': chaosP * 0.08,
            'rng': rng,
            'value': campaign.campaignName
          });

          row['site'] = site.domain;

          row['site_name'] = Chaos.maybeDrop({
            'probability': chaosP * 0.08,
            'rng': rng,
            'value': site.displayName
          });

          row['impressions'] = rng.bool({ 'probability': chaosP * 0.10 })
            ? Chaos.garbleNumber({ 'rng': rng, 'value': impressions })
            : impressions;

          row['clicks'] = rng.bool({ 'probability': chaosP * 0.10 })
            ? Chaos.garbleNumber({ 'rng': rng, 'value': siteClicks })
            : siteClicks;

          row['spent'] = rng.bool({ 'probability': chaosP * 0.12 })
            ? Chaos.garbleNumber({ 'rng': rng, 'value': parseFloat(spent.toFixed(4)) })
            : parseFloat(spent.toFixed(4));

          row['cpc'] = parseFloat(cpc.toFixed(4));
          row['ctr'] = parseFloat(ctr.toFixed(4));
          row['cpa'] = parseFloat(cpa.toFixed(4));
          row['cpa_conversions'] = cpaConversions;
          row['currency'] = 'USD';

          yield row;
        }
      }
    }
  };

  export const generator: PlatformGenerator.Type = {
    'baseFilename': 'taboola_export',
    'format': 'json',
    'id': 'taboola',
    'label': 'Taboola',
    'mimeType': 'application/json',
    'recordKinds': ['spend_fact'],
    'rows': (input) => {
      const iter = emitRows(input);
      return iter;
    }
  };

}
