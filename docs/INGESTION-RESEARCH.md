# Leadography — Ingestion Research

> Part of the Leadography doc set ([PRD](./PRD.md) · [TRD](./TRD.md) ·
> [ARCHITECTURE](./ARCHITECTURE.md)). This document is the canonical source for the
> **record kinds** — `spend_fact`, `click_fact`, `lead_fact`, `postback_fact`,
> `quality_fact` — referenced elsewhere; they are realized as the
> `SpendEntity` … `QualityEntity` schemas (see [TRD](./TRD.md) "domain model").
> Geo/timezone *resolution* uses the browser-safe Cartographer `geo/` module
> ([TRD §2](./TRD.md)); the geo pipeline shapes below describe the DAG topology,
> not the resolver.

## Summary

The likely real-world input surface for Leadography is not one pristine warehouse table. It is a messy operator bundle:

- ad-platform performance exports
- affiliate or postback network reports
- CRM or lead-status exports
- optional ESP or suppression exports

The product should assume that a user drags in multiple files from different systems and expects useful answers immediately.

## Source systems that matter first

### Ad platforms

Most likely:

- Meta Ads
- Google Ads
- TikTok Ads
- Taboola

Common shape:

- aggregated performance rows by day, campaign, ad set or ad, platform, placement, geo, and device
- CSV in UI exports
- JSON in APIs

What they usually contribute:

- spend
- impressions
- clicks
- platform-reported leads or conversions
- campaign hierarchy
- placement or publisher context
- geo breakdowns
- time buckets

### Affiliate and postback systems

Most likely:

- Everflow
- TUNE / HasOffers
- CAKE
- RedTrack

Common shape:

- click- and conversion-oriented logs or aggregated reports
- transaction IDs, sub IDs, offer IDs, partner IDs, payout, revenue, status
- CSV export and JSON API response patterns

What they usually contribute:

- the joinable truth layer
- click IDs and transaction IDs
- payout and revenue
- approved or rejected status
- source and affiliate routing

### CRM and lead-ops systems

Most likely:

- HubSpot
- HighLevel

Possible later:

- Salesforce
- Close

What they usually contribute:

- lead or contact status
- custom quality flags
- lifecycle stage
- deal value
- approved or rejected outcome
- phone and email validity
- timestamps for downstream conversion

### ESP and suppression systems

Useful but optional for MVP:

- Klaviyo
- Mailchimp
- Constant Contact
- SMS platforms

What they contribute:

- unsubscribe signals
- complaint or suppression signals
- downstream engagement quality

## What the external products expose

### Meta Ads

Meta Ads Insights exposes performance reporting with customizable fields and breakdowns. Meta also exposes lead retrieval for lead ads, while Business Suite supports CSV lead downloads.

Operational implication for Leadography:

- expect aggregated spend/click/conversion rows from Insights
- expect separate lead export or lead retrieval feed for lead-ad truth
- do not assume one export contains the whole story

Sources:

- Ads Insights API: https://developers.facebook.com/documentation/ads-commerce/marketing-api/insights
- Insights breakdowns: https://developers.facebook.com/documentation/ads-commerce/marketing-api/insights/breakdowns
- Lead retrieval: https://developers.facebook.com/documentation/ads-commerce/marketing-api/guides/lead-ads/retrieving

### Google Ads

Google Ads supports UI report downloads in formats including CSV, TSV, XLSX, XML, and Google Sheets. It also exposes click-level joins through `GCLID` and report-field mappings through ValueTrack.

Operational implication for Leadography:

- `gclid` is a primary join candidate when downstream systems preserve it
- Google exports can arrive as aggregated reporting, but the attribution thread often depends on click identifiers and URL parameters
- offline conversion uploads show the identifier families worth preserving even if Leadography never uploads them back

Sources:

- Reporting/export formats: https://support.google.com/google-ads/answer/2404176?hl=en
- `click_view`: https://developers.google.com/google-ads/api/fields/v22/click_view
- ValueTrack mapping: https://developers.google.com/google-ads/api/docs/reporting/valuetrack-mapping
- Offline conversions: https://developers.google.com/google-ads/api/docs/conversions/upload-offline

### TikTok Ads

TikTok supports custom reports with chosen dimensions and metrics, and export in CSV or XLSX. The Business API exposes reporting in synchronous and asynchronous modes.

Operational implication for Leadography:

- expect campaign or ad-group-level exports first
- expect dimension and metric selection to vary by user
- field mapping cannot rely on one fixed template

Sources:

- Reporting API overview: https://business-api.tiktok.com/portal/docs?id=1738864739862530
- Reporting guide overview: https://business-api.tiktok.com/portal/docs/reporting-guides/v1.3
- Custom report export flow: https://ads.tiktok.com/help/article/create-manage-reports

### Taboola

Taboola report APIs are JSON-first and dimension-driven. The campaign summary report can break down by day, campaign, site, country, and platform, and returns consistent value columns per report.

Operational implication for Leadography:

