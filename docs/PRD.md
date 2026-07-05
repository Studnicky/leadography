# Leadography — Product Requirements

## Summary

Leadography is a geo- and time-aware media-buying intelligence tool. It ingests
campaign spend, click, lead, and postback data, then shows where traffic quality,
downstream monetization, and margin actually line up — by geography and by local
time. Operators **read it like a weather map** and **ask it questions in plain
language**.

It is not another AI ad generator, AI landing-page builder, or AI reporting
copilot. The job is to help a performance marketer answer three questions:

- Where are we buying traffic that looks cheap but is actually bad?
- Where are we missing scale because platform-reported performance hides good
  downstream value?
- Which geo, daypart, device, source, landing-page, and offer combinations
  deserve more budget?

The problem framing and business case live in [PITCH.md](./PITCH.md); the contest
this targets is recorded in [CHALLENGE.md](./CHALLENGE.md). This document defines
*what* the contest build does. The *how* is in [TRD.md](./TRD.md) and
[ARCHITECTURE.md](./ARCHITECTURE.md).

## Product thesis

Platform metrics are not the truth. Postbacks, validation outcomes, unsubscribes,
delayed revenue, and downstream monetization are the truth. Leadography joins
those surfaces and makes the result spatial, temporal, and operational:

- **spatial** — geo, DMA, state, city, country
- **temporal** — hour, daypart, day of week, in the traffic pocket's *local*
  timezone
- **operational** — source, campaign, ad set, ad, landing page, offer, device,
  placement

A **pocket** is a segment of traffic at the intersection of these dimensions — for
example, mobile Taboola traffic in Phoenix between 6–9 p.m. local time. Pockets are
the unit Leadography scores.

Deterministic scoring is the system of record. An LLM phrases the already-computed
evidence in operator language; it never originates a finding.

## Positioning

The AI-marketing space is crowded around creative generation, copy generation, and
generic reporting copilots — all of which still answer to platform-reported
metrics. Leadography takes the opposite position: **media-buyer intelligence
grounded in real postback truth** — an analyst workstation you read like a weather
map. It *does* include an AI assistant, but a narrow one: it queries and narrates
your own ground truth (semantic "ask your data" + evidence retrieval), never a
generative copilot and never the source of the truth.

## Users

Primary:

- media buyer or acquisition lead running paid traffic across Meta, Google,
  TikTok, Taboola, native, affiliate, and list-growth funnels

Secondary:

- growth operator running lead-gen funnels
- founder or CMO reviewing where margin actually comes from
- analyst validating whether platform-reported wins are real

## Goals

- Make hidden waste visible.
- Make hidden scale visible.
- Show evidence, not vibes — every flag traces to concrete numbers.
- Be usable with CSVs in a contest demo, on real operator exports.
- Leave behind reusable infrastructure if the contest does not convert.

## Non-goals (MVP)

- no direct platform API integrations in v0 (CSV/JSON upload only)
- no autonomous budget changes
- no ad-generation or landing-page-generation pipeline
- no CRM replacement
- no attribution-perfection project — Leadography surfaces directional truth with
  explicit confidence, not a deterministic last-touch model

## The deliverable

A single hosted, map-first web app. The contest demo must show the system can:

1. ingest realistic ad-platform and postback exports quickly,
2. normalize mismatched identifiers into one coherent event model,
3. detect profitable and contaminated traffic pockets,
4. explain each recommendation with concrete evidence,
5. present findings in a map-first operator interface,
6. let the operator ask the data in plain language and fly the map to the answer.

### Layout

- **center** — map with geo aggregation and pocket overlays. The renderer uses
  `ScatterplotLayer` (scored points), `ArcLayer` (proximity arcs between pockets),
  two `HeatmapLayer` passes for scale-vs-poison density (scale pockets green, poison
  pockets red, both weighted by score), and `TripsLayer` (click→lead motion). Future
  layers: `H3HexagonLayer` for hex pockets coloured by score.
- **left rail** — upload, schema mapping, filters
- **right rail** — flagged pockets, evidence, recommendations
- **left-rail Drilldown** — immediate controls for group, sort, filter, and scope
  across campaigns, creatives, pages, offers, and other discovered dimensions; reset
  returns to an unfiltered, ungrouped, unsorted all-data state
- **bottom panel** — consumer views (Pockets, Insights, Rejects, Data Gaps,
  Anomalies, Drilldown Results, Experiments, Tuning) with charts on the right,
  text/table content in the center, and options on the left where the panel has
  controls; bottom-panel interactions write back through drilldown rather than
  owning separate filter/group state

### Visual direction

The interaction model borrows ideas — not application code — from two references:

From **World Monitor** (`worldmonitor.app`): map-first layout, dense but readable
side panels, multiple synchronized evidence surfaces, a strong operator feel
instead of a generic chatbot feel, progressive disclosure across zoom levels, and
visible status framing for live / cached / low-confidence states.

From **StarMapper / Headroom**
(`https://starmapper.bruniaux.com/chopratejas/headroom`): immediate map focus,
compact stat rails near the map, discoverable search and "find" behavior, and
geographic legibility without dashboard clutter. In Leadography terms: compact
"mapped leads," "profitable regions," "poison regions," and "unknown regions"
counters, with quick jump to a country, state, city, or timezone pocket.

## Inputs

