/**
 * Taboola — Taboola Backstage campaign-summary JSON export generator.
 * Emits aggregated day × campaign rows broken down by geo × device (platform),
 * faithfully replicating the Taboola Backstage API campaign-summary report response
 * shape (snake_case, JSON-first). The registry wave serializes rows under
 * { "results": [...], "metadata": { ... } } via Json.serialize with wrapKey: 'results'.
 * date uses Taboola's native format: "YYYY-MM-DD HH:MM:SS.0" (sql + ".0").
 *
 * Dimensional breakdown: each campaign-day emits up to SAMPLING_LIMITS.maxRowsPerCampaignDay
 * rows partitioned by geo (country/region) × device (platform), with impressions/clicks/
 * spent/cpa_conversions split proportionally across rows. Publisher site (site/site_name)
 * is assigned per row from the platform placement vocabulary and reflects the
 * rotten-publisher pocket (Finding 1).
 *
 * Field classification:
 *   REQUIRED  — date, campaign, spent, cpa_conversions (never emptied; detection anchors)
 *   OPTIONAL  — all other columns, emptied at the per-run emptiness rate via Chaos.maybeDrop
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

export namespace Taboola {

  type SiteEntryType = {
    readonly 'displayName': string;
    readonly 'domain': string;
  };

  /**
   * Publisher site vocabulary keyed by Breakdown.placement() slug.
   * Covers every entry in Breakdown.PLACEMENT_MAP['taboola'].
   */
  const SITE_MAP: ReadonlyMap<string, SiteEntryType> = new Map([
    ['cbsnews_desktop',  { 'displayName': 'CBS News',            'domain': 'cbsnews.com'  }],
    ['cnn_desktop',      { 'displayName': 'CNN',                 'domain': 'cnn.com'      }],
    ['foxnews_desktop',  { 'displayName': 'Fox News',            'domain': 'foxnews.com'  }],
    ['msn_tablet',       { 'displayName': 'MSN',                 'domain': 'msn.com'      }],
    ['nbcnews_mobile',   { 'displayName': 'NBC News',            'domain': 'nbcnews.com'  }],
    ['usatoday_desktop', { 'displayName': 'USA Today',           'domain': 'usatoday.com' }],
    ['weather_mobile',   { 'displayName': 'The Weather Channel', 'domain': 'weather.com'  }],
    ['yahoo_desktop',    { 'displayName': 'Yahoo',               'domain': 'yahoo.com'    }]
  ]);

  const DEFAULT_SITE: SiteEntryType = { 'displayName': 'MSN', 'domain': 'msn.com' };

  type BreakdownCellType = {
    readonly 'device': Breakdown.DeviceType;
    readonly 'geo': Breakdown.GeoEntryType;
  };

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

    // Per-run optional-field emptiness rate (one RNG consumption at init)
    const emptyRate = Breakdown.resolveEmptyRate({ 'emptyRateMax': options.emptyRateMax, 'emptyRateMin': options.emptyRateMin, 'override': options.blankFillRate, 'rng': rng });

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

    // Emit rows: campaign × day × (geo × device breakdown)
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

        // Sample geos and devices for this campaign-day
        const sampledGeos: Breakdown.GeoEntryType[] = [];
        for (let g = 0; g < Breakdown.SAMPLING_LIMITS.geosPerCampaignDay; g += 1) {
          sampledGeos.push(Breakdown.pickGeo({ 'geoTierBias': options.geoTierBias, 'rng': rng, 'targetCountry': options.targetCountry }));
        }

        const sampledDevices: Breakdown.DeviceType[] = [];
        for (let d = 0; d < Breakdown.SAMPLING_LIMITS.devicesPerCampaignDay; d += 1) {
          sampledDevices.push(rng.pick({ 'items': Breakdown.DEVICE_POOL }));
        }

        // Cross-product geo × device, capped at maxRowsPerCampaignDay
        const breakdownRows: BreakdownCellType[] = [];
        outerLoop: for (let gi = 0; gi < sampledGeos.length; gi += 1) {
          const geo = sampledGeos[gi];
          if (geo === undefined) {
            continue;
          }
          for (let di = 0; di < sampledDevices.length; di += 1) {
            if (breakdownRows.length >= Breakdown.SAMPLING_LIMITS.maxRowsPerCampaignDay) {
              break outerLoop;
            }
            const device = sampledDevices[di];
            if (device === undefined) {
              continue;
            }
            breakdownRows.push({ 'device': device, 'geo': geo });
          }
        }

        const rowCount = breakdownRows.length;
        if (rowCount === 0) {
          continue;
        }

        // Total campaign-day metrics — split proportionally across breakdown rows
        const ctr = values.number({ 'schema': FieldSchemas.ctrTaboola });
        const totalClicks = values.integer({ 'schema': FieldSchemas.clicksTaboola });
        const totalImpressions = Math.round(totalClicks / (ctr / 100));
        const cpcBase = values.number({ 'schema': FieldSchemas.cpc });
        const totalSpent = totalClicks * cpcBase;
        const totalCpaConversions = Math.round(totalClicks * rng.float({ 'max': 0.08, 'min': 0 }));

        const chaosP = options.chaos;

        for (let bi = 0; bi < breakdownRows.length; bi += 1) {
          const cell = breakdownRows[bi];
          if (cell === undefined) {
            continue;
          }

          // Proportional metric split — equal share per breakdown row
          const rowClicks = Math.round(totalClicks / rowCount);
          const rowImpressions = Math.round(totalImpressions / rowCount);
          const rowSpent = totalSpent / rowCount;
          const rowCpaConversions = Math.round(totalCpaConversions / rowCount);
          const rowCpc = rowClicks > 0 ? rowSpent / rowClicks : 0;
          const rowCpa = rowCpaConversions > 0 ? rowSpent / rowCpaConversions : 0;

          // Publisher site: pick via placement slug vocabulary
          const siteSlug = Breakdown.placement({ 'platform': 'taboola', 'rng': rng }) ?? 'msn_tablet';
          const siteEntry = SITE_MAP.get(siteSlug) ?? DEFAULT_SITE;

          const row: RawRow.Type = {};

          // ── REQUIRED (never emptied) ────────────────────────────────────────
          row['date'] = tabDate;
          row['campaign'] = campaign.campaignId;
          row['cpa_conversions'] = rowCpaConversions;
          row['spent'] = rng.bool({ 'probability': chaosP * 0.12 })
            ? Chaos.garbleNumber({ 'rng': rng, 'value': parseFloat(rowSpent.toFixed(4)) })
            : parseFloat(rowSpent.toFixed(4));

          // ── OPTIONAL (emptied at emptyRate) ────────────────────────────────

          row['campaign_name'] = Chaos.maybeDrop({
            'probability': emptyRate,
            'rng': rng,
            'value': campaign.campaignName
          });

          row['site'] = Chaos.maybeDrop({
            'probability': emptyRate,
            'rng': rng,
            'value': siteEntry.domain
          });

          row['site_name'] = Chaos.maybeDrop({
            'probability': emptyRate,
            'rng': rng,
            'value': siteEntry.displayName
          });

          const rawImpressions = rng.bool({ 'probability': chaosP * 0.10 })
            ? Chaos.garbleNumber({ 'rng': rng, 'value': rowImpressions })
            : rowImpressions;
          row['impressions'] = Chaos.maybeDrop({
            'probability': emptyRate,
            'rng': rng,
            'value': rawImpressions
          });

          const rawClicks = rng.bool({ 'probability': chaosP * 0.10 })
            ? Chaos.garbleNumber({ 'rng': rng, 'value': rowClicks })
            : rowClicks;
          row['clicks'] = Chaos.maybeDrop({
            'probability': emptyRate,
            'rng': rng,
            'value': rawClicks
          });

          row['cpc'] = Chaos.maybeDrop({
            'probability': emptyRate,
            'rng': rng,
            'value': parseFloat(rowCpc.toFixed(4))
          });

          row['ctr'] = Chaos.maybeDrop({
            'probability': emptyRate,
            'rng': rng,
            'value': parseFloat(ctr.toFixed(4))
          });

          row['cpa'] = Chaos.maybeDrop({
            'probability': emptyRate,
            'rng': rng,
            'value': parseFloat(rowCpa.toFixed(4))
          });

          row['currency'] = Chaos.maybeDrop({
            'probability': emptyRate,
            'rng': rng,
            'value': 'USD'
          });

          // ── Dimensional breakdown fields (geo + device) — OPTIONAL ──────────
          row['country'] = Chaos.maybeDrop({
            'probability': emptyRate,
            'rng': rng,
            'value': cell.geo.country
          });

          row['region'] = Chaos.maybeDrop({
            'probability': emptyRate,
            'rng': rng,
            'value': cell.geo.region
          });

          row['platform'] = Chaos.maybeDrop({
            'probability': emptyRate,
            'rng': rng,
            'value': cell.device
          });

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
    'recordTypes': ['spend_fact'],
    'rows': (input) => {
      const iter = emitRows(input);
      return iter;
    }
  };

}