- good fit for geo and publisher-pocket analysis
- report rows already resemble canonical aggregate facts
- refresh semantics matter because billing-cycle data can change retroactively

Sources:

- Custom reports help: https://www.taboola.com/help/en/articles/11603650-custom-report
- Reports API reference PDF: https://www.taboola.com/wp-content/uploads/2021/08/taboola-backstage-api-sc-campaign-summary-report.pdf

### Everflow

Everflow exposes aggregated reports and CSV table export. Its advertiser reporting endpoint returns table data, time-series data, and summary data, with up to 10 dimensions.

Operational implication for Leadography:

- strong source for partner, offer, sub ID, and payout truth
- supports both aggregate and export-oriented ingestion
- likely one of the best first postback-network integrations after CSV upload

Sources:

- Reporting overview: https://developers.everflow.io/api-reference/reporting-overview
- Advertiser entity report: https://developers.everflow.io/api-reference/post-advertisersreportingentity

### TUNE

TUNE’s server postback tracking centers on transaction IDs, offer IDs, affiliate IDs, and conversion parameters.

Operational implication for Leadography:

- transaction-level joins are the cleanest downstream-truth seam when available
- store original postback identifiers and parameters even when the MVP only uses a subset

Source:

- Server postback tracking: https://support.tune.com/hc/en-us/articles/1500008230642-Server-Postback-Tracking

### HubSpot and HighLevel

HubSpot exports records and their current property values and associations. HighLevel exports contacts as CSV and supports custom fields.

Operational implication for Leadography:

- CRM exports are likely to be row-oriented and custom-field heavy
- mapping UX must support arbitrary field names and quality columns

Sources:

- HubSpot record export: https://knowledge.hubspot.com/import-and-export/export-records
- HubSpot Exports API: https://developers.hubspot.com/docs/api-reference/legacy/crm/exports/guide
- HighLevel CSV export: https://help.gohighlevel.com/support/solutions/articles/48001238482-contacts-export-as-csv-upgrade

## Export formats to support

### Day-0 support

- CSV

Why:

- almost every operator can produce it today
- easiest contest demo
- easiest drag-and-drop affordance

### Internal first-class support

- JSON
- NDJSON
- gzip-compressed payloads

Why:

- real APIs return JSON
- batch exports increasingly arrive compressed
- Dagonizer cartographer already demonstrates a clean parse-and-normalize split across these forms

### Later support

- XLSX import by conversion to canonical row objects
- direct API pull connectors
- scheduled pulls to object storage

## Canonical record kinds

Leadography should normalize every incoming row into one of a small number of canonical record kinds.

### `spend_fact`

Represents aggregated advertising performance.

Suggested fields:

- `record_kind`
- `occurred_at`
- `occurred_at_utc`
- `platform`
- `account_id`
- `campaign_id`
- `campaign_name`
- `adset_id`
- `adset_name`
- `ad_id`
- `ad_name`
- `placement`
- `publisher`
- `device`
- `country`
- `region`
- `city`
- `timezone`
- `landing_page_url`
- `offer_id`
- `impressions`
- `clicks`
- `spend`
- `reported_conversions`
- `source_file_id`
- `source_row_number`

### `click_fact`

Represents a click-level or near-click-level join surface.

Suggested fields:

- `record_kind`
- `occurred_at`
- `platform`
- `click_id`
- `gclid`
- `fbclid`
- `ttclid`
- `msclkid`
- `subid`
- `subid_1` through `subid_5`
- `campaign_id`
- `adset_id`
- `ad_id`
- `offer_id`
- `landing_page_url`
- `ip`
- `user_agent`
- `country`
- `region`
- `city`
- `postal_code`
- `device`
- `source_file_id`
- `source_row_number`

### `lead_fact`

Represents a submitted lead or form completion.

Suggested fields:

- `record_kind`
- `occurred_at`
- `lead_id`
- `click_id`
- `gclid`
- `fbclid`
- `ttclid`
- `subid`
- `campaign_id`
- `ad_id`
- `offer_id`
- `landing_page_url`
- `email`
- `phone`
- `zip`
- `country`
- `region`
- `city`
- `quality_status`
- `email_valid`
- `phone_valid`
- `duplicate_flag`
- `crm_status`
- `source_file_id`
- `source_row_number`

### `postback_fact`

Represents downstream conversion or monetization truth.

Suggested fields:

- `record_kind`
- `occurred_at`
- `conversion_id`
- `transaction_id`
- `click_id`
- `subid`
- `offer_id`
- `affiliate_id`
- `event_name`
- `status`
- `payout`
- `revenue`
- `margin`
- `currency`
- `approved_at`
- `rejected_at`
- `source_file_id`
- `source_row_number`

### `quality_fact`

Represents CRM, ESP, or validation outcomes.

Suggested fields:

- `record_kind`
- `occurred_at`
- `lead_id`
- `email`
- `phone`
- `status`
- `lifecycle_stage`
- `unsubscribe`
- `complaint`
- `sale_value`
- `refund_value`
- `notes`
- `source_system`
- `source_file_id`
- `source_row_number`