Upload two or more files (CSV day-0; JSON/NDJSON as first-class internal forms):

- ad-platform export (Meta, Google, TikTok, Taboola)
- affiliate-network or postback export (Everflow, TUNE, CAKE, RedTrack)
- optional CRM or lead-quality export (HubSpot, HighLevel)
- optional ESP/suppression export (Klaviyo, Mailchimp)

Minimum fields expected: event timestamp, platform, campaign/ad-set/ad id or name,
spend, clicks, leads or conversions, a join key (click id / subid / gclid / UTM),
plus geo, device, landing-page, and offer where available.

Optional quality/value fields: revenue, approved/rejected status, email/SMS
validity, unsubscribe, complaint, downstream conversion event, payout, margin.

Source-system shapes, canonical record kinds, and join-key strategy are detailed
in [INGESTION-RESEARCH.md](./INGESTION-RESEARCH.md).

## Core pipeline

`Ingest → Normalize → Join → Enrich (geo + local time) → Aggregate → Score →
Explain → Visualize`

1. Import files (drag-and-drop; multiple sources stream concurrently).
2. Fingerprint likely source type; propose a column mapping. Known vendors
   classify at 1.0 confidence and auto-proceed; unknown uploads surface a
   `SchemaMappingPanel` confirm step where the operator reviews and corrects the
   proposed field map before ingest (`ModelDetectClassifyNode` → `SchemaMappingPanel`
   → `InducedAdapter`).
3. Validate and coerce rows into canonical records, retaining row-level
   provenance.
4. Normalize timestamps to UTC plus the pocket's local-market timezone.
5. Resolve join keys across spend, click, lead, and postback records.
6. Enrich geo and timezone from coordinates / IP / country / phone / locale.
7. Aggregate by geo, daypart, source, device, landing page, and offer.
8. Score pockets as scale, watchlist, uncertain, or poison.
9. Generate deterministic evidence blocks; optionally summarize with an LLM.
10. Render the operator UI, updating as rows are accepted — not only after full
    import completes.

## Outputs

- map-first scored-point view of profitable vs toxic traffic (renderer:
  `ScatterplotLayer` + `ArcLayer` + dual `HeatmapLayer` for scale-vs-poison
  density + `TripsLayer` click→lead motion; `H3HexagonLayer` is future)
- time-of-day overlays adjusted to local timezone
- "scale pockets" list and "poison pockets" list
- drilldown table for campaigns, creatives, pages, and offers
- evidence pane explaining why a pocket is flagged (tier, confidence, sample size,
  and threshold — per-signal detail view is planned)
- data-gap warnings when confidence is low (`DataGapPanel` wired; per-pocket gaps and
  global surface warnings rendered in the `data-gaps` bottom tab)
- a plain-language "ask your data" query that flies the map to, and highlights, the
  matching pocket or record

## Metrics

### Derived metrics

CPL, RPC, revenue per lead, approved-lead rate, valid-contact rate, unsubscribe
rate, complaint risk, delayed-value ratio, estimated margin, confidence score,
contamination/poison score.

### Aggregation dimensions

country; state/province; city/DMA; timezone; hour of day; daypart; day of week;
platform; campaign; ad set; ad; landing page; offer; device; placement/publisher.

## Key behaviors

### Scale-pocket detection

Flag pockets where downstream value beats platform-reported expectations, the
sample clears a size threshold, and quality is stable enough to scale.

### Poison-pocket detection

Flag pockets where CPL looks acceptable but downstream value collapses,
validation quality is poor, unsubscribe/complaint risk is elevated, or a source
contaminates the interpretation of adjacent performance.

### Timezone-aware analysis

Leadography reasons in the local time of the traffic pocket whenever possible. A
2 a.m. spike in Arizona is not a 2 a.m. spike in London. Local-time framing is part
of the product, not a presentation flourish.

### Confidence and data gaps

Every pocket carries a confidence score driven by sample size and metric
completeness. The `DataGap` schema is defined, populated by the pipeline, and
rendered by `DataGapPanel`. Low-confidence pockets are labelled, not hidden;
missing surfaces (e.g. no postback file uploaded) raise explicit data-gap warnings
rather than fabricating certainty.

### Read like a weather map, ask like a meteorologist

The map is the primary reading surface: scale, watchlist, and poison pockets are
read at a glance — clear skies and storm fronts — spatially and in local time. On
top of that, every record and entity is embedded in real time, so the operator asks
in plain language ("where is mobile native traffic poisoning us after midnight?")
and the map flies to and highlights the answer. The assistant retrieves and narrates
the operator's own deterministic data; it never originates a finding.

## Success criteria for the contest build

- A judge loads realistic sample data and understands the product in under five
  minutes.
- The app surfaces at least three non-obvious findings from the sample dataset.
- Every flagged recommendation traces back to concrete evidence.
- The demo feels like a working operator tool, not a mockup.

## Reusability after the contest

Even if the build does not win, these assets remain valuable: the canonical
event schema for ad spend and lead truth; browser-safe timezone-aware geo
analysis; deterministic quality-scoring logic; reusable map and drilldown
interaction patterns; and orchestration primitives for ingest, scoring, and
explanation.

## Phase 2, if continued

Direct platform connectors; affiliate-network connectors; CRM and ESP connectors;
native vec0 KNN for production-scale vector search; OPFS multi-device sync and
persistent multi-session accounts.
