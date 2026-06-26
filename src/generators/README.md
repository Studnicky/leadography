# Generators — Mock Data Generator Suite

This module produces faithful, deliberately-chaotic 12-platform vendor export files at a configurable row count. Operators download the files, verify they match real vendor exports, and re-upload them through the identical ingest pipeline — so the demo exercises the same code path as a live integration.

## Design Invariants

- **No pre-normalization (REQ-GEN-2).** Outputs are raw vendor-shaped exports, not canonical records. Normalization happens in the pipeline on upload.
- **Deliberate chaos (REQ-GEN-3).** Every export contains missing fields, mixed date formats, garbled numbers, inconsistent casings, and occasional duplicate rows — exactly what the pipeline's detection, edge-guarding, and provenance layers are built to handle.
- **Generators never call the ingest pipeline (REQ-GEN-1).** The `bytes` returned are the same artifact a real upload produces. The app can offer a `<a download>` link for manual re-upload, or feed `bytes` directly into the ingest entrypoint without a round-trip. The DOM `<a download>` element is the app layer's responsibility, not this module's.
- **Per-vendor fidelity (REQ-GEN-4).** Column names, nesting, envelope shapes, date formats, and numeric serialization match real vendor exports verified against ingestion research.
- **Browser + Node safe.** No `node:fs`, no `Blob`, no DOM. `Bytes.gzip` uses the Web Streams `CompressionStream` API available in Node 18+ and all modern browsers.

## Public API

```typescript
import { Generators } from './src/generators/index.js';
```

### `Generators.listPlatforms()`

Returns metadata for all 12 registered platforms. Intended for the demo-data generator panel (FRONTEND §S2).

```typescript
const platforms = Generators.listPlatforms();
// [{ id, label, format, baseFilename, recordKinds }, ...]
```

### `Generators.generateExport(input)`

Generates a single vendor export file and returns serialized bytes plus metadata.

```typescript
const result = await Generators.generateExport({
  options: { platform: 'everflow', count: 500, seed: 1337, chaos: 0.25, gzip: false }
});
// result: GeneratedExport.Type
// result.bytes   — Uint8Array (the file bytes)
// result.text    — string | null (null when gzipped)
// result.filename — e.g. 'everflow_conversions_export.csv'
// result.rowCount — number of emitted rows
// result.groundTruth — optional truth sidecar (REQ-GEN-5)
```

**Options:**

| Field      | Default | Description |
|------------|---------|-------------|
| `platform` | —       | Required. One of the 12 platform ids. |
| `count`    | —       | Required. Target row count. |
| `seed`     | `1337`  | RNG seed for deterministic output. |
| `chaos`    | `0.25`  | Noise level 0–1. |
| `gzip`     | `false` | Gzip-compress the output. |

### `Generators.generateBundle(input)`

Generates all 12 platforms (or a subset) from a single shared scenario, so campaign IDs, click IDs, and subids align across files and cross-platform joins work.

```typescript
const bundle = await Generators.generateBundle({
  options: { count: 500, seed: 1337 },   // optional; defaults to count=500
  platforms: ['meta', 'everflow']         // optional; defaults to all 12
});
// bundle: readonly GeneratedExport.Type[]
```

The shared Scenario is the reason the files are joinable — every generator reads from the same deterministic world seeded by `seed`.

## Platform Coverage

| Platform | Export Format | Base Filename | Record Kinds |
|----------|--------------|---------------|--------------|
| CAKE | CSV | `cake_conversions_export` | `postback_fact` |
| Everflow | CSV | `everflow_conversions_export` | `postback_fact`, `click_fact` |
| Google Ads | CSV | `google_ads_export` | `spend_fact` |
| GoHighLevel | CSV | `highlevel_contacts_export` | `lead_fact`, `quality_fact` |
| HubSpot | CSV | `hubspot_contacts_export` | `lead_fact`, `quality_fact` |
| Klaviyo | CSV | `klaviyo_profiles_export` | `quality_fact` |
| Mailchimp | CSV | `mailchimp_unsubscribes_export` | `quality_fact` |
| Meta Ads | CSV | `meta_ads_export` | `spend_fact` |
| RedTrack | NDJSON | `redtrack_conversions_export` | `click_fact`, `postback_fact` |
| Taboola | JSON (`{ results: [...] }`) | `taboola_export` | `spend_fact` |
| TikTok Ads | CSV | `tiktok_ads_export` | `spend_fact` |
| TUNE (HasOffers) | JSON (nested `response.data.data`) | `tune_stats_report` | `postback_fact` |

