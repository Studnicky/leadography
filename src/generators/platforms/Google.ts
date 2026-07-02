/**
 * Google — Google Ads UI CSV export generator.
 * Emits aggregated day × campaign × geo × device × placement rows that
 * faithfully replicate a real Google Ads report export with geography and
 * device dimensions enabled. A final totals row with blank dimension cells and
 * summed metrics mirrors the "Total" row Google appends to UI exports.
 *
 * Column set (21 columns): Day, Campaign, Campaign ID, Campaign state,
 * Ad group, Ad group ID, Currency code, Clicks, Impr., CTR, Avg. CPC, Cost,
 * Conversions, Conv. value, Conv. rate, Country/Territory, Region,
 * Metro area (DMA), City, Device, Placement.
 *
 * gclid is a click-level identifier (click_view resource); aggregate UI CSV
 * exports do not carry it. gclid joins live in click-level exports only.
 *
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

import { Breakdown } from '../internal/Breakdown.js';
import { Chaos } from '../internal/Chaos.js';
import { Dates } from '../internal/Dates.js';
import { Rng } from '../internal/Rng.js';
import { Values } from '../internal/Values.js';
import { FieldSchemas } from '../schemas/FieldSchemas.js';

export namespace Google {

  const CAMPAIGN_STATE = 'enabled';
  const CURRENCY_CODE = 'USD';

  /**
   * US city → Nielsen DMA name map.
   * Only US cities listed here receive a non-empty Metro area (DMA) value.
   * All non-US cities and unlisted US cities produce an empty string.
   */
  const US_CITY_DMA: ReadonlyMap<string, string> = new Map([
    ['Chicago', 'Chicago IL'],
    ['Houston', 'Houston TX'],
    ['Los Angeles', 'Los Angeles CA'],
    ['New York', 'New York NY'],
    ['Phoenix', 'Phoenix AZ']
  ]);

  type DimRow = {
    'device': Breakdown.DeviceType;
    'geo': Breakdown.GeoEntryType;
    'placement': string;
  };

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

    // Call resolveEmptyRate exactly once at init; null override falls through to emptinessRate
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

    // Accumulators for the totals footer row
    let totalClicks = 0;
    let totalImpressions = 0;
    let totalCost = 0;
    let totalConversions = 0;
    let totalConvValue = 0;

    // Emit rows: campaign × day × (geo × device × placement) breakdown
    for (let ci = 0; ci < campaigns.length; ci += 1) {
      const campaign = campaigns[ci];
      if (campaign === undefined) {
        continue;
      }

      for (const mapKey of dayClickMap.keys()) {
        const prefix = `${campaign.campaignId}||`;
        if (!mapKey.startsWith(prefix)) {
          continue;
        }

        // Extract the iso_date string from the map key
        const dayStr = mapKey.substring(prefix.length);

        // Sample distinct geos
        const geos: Breakdown.GeoEntryType[] = [];
        const seenGeos = new Set<string>();
        for (let g = 0; g < 60 && geos.length < Breakdown.SAMPLING_LIMITS.geosPerCampaignDay; g += 1) {
          const geo = Breakdown.pickGeo({ 'geoTierBias': options.geoTierBias, 'rng': rng, 'targetCountry': options.targetCountry });
          if (!seenGeos.has(geo.city)) {
            seenGeos.add(geo.city);
            geos.push(geo);
          }
        }
        if (geos.length === 0) {
          continue;
        }

        // Sample distinct devices
        const devices: Breakdown.DeviceType[] = [];
        const seenDevices = new Set<Breakdown.DeviceType>();
        for (let d = 0; d < 100 && devices.length < Breakdown.SAMPLING_LIMITS.devicesPerCampaignDay; d += 1) {
          const device = rng.pick({ 'items': Breakdown.DEVICE_POOL });
          if (!seenDevices.has(device)) {
            seenDevices.add(device);
            devices.push(device);
          }
        }
        if (devices.length === 0) {
          continue;
        }

        // Sample distinct placements
        const placements: string[] = [];
        const seenPlacements = new Set<string>();
        for (let p = 0; p < 20 && placements.length < Breakdown.SAMPLING_LIMITS.placementsPerCampaignDay; p += 1) {
          const pl = Breakdown.placement({ 'platform': 'google', 'rng': rng });
          if (pl !== null && !seenPlacements.has(pl)) {
            seenPlacements.add(pl);
            placements.push(pl);
          }
        }
        if (placements.length === 0) {
          continue;
        }

        // Build cartesian product geo × device × placement, capped at maxRowsPerCampaignDay
        const dimRows: DimRow[] = [];
        outer: for (const geo of geos) {
          for (const device of devices) {
            for (const placement of placements) {
              if (dimRows.length >= Breakdown.SAMPLING_LIMITS.maxRowsPerCampaignDay) {
                break outer;
              }
              dimRows.push({ 'device': device, 'geo': geo, 'placement': placement });
            }
          }
        }

        if (dimRows.length === 0) {
          continue;
        }

        const rowCount = dimRows.length;

        // Generate ONE set of aggregate metrics per campaign-day group
        const ctr = values.number({ 'schema': FieldSchemas.ctrGoogle });
        const totalGroupClicks = values.integer({ 'schema': FieldSchemas.clicksGoogle });
        const impressions = Math.round(totalGroupClicks / (ctr / 100));
        const cpc = values.number({ 'schema': FieldSchemas.cpc });
        const cost = totalGroupClicks * cpc;
        const conversions = rng.float({ 'max': totalGroupClicks * 0.15, 'min': 0 });
        const convRate = (conversions / Math.max(1, totalGroupClicks)) * 100;
        const convValue = conversions * rng.float({ 'max': 85, 'min': 20 });

        // Accumulate into totals
        totalClicks += totalGroupClicks;
        totalImpressions += impressions;
        totalCost += cost;
        totalConversions += conversions;
        totalConvValue += convValue;

        // Google formats CTR as "4.21%" and Conv. rate as "12.50%"
        const ctrStr = `${parseFloat(ctr.toFixed(2)).toString()}%`;
        const convRateStr = `${parseFloat(convRate.toFixed(2)).toString()}%`;

        // Emit one row per dimension combination
        for (let ri = 0; ri < dimRows.length; ri += 1) {
          const dim = dimRows[ri];
          if (dim === undefined) {
            continue;
          }

          // Ad group alternates by row index (based on device position)
          const adGroupLabel = ri % 2 === 0 ? 'Exact Match' : 'Broad Match';
          const adGroupId = `${campaign.campaignId}_ag${String((ri % 2) + 1)}`;
          const adGroupName = `${campaign.campaignName} — ${adGroupLabel}`;

          // Split metrics proportionally: rowMetric = totalMetric / rowCount.
          // rowConversions is rounded to an integer — ConversionsPrimitive's
          // schema (the SpendEntity.reportedConversions target) requires
          // type: 'integer'; a fractional value fails validation and decodes
          // as null, silently erasing the field on every row, every seed.
          const rowClicks = Math.round(totalGroupClicks / rowCount);
          const rowImpressions = Math.round(impressions / rowCount);
          const rowCost = parseFloat((cost / rowCount).toFixed(2));
          const rowConversions = Math.round(conversions / rowCount);
          const rowConvValue = parseFloat((convValue / rowCount).toFixed(2));

          // DMA: real names only for mapped US cities; all others produce empty string
          const dmaValue = dim.geo.country === 'US' ? (US_CITY_DMA.get(dim.geo.city) ?? '') : '';

          // Google capitalizes device labels in UI CSV exports
          let deviceLabel: string;
          if (dim.device === 'mobile') {
            deviceLabel = 'Mobile';
          } else if (dim.device === 'desktop') {
            deviceLabel = 'Desktop';
          } else {
            deviceLabel = 'Tablet';
          }

          const row: RawRow.Type = {};

          // REQUIRED — never passed to Chaos.maybeDrop. Includes the adapter's
          // detectionSchema.required signature columns (Impr., Avg. CPC,
          // Conv. value) so detection never sees them emptied on any seed.
          // Conversions joins them: it carries reportedConversions, the
          // "platform metrics lie" planted finding's evidence column, and
          // must survive chaos/emptiness on every row so the finding is
          // never randomized into invisibility.
          row['Day'] = dayStr;
          row['Campaign ID'] = campaign.campaignId;
          row['Clicks'] = rowClicks;
          row['Cost'] = rowCost;
          row['Impr.'] = rowImpressions;
          row['Avg. CPC'] = parseFloat(cpc.toFixed(2));
          row['Conv. value'] = rowConvValue;
          row['Conversions'] = rowConversions;

          // OPTIONAL — apply maybeDrop at the per-run emptiness rate
          row['Campaign'] = Chaos.maybeDrop({ 'probability': emptyRate, 'rng': rng, 'value': campaign.campaignName });
          row['Campaign state'] = Chaos.maybeDrop({ 'probability': emptyRate, 'rng': rng, 'value': CAMPAIGN_STATE });
          row['Ad group'] = Chaos.maybeDrop({ 'probability': emptyRate, 'rng': rng, 'value': adGroupName });
          row['Ad group ID'] = Chaos.maybeDrop({ 'probability': emptyRate, 'rng': rng, 'value': adGroupId });
          row['Currency code'] = Chaos.maybeDrop({ 'probability': emptyRate, 'rng': rng, 'value': CURRENCY_CODE });
          row['CTR'] = Chaos.maybeDrop({ 'probability': emptyRate, 'rng': rng, 'value': ctrStr });
          row['Conv. rate'] = Chaos.maybeDrop({ 'probability': emptyRate, 'rng': rng, 'value': convRateStr });
          row['Country/Territory'] = Chaos.maybeDrop({ 'probability': emptyRate, 'rng': rng, 'value': dim.geo.country });
          row['Region'] = Chaos.maybeDrop({ 'probability': emptyRate, 'rng': rng, 'value': dim.geo.region });
          row['Metro area (DMA)'] = Chaos.maybeDrop({ 'probability': emptyRate, 'rng': rng, 'value': dmaValue });
          row['City'] = Chaos.maybeDrop({ 'probability': emptyRate, 'rng': rng, 'value': dim.geo.city });
          row['Device'] = Chaos.maybeDrop({ 'probability': emptyRate, 'rng': rng, 'value': deviceLabel });
          row['Placement'] = Chaos.maybeDrop({ 'probability': emptyRate, 'rng': rng, 'value': dim.placement });

          yield row;
        }
      }
    }

    // Totals footer row — dimension cells blank, metric cells summed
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
    totalsRow['Country/Territory'] = '';
    totalsRow['Region'] = '';
    totalsRow['Metro area (DMA)'] = '';
    totalsRow['City'] = '';
    totalsRow['Device'] = '';
    totalsRow['Placement'] = '';

    yield totalsRow;
  };

  export const generator: PlatformGenerator.Type = {
    'baseFilename': 'google_ads_export',
    'format': 'csv',
    'id': 'google',
    'label': 'Google Ads',
    'mimeType': 'text/csv',
    'recordTypes': ['spend_fact'],
    'rows': (input) => {
      const iter = emitRows(input);
      return iter;
    }
  };

}