## Join keys to treat as first-class

Strongest joins:

- `transaction_id`
- `click_id`
- `gclid`
- `subid`
- `lead_id`

Second-tier joins:

- `fbclid`
- `ttclid`
- `msclkid`
- `offer_id`
- `landing_page_url`
- email or phone hashes

Fallback joins:

- campaign plus ad plus local-time bucket plus geo
- campaign plus landing page plus zip or country plus time proximity

Design rule:

Leadography should always preserve both:

- the raw source fields
- the normalized canonical join fields

That matters because attribution debugging often requires returning to source-specific identifiers.

## Sample ingestion payloads

### Ad-platform CSV row

```csv
date,platform,campaign_id,campaign_name,adset_id,ad_id,country,device,placement,impressions,clicks,spend,reported_conversions,landing_page_url
2026-06-24,meta,cmp_123,Arizona Medicare Push,aset_88,ad_901,US,mobile,instagram_feed,18432,611,427.19,42,https://lp.example.com/a
```

### Affiliate/postback CSV row

```csv
timestamp,network,affiliate_id,offer_id,transaction_id,subid,click_id,status,payout,revenue,currency,event_name,country
2026-06-24T18:42:11Z,everflow,af_77,offer_12,txn_991,az-mob-1,clk_1921,approved,14.50,32.00,USD,lead_approved,US
```

### CRM export row

```csv
created_at,lead_id,email,phone,zip,crm_status,email_valid,phone_valid,unsubscribe,complaint,sale_value
2026-06-24T14:41:05-07:00,lead_441,a@example.com,15551234567,85004,qualified,true,true,false,false,120.00
```

### Postback JSON row

```json
{
  "occurred_at": "2026-06-24T18:42:11Z",
  "event_name": "sale",
  "transaction_id": "txn_991",
  "click_id": "clk_1921",
  "subid": "az-mob-1",
  "offer_id": "offer_12",
  "status": "approved",
  "payout": 14.5,
  "revenue": 32.0,
  "currency": "USD"
}
```

## Dagonizer cartographer pattern for Leadography

## What the cartographer already proves

The relevant files are in `Dagonizer/examples/the-cartographer`.

Important patterns:

- `seedEvents.ts`
  - pre-phase seeds either an array or an `AsyncIterable`
- `EventStreamSource.ts`
  - emits payloads lazily and resumably
- `dag.ts`
  - uses a top-level scatter over `state.sources`
- `StreamEventDAG.ts`
  - decodes one source payload and routes by event type
- `IngestSourceDAG.ts`
  - separates decompress, parse, normalize, coerce, and validate
- `GeoPipelineDAG.ts`
  - shows how to keep enrichment as a reusable embedded sub-DAG
- `InsightsFoldGather`
  - folds live results into bounded parent accumulators

## Recommended Leadography ingest DAGs

### Top-level `leadography-import`

```text
seed-import (pre)
  -> scatter('process-source', 'sources', { dag: 'ingest-source' }, gather: source-fold)
  -> scatter('score-record', 'canonical_records', { dag: 'score-record' }, gather: pocket-fold)
  -> summarize
  -> done
```

### `ingest-source`

```text
select-source
  -> decompress?
  -> route-format
  -> parse-{csv|json|ndjson}
  -> normalize-source-fields
  -> coerce-types
  -> classify-record-kind
  -> validate-canonical-records
```

### `score-record`

```text
route-record-kind
  -> enrich-geo-timezone
  -> resolve-join-keys
  -> update-identity-graph
  -> compute-quality-metrics
  -> bucket-spatially
  -> bucket-temporally
  -> fold-map-aggregates
  -> fold-evidence
```

## Why this is the right shape

- source-level scatter lets multiple dropped files ingest concurrently
- row-level or batch-level scoring can begin before every file is done
- parent-side folds keep memory bounded
- map tiles, stat rails, and flagged pockets can update live
- the same engine can later power direct connector pulls

## Synthetic and real data

Leadography should support both:

### Synthetic demo mode

- generate canonical records in memory
- stream them through the same DAGs
- prove the map and scoring surfaces even without private data

### Real ingest mode

- drag-and-drop real exports
- parse and map columns interactively
- stream validated records into the same canonical scoring path

This matters because the contest demo needs to be deterministic, but the product must still feel immediately real.

## UX implications

The upload flow should not be a blocking wizard. It should feel like an operator console.

Recommended behavior:

1. user drops files
2. system fingerprints likely source type
3. system proposes a mapping template
4. accepted rows immediately start populating:
   - ingest counters
   - map cells
   - flagged pockets
   - data-gap warnings
5. user can inspect rejected rows and remap fields without losing the session

## Immediate implementation recommendation

For the contest build:

1. support CSV upload first
2. internally normalize to canonical JSON records immediately
3. structure the pipeline exactly like Cartographer:
   - pre-phase source seeding
   - scatter over sources
   - format routing
   - validation
   - parent-side aggregate folding
4. keep record provenance on every canonical row
5. make the map react to partial ingest, not just completed ingest