### Vendor Envelope Notes

**Taboola** — rows are wrapped under `{ "results": [...] }`, matching the Backstage API campaign-summary response shape.

**TUNE (HasOffers)** — flat rows with `Stat.*` keys (e.g. `Stat.datetime`) are un-flattened into `{ "Stat": { ... } }` and wrapped in the canonical HasOffers API envelope:
```json
{ "response": { "status": 1, "httpStatus": 200, "data": { "count": N, "data": [...] } } }
```

**RedTrack** — one JSON object per line (NDJSON / JSON Lines), emitting a click record followed by a conversion record for each scenario click.

## Value Engine — schema-driven clamped ranges

Clamped random numeric values (impressions, CPC, CPM, CTR, frequency, payout, revenue, deal value, member rating, historic opens) are generated **directly from the canonical primitive schemas** via `json-schema-faker`, not from ad-hoc `min/max` literals. `FieldSchemas` (`src/generators/schemas/FieldSchemas.ts`) composes each field as the canonical primitive (e.g. `ImpressionsPrimitive`, `SpendPrimitive`, `PayoutPrimitive` from `src/schemas/primitives.ts`) plus a demo-realistic range overlay; `Values` (`src/generators/internal/Values.ts`) wraps `json-schema-faker` and bridges its PRNG to the deterministic seeded `Rng`, rebinding atomically before each synchronous `generate` call so output stays reproducible. Human-readable strings route through faker (`@faker-js/faker`) via the same engine.

The schema-driven value is the **clean base**: generators still derive interdependent metrics in code (clicks ≤ impressions, spend ≈ clicks × CPC, `Results` ≤ `Link clicks`), apply the finding multipliers, then layer the `chaos` overlay on top. At `chaos: 0` every numeric field is schema-clean and within its clamp.

## Determinism and Seeding

Same `{ platform, seed, count, chaos }` options always produce byte-identical output. The default seed is `1337`. Cross-platform joins work because `Scenario.create` runs once per bundle from the shared resolved seed — all 12 generators read from the same deterministic click/campaign/geo world.

## Planted Findings

The default bundle (seed=1337, count=500) is engineered so three non-obvious findings emerge only after cross-platform, local-time resolution:

### Finding 1 — Cheap but Rotten Traffic Source

A single publisher subid (`rottenPublisherSubid` in the Scenario) drives ~25% of ad-side clicks but produces overwhelmingly rejected postbacks (>90% `Status=Rejected` in Everflow / CAKE / TUNE / RedTrack). The signal is invisible in ad-platform reports alone — it requires joining click data (`Sub3` in Everflow, `Stat.aff_sub2` in TUNE, `Sub ID` in CAKE) against postback status. ESP files (Klaviyo, Mailchimp) show the same subid's leads bouncing and unsubscribing at elevated rates.

### Finding 2 — Geo×Daypart Value Pocket

Phoenix, AZ (America/Phoenix, UTC-7, no DST) in local evening hours (18:00–22:00) has consistently approved postbacks with elevated payouts. This pocket is invisible in aggregate metrics and only surfaces after:
1. Joining ad clicks to postbacks via click ID.
2. Resolving each click's timestamp to local time using the contact's timezone.
3. Slicing the HubSpot/HighLevel `Deal Value` and postback `Payout` by `State/Region` = `AZ` and local hour.

### Finding 3 — Campaign Metrics That Don't Survive Downstream

The first Meta campaign (`lyingCampaignId` in the Scenario) reports 4–10× more platform conversions (`Results` column in Meta export) than comparable campaigns of similar click volume. However, its CRM outcomes (HubSpot/HighLevel) are mostly `UNQUALIFIED` with high `Duplicate Contact` rates, and its postback network records are predominantly `Rejected`/`Disqualified`. The discrepancy is only visible by joining `Campaign ID` from the Meta CSV to the affiliate network rows via the shared click IDs.
