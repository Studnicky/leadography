# Leadography — Drilldown: Data Lifecycle & Integration

> Part of the Leadography doc set ([PRD](./PRD.md) · [TRD](./TRD.md) ·
> [ARCHITECTURE](./ARCHITECTURE.md) · [FRONTEND](./FRONTEND.md) ·
> [UI-FRAMEWORK](./UI-FRAMEWORK.md)). This document traces the complete data lifecycle
> from file upload through to the operator surfaces — map, drilldown table, charts — and
> specifies how the adopted kit (TanStack Table, Recharts, deck.gl) integrates with the
> `AppMachine` FSM contract. Use it as the build contract for [S4]–[S5] and the
> cross-panel synchronization described in [FRONTEND §7](./FRONTEND.md).

> **Current-state reconciliation (after rebasing onto `develop`).** Verified against the
> rebased tree: the protocol now returns a `DrilldownPayloadType` with a pocket-level
> `counters` block (`approvedCount`, `clickCount`, `leadCount`, `postbackCount`,
> `rejectedCount`, `spend`, `totalCount`) plus a `groupRoot` tree of
> `{ grouped, property, recordCount, richValue?, value }`. Gap status now:
> **[DD-3]** moot — the map renders pocket nodes via `ScatterplotLayer` (lat/lng), there is
> no `H3HexagonLayer`, so the `h3Cell`-is-geohash mismatch never reaches the map (no H3
> conversion needed). **[DD-4]** still open — signals/approvedRate/margin/confidence remain
> worker-only (evidence query), absent from the wire pocket. **[DD-5]** still open — group
> nodes carry only `recordCount`; per-group CPL/approved%/rejected% must be derived
> main-thread from `counters` + `sampleIris`. **[DD-7]** still open — `tableViews` /
> `TABLE_VIEW_CHANGED` absent from `AppState`; the current `DrilldownPanel` is a bespoke
> recursive `GroupNode` with local `useState`, not TanStack. **[DD-9]** the timeline query
> path now exists (`REQUEST_TIMELINE`→`TIMELINE_RESULT`, `AppState.timeline`) but is still
> disjoint from drilldown (no shared dimension filter). Recharts is not yet a dependency.

---

## 1. End-to-end data lifecycle

The ingest pipeline runs entirely inside a Web Worker ([RT-2]). The main thread holds
only the **fold aggregates** streamed from the worker — it never reads the N3 graph or
raw records directly. The pipeline is a Dagonizer DAG; stages run as nodes connected
into a directed flow.

### 1.1 Upload detection

**Entry:** `File` / `Blob` → worker via `upload` message.
**Modules:** `src/nodes/detection/DecompressOrSkipNode.ts`,
`IdentifyFormatNode.ts`, `RouteFormatNode.ts`.

The detection stage sniffs the byte stream (gz/zip/none → csv/json/ndjson/unknown) and
routes to the matching parser. The boundary type is `SourcePayload.Type`
(`src/dags/state/SourcePayload.ts`):

```ts
{ fileId, fileName, formatHint, mimeType, sizeBytes,
  source: Blob | AsyncIterable<Uint8Array>, uploadedAt }
```

### 1.2 Parse

**Modules:** `src/nodes/normalize/ParseCsvNode.ts`,
`ParseJsonNode.ts`, `ParseNdjsonNode.ts`.

**Output:** `rawRow: Record<string, string | undefined>` in `RowState.Type`. Every
column is a raw string; no typing or normalization yet.

### 1.3 Vendor detection (coinsort)

**Module:** `src/nodes/normalize/DetectModelNode.ts` → `DagServices.CoinsortInterface`.
**Registry:** `src/coinsort/registry/JsonSchemaRegistry.ts` (12 vendor schemas).
**Induction:** `src/coinsort/induction/SchemaInducer.ts`.

Coinsort runs all 12 vendor JSON-schema detectors in parallel (Cake, Everflow, Google,
Highlevel, Hubspot, Klaviyo, Mailchimp, Meta, Redtrack, Taboola, TikTok, Tune) and
picks the highest-confidence match. When the match is ambiguous or unknown the worker
emits `source:detected` / `schema:proposed`, the UI shows `SchemaMappingPanel`, and
the operator confirms via `confirm-mapping` → `CONFIRM_MAPPING`. Confirmed or
auto-detected, the resolved model id (`'meta' | 'everflow' | … | 'unknown'`) is stored
as `detectedModel` in `RowState.Type`.

### 1.4 Decode (normalize)

**Module:** `src/nodes/normalize/DecodeEdgeGuardNode.ts`.

The adapter edge-guard decoder runs the vendor-specific field mapping and coerces raw
strings into typed canonical fields. Output is `canonicalRecord: Record<string, unknown>` —
the first representation where field names are platform-independent. The decode step
also captures `decodeOutcome: DecodeOutcome.Type` recording which fields were
successfully mapped, which were dropped, and any adapter-level rejection reasons.

### 1.5 Enrich

**Modules:** `src/nodes/enrich/EnrichGeoNode.ts`, `EnrichLocalTimeNode.ts`,
`CurrencyNode.ts`, `ResolveJoinKeysNode.ts`.

The enrichment boundary type is `RowState.EnrichmentType` (`src/dags/state/RowState.ts`):

```ts
{
  country: string|null,       // ISO 3166-1 alpha-2 ('ZZ' fallback)
  lat: number|null,
  lng: number|null,
  localHour: number|null,     // [0–23] computed from epochMs + utcOffsetMinutes
  weekday: number|null,       // [0–6]
  timezone: string|null,
  utcOffset: string|null,
  provenance: Record<string, {
    agent: string,
    provenanceType: 'provided' | 'derived' | 'inferred'
  }>
}
```

Provenance is tracked per-field: coordinates from the raw record are `provided`;
timezone resolved from coordinates is `derived`; centroid coordinates inferred from a
country code alone are `inferred`. The map rendering ([MAP-2]) distinguishes these
three kinds — inferred centroids render as translucent hexagons, not precise pins.

### 1.6 Quad projection

**Module:** `src/nodes/normalize/ProjectQuadsNode.ts`.

The canonical record is serialised to RDF quads via `jt.toQuads()`, producing
`quads: Quad[]` for graph store ingestion.

### 1.7 Score

**Module:** `src/nodes/score/ScoreRecordNode.ts`.
**Reads:** `canonicalRecord`, `decodeOutcome`, `enrichment`, `recordIri`, `detectedModel`.

Score is computed **per record** as a set of counter deltas and a composite quality
signal (`perRecordComposite: number|null`, `perRecordTier: LeadTierType|null`). The
boundary type is `ScoreContribution.Type` (`src/nodes/score/ScoreContribution.ts`):

```ts
{
  approvedDelta, clickDelta, leadDelta, postbackDelta, rejectedDelta,
  spendDelta, revenueDelta, payoutDelta, saleValueDelta, refundValueDelta,
  reportedConversionsDelta, validContactDelta, duplicateDelta,
  unsubscribeDelta, complaintDelta, approvalLatencyCountDelta,
  approvalLatencyMsDelta,
  totalDelta: 1,
  dimensionKey: GeoSegmentMetrics.DimensionKeyType,
  perRecordComposite: number|null,
  perRecordTier: LeadTierType|null,
  recordIri: string|null
}
```

**[DD-1]** Tier, score, CPL, and all signal components are computed in the worker; they
are not available on the main thread until exposed via a specific query or included in
the wire format.

### 1.8 Segment fold

**Module:** `src/nodes/score/SegmentFoldGather.ts`.

The fold accumulates `ScoreContribution` deltas into a keyed bucket map. The bucket
key is an alphabetised JSON serialisation of `DimensionKeyType` (`pocketId`). On every
fold update `EvaluateBucket.evaluate()` recomputes all derived metrics. The fold
maintains bounded series for time-based signals (cap 48 entries each):

- `clickSeries` — rolling click-delta series for Kalman cadence analysis
- `cplSeries` — rolling CPL series for PatternOfLife monetization signal

It also maintains `sampleIris` (up to 20 back-reference IRIs for graph drilldown) and
a capped FIFO sample ring (`sampleRecords`, default cap 25 000) for evidence queries.

The **pocket** is the fully-evaluated bucket — `GeoSegmentMetrics.Type`
(`src/dags/state/GeoSegmentMetrics.ts`):

```ts
type Type = {
  clickSeries: number[],        // cap-48 rolling click-delta series
  counters:    CountersType,    // all additive raw counters (see §1.8.1)
  cplSeries:   number[],        // cap-48 rolling CPL series
  dimensionKey: DimensionKeyType,
  metrics:      MetricsType,    // derived quality metrics (see §1.8.2)
  sampleIris:   string[],       // up to 20 back-ref IRIs
  updatedAt:    number          // epoch ms of last fold update
}

type DimensionKeyType = {
  country:  string,       // ISO 3166-1 alpha-2, 'ZZ' fallback
  daypart:  number,       // local hour [0–23]
  device:   string|null,  // 'desktop'|'mobile'|'tablet'|null
  geohash:  string,       // geohash-4 bucket ('0000' fallback)
  offerId:  string|null,
  page:     string|null,
  platform: string,       // adapter id ('meta','everflow',…)
  region:   string|null   // ISO 3166-2 (e.g. 'AZ')
}
```

#### 1.8.1 Raw counters (`CountersType`)

`approvalLatencyCount`, `approvalLatencyMsSum`, `approvedCount`, `clickCount`,
`complaintCount`, `duplicateCount`, `leadCount`, `payout`, `postbackCount`,
`refundValue`, `rejectedCount`, `reportedConversions`, `revenue`, `saleValue`,
`spend`, `totalCount`, `unsubscribeCount`, `validContactCount`.

All are **provided** from the upstream source record (adapter field mappings).

#### 1.8.2 Derived metrics (`MetricsType`)

| Field | Provenance | Formula |
|---|---|---|
| `cpl` | derived | `spend / approvedCount` |
| `approvedLeadRate` | derived | `approvedCount / totalCount` |
| `revenuePerLead` | derived | `revenue / approvedCount` |
| `margin` | derived | `(revenue − spend) / revenue` |
| `confidence` | derived | Bayesian sample-size confidence [0,1] |
| `trafficQuality` | derived | Weighted composite of the 7 signals [0,1] |
| `tier` | derived | `'scale'|'watchlist'|'uncertain'|'poison'|null` based on `thresholds` |
| `signals` | derived | `SignalsBreakdownType` (7 components — see below) |

**`SignalsBreakdownType`:**

| Signal | Derivation basis |
|---|---|
| `cadence` | Click-delta CV from `clickSeries` + Kalman authenticity [0,1] |
| `contamination` | `(rejectedCount + duplicateCount) / totalCount` + Kalman spike boost [0,1] |
| `delayedValue` | Mean approval latency vs 7-day rolling reference [0,1] |
| `monetization` | ROAS or CPL-stability from `cplSeries` [0,1] |
| `platformTruth` | `reportedConversions` vs actual `postbackCount` agreement [0,1] |
| `suppression` | `(unsubscribeCount + complaintCount) / totalCount` [0,1] |
| `validity` | `validContactRate × approvedLeadRate` [0,1] |

### 1.9 Graph write (reify phase, deferred)

**Modules:** `src/nodes/graphio/EmitDataGraphNode.ts`,
`EmitProvenanceGraphNode.ts`, `ReifyEntitiesNode.ts`,
`ValidateCanonicalNode.ts`, `VectorSinkNode.ts`.

RDF quads are written to `TieredGraphStore` (`src/graph/TieredGraphStore.ts`) — an N3
triple store with three named graphs (data, provenance, identity). SPARQL queries run
via Comunica. Canonical records are embedded and written to the vector store
(`src/semantic/InMemoryVecStore.ts` default; `src/semantic/SqliteVecStore.ts` persistent
option via wa-sqlite + IndexedDB).

**[DD-2]** The graph write phase is **deferred** — it runs after the ingest DAG
completes, not inline. The fold aggregates (pockets) update in real time during
ingest; the graph is consistent only after `reify:complete`.

### 1.10 Wire format: `aggregate:delta`

The worker batches changed pockets (~10–20 Hz) into
`AggregateDeltaMsgType: { type: 'aggregate:delta', pockets: GeoSegmentMetricsType[] }`.

`Protocol.GeoSegmentMetricsType` is the **flattened wire pocket** (`src/app/worker/protocol.ts`):

```ts
{
  count:      number,          // = counters.totalCount
  daypart:    string|null,
  device:     string|null,
  geoType:    'derived'|'inferred'|'provided',
  h3Cell:     string,          // geohash-4 (see [DD-3])
  lat:        number,
  lng:        number,
  offer:      string|null,
  page:       string|null,
  pocketId:   string,          // alphabetised JSON of DimensionKeyType
  sampleIris: string[],
  score:      number,          // = metrics.trafficQuality ?? 0
  source:     string|null,     // = dimensionKey.platform
  tier:       LeadTierType     // = metrics.tier ?? 'uncertain'
}
```

**[DD-3]** The field named `h3Cell` contains a **geohash-4** string, not an H3 index — a
misnomer in the current protocol. **Resolved:** the deck.gl layer factory converts each
pocket's `lat`/`lng` to an H3 index via `h3.latLngToCell(lat, lng, res)` before passing to
`H3HexagonLayer`, keeping the hexagon rendering with no pipeline change (adds `h3-js` to
the FE bundle). *(See [FRONTEND](./FRONTEND.md) [MAP-1].)*

**[DD-4]** The wire format exposes `score` and `tier` only. `signals`, `approvedLeadRate`,
`revenuePerLead`, `confidence`, `margin`, and all raw counters are **not in the wire
format**. Charts needing these values require a separate evidence query.

The FSM reducer handles `aggregate:delta` by merging incoming pockets into
`AppState.pockets: Map<string, GeoSegmentMetricsType>`.

### 1.11 Embeddings / semantic index

**Modules:** `src/semantic/TransformersEmbedder.ts`,
`src/semantic/HybridSearch.ts`, `src/semantic/EmbeddingText.ts`.

Canonical records are embedded in the `embed` phase (after `reify`). The vector store
is queried via `semantic:query` → `semantic:result` messages. Results arrive as
`SemanticHitType[]` (`{ id: string, score: number, embeddingText?: string }`) and are
stored in `AppState.askHits`. Search is fused dense-cosine + BM25 keyword via
Reciprocal Rank Fusion (weights: dense 0.7, keyword 0.3).

---

## 2. What the drilldown shows

### 2.1 Triggering the drilldown

The drilldown runs in response to `RUN_DRILLDOWN`
(`{ type: 'RUN_DRILLDOWN', pocketId, queryId, groupBy?: string[] }`).
The FSM reducer sends a `query` worker message with `queryVariant: 'drilldown'`.
The worker fetches the records associated with the pocket via `sampleIris`,
groups them through `HierarchicalGrouper`, and returns
`query:result → DrilldownPayloadType`. The FSM stores the result as:

```ts
AppState.drilldownTree:    DrilldownGroupNodeType | null
AppState.drilldownPocketId: string | null
AppState.groupBy:          string[]   // active property priority
```

In parallel the worker emits `drilldown:map → DRILLDOWN_MAP_RESULT` carrying the
geo points for the scoped map highlight, stored as:

```ts
AppState.drilldownMapScope: { points: Protocol.MapPointType[] } | null
```

### 2.2 HierarchicalGrouper and RulesProcessor

**Modules:** `src/drilldown/modules/HierarchicalGrouper.ts`,
`src/drilldown/modules/RulesProcessor.ts`.

`RulesProcessor.generateRules(data, config)` inspects the record set and builds a
`DrilldownRulesType` — a set of typed partitioning rules, one per property in the
priority list. `HierarchicalGrouper.group(data, options)` then recursively partitions
the records using those rules, producing a `GroupNodeType` tree. The wire-format
projection of that tree is `DrilldownGroupNodeType`.

### 2.3 Default property priority

```ts
const DEFAULT_GROUP_BY = ['platform', 'campaignId', 'offerId', 'device']
```

Declared in `src/app/panels/DrilldownPanel.tsx`. The operator reorders this list via
`SET_GROUP_BY: { type: 'SET_GROUP_BY', groupBy: string[] }`, which updates
`AppState.groupBy` and triggers a fresh `RUN_DRILLDOWN`.

### 2.4 Range types

All range types live in `src/drilldown/types/index.ts`:

| Type | Shape | Use |
|---|---|---|
| `DateRangeType` | `{ after: string, before: string }` | ISO 8601 date partitioning |
| `CidrRangeType` | `{ cidr: string }` | IP/subnet grouping |
| `SemverRangeType` | `{ semver: string }` | SDK/app-version grouping |
| `SequentialRangeType` | `{ min, max, padding, prefix, suffix? }` | Padded sequential numeric ids |
| `RangeType` | `{ min: number, max: number }` | Generic numeric buckets |
| `AlphabeticRangeType` | `{ start: string, end: string }` | Alphabetic span partitioning |
| `OutlierMarkerType` | `{ outliers: true }` | Residual outlier node |

### 2.5 `DrilldownGroupNodeType` — the tree shape

```ts
type DrilldownGroupNodeType = {
  grouped:    DrilldownGroupNodeType[] | null,  // child nodes (null at leaves)
  property:   string | null,                    // property this level groups on
  recordCount: number,
  richValue?:  GroupNodeValueType | null,        // typed range descriptor
  value:       string | null                     // scalar group label
}

type GroupNodeValueType =
  | AlphabeticRangeType | CidrRangeType | DateRangeType | null
  | OutlierMarkerType | RangeType | SemverRangeType | SequentialRangeType | string
```

Leaf nodes have `grouped: null`. Inner nodes carry the partitioning `property` and a
`richValue` when the partition is a typed range (as opposed to a scalar string value).

### 2.6 Per-node metrics

Each `DrilldownGroupNodeType` exposes `recordCount`. Higher-level aggregates (approved
rate, rejection rate, CPL) are derived by the UI from the flat record set returned by
the `query:result` payload — they are not pre-aggregated in the tree node itself.

**[DD-5]** The worker does not pre-aggregate `approvedLeadRate`, `cplSeries`, or
`signals` per group node. The rendering layer must compute group-level metrics from the
raw record fields carried in the `DrilldownPayloadType`.

### 2.7 FSM events for the drilldown

| Event | Payload | Effect |
|---|---|---|
| `RUN_DRILLDOWN` | `{ pocketId, queryId, groupBy?: string[] }` | Worker query; stores `drilldownTree`, `drilldownPocketId`, begins map-scope query |
| `SET_GROUP_BY` | `{ groupBy: string[] }` | Updates `AppState.groupBy`; panel re-runs `RUN_DRILLDOWN` |
| `CLOSE_DRILLDOWN` | — | Clears `drilldownTree`, `drilldownPocketId`, `drilldownMapScope` |
| `DRILLDOWN_MAP_RESULT` | `{ points: MapPointType[], queryId }` | Stores `drilldownMapScope` |

---

## 3. Kit integration: tables, charts, map

### 3.1 TanStack Table — hierarchical drilldown table

**[DD-6]** The drilldown table uses TanStack Table's `getSubRows` accessor to expose
the `DrilldownGroupNodeType` tree as a natively expandable table — no bespoke
row-expansion logic.

```ts
// src/app/panels/DrilldownPanel.tsx (column-def module level)
const table = useReactTable({
  data:       [drilldownTree].filter(Boolean),
  columns:    drilldownColumns,
  getSubRows: (row) => row.grouped ?? [],
  state:      tableViews.drilldown,
  ...tableView('drilldown', tableViews.drilldown, dispatch),   // controlled adapter [UI-6]
  getCoreRowModel:     getCoreRowModel(),
  getExpandedRowModel: getExpandedRowModel(),
})
```

Per [UI-6] the controlled adapter (`src/app/react/controlled.ts`) resolves TanStack
updaters and dispatches `TABLE_VIEW_CHANGED` — the only event the table emits. Expansion
state lives in `AppState.tableViews.drilldown.expanded` (a `Record<string, boolean>` keyed
by row id).

**Column definitions** (module-level pure data per [UI-7]):

| Column | Source | Notes |
|---|---|---|
| Group | `value` / `richValue` | Renders scalar or range label |
| Records | `recordCount` | Right-aligned numeric |
| Approved % | computed from flat records | Derived in cell renderer |
| Rejected % | computed from flat records | |
| CPL | computed from flat records | `spend / approvedCount`; `—` if no spend |
| Tier | derived badge | `scale / watchlist / uncertain / poison` via `var(--tier-*)` |

**[DD-7]** `tableViews` and `TABLE_VIEW_CHANGED` are specified as additive fields in
[UI-FRAMEWORK §2.1](./UI-FRAMEWORK.md) but are not yet in `AppStateType` or
`AppEventType`. The drilldown table build requires these fields to land first (Wave 1
substrate per [UI-FRAMEWORK §7]).

**Faceted filters:** `onColumnFiltersChange` dispatches `TABLE_VIEW_CHANGED` with a
`columnFilters` patch; the `property` column supports a group-by reorder button that
dispatches `SET_GROUP_BY` with the new priority array.

**Group-by reorder:** a drag-handle row above the table shows the current
`AppState.groupBy` order as pill badges. Reordering dispatches `SET_GROUP_BY` — the
only event that exits the controlled adapter pattern, since it changes the tree
structure rather than the view of the current tree.

### 3.2 Recharts — metric charts at each drilldown level

Charts respond to the selected row in the drilldown table; the selected row's path is
stored in `tableViews.drilldown.rowSelection`.

**[DD-8]** Chart series use `fill="var(--chart-N)"` tokens — never hard-coded colors —
so every chart respects the iridis palette ([RT-7]).

#### Per-drilldown-level chart recommendations

| Drilldown level | Chart | Data source |
|---|---|---|
| Pocket overview | Radar/spider — 7 signal scores | `evidence` query result |
| Platform top level | Stacked bar — `approvedCount`, `rejectedCount`, `duplicateCount` per platform | Group metrics computed from flat records |
| CampaignId level | Horizontal bar — CPL per campaign | Computed from flat records |
| OfferId level | Stacked bar — revenue vs spend per offer | Computed from flat records |
| Device level | Pie or donut — device split | `recordCount` per device node |
| Time (via timeline) | Line/area — `timeline:result` buckets | Separate `timeline:query`; see [DD-9] |

All `<ResponsiveContainer>` wrappers bind to `tableViews.drilldown.rowSelection` via
`useAppState()` — selecting a table row filters the chart without a separate event,
because the chart reads the same `rowSelection` slice.

**[DD-9]** The time-series chart requires the `timeline:query` path — a separate
worker request and a separate `AppState.timeline` slice. The drilldown `query:result`
does not include time-bucketed data; time is not a grouping dimension in
`HierarchicalGrouper`. A `REQUEST_TIMELINE` event must be dispatched alongside
`RUN_DRILLDOWN` to populate the timeline chart.

### 3.3 deck.gl map — drilldown scope highlight

When `AppState.drilldownMapScope` is non-null the map renders an additional layer over
the existing pockets, showing only the records belonging to the selected pocket. This
produces the "scope narrowing" visual: the rest of the map dims, the scope points pulse.

**Implementation:**

```ts
// In LeadoLayerFactory — add when drilldownMapScope is set
new ScatterplotLayer({
  id: 'drilldown-scope',
  data: drilldownMapScope.points,
  getPosition: p => [p.lng, p.lat],
  getRadius:    p => 40,
  getFillColor: p => palette.rgba['tier-' + p.tier + '-base'],
  radiusUnits: 'meters',
  stroked: true,
  getLineColor: palette.rgba['primary'],
  lineWidthMinPixels: 1,
})
```

All colors come from `palette.rgba` ([UI-3], [RT-7]); no hard-coded constants.

**Cross-highlight — the §7 synchronized surfaces loop:**

```
select table row
  → dispatch TABLE_VIEW_CHANGED { rowSelection }
    → AppState.tableViews.drilldown.rowSelection updated
      → LeadoMap reads rowSelection, highlights matching points
      → Recharts reads rowSelection, filters/highlights series
      → (no additional events needed — state is the signal)
```

Deselecting a row clears the chart filter and map highlight by the same mechanism.
`CLOSE_DRILLDOWN` clears `drilldownMapScope`, removing the scope layer entirely.

**Fly-to:** when `RUN_DRILLDOWN` fires the pocket's centroid (`lat`, `lng` from the
wire pocket) is used to dispatch `FLY_TO: { lat, lng, zoom }` — the camera tracks the
scope. This mirrors the [S7] semantic-search fly-to behavior ([MAP-5]).

---

## 4. Worked example — seed 1337 demo bundle

The demo bundle (`src/generators/scenario/Scenario.ts`, seed 1337) generates ~500 rows
spanning 12 vendor platforms, anchored to a 30-day window at `2025-11-01T00:00:00Z`.
Three findings are engineered into the data.

### 4.1 Import

The operator opens the DemoDataPanel (S2), sets seed 1337, count 500, clicks Download.
The generator produces 12 chaotic CSV/JSON files. The operator drags all 12 into the
UploadPanel (S1).

**AppState transitions during ingest:**
- `variant` → `'ingesting'`
- `stage.phase` → `'load'` → (after DAG) `'reify'` → `'embed'`
- `ingestProgress[fileId]` streams `{ processed, total, throughput }` per file
- `pockets` grows as `aggregate:delta` messages arrive

Coinsort identifies each file's vendor model automatically (all 12 are in the
registry); no `SchemaMappingPanel` appears.

After ~500 rows: `variant → 'ready'`, `recordCount = 500`,
`pockets.size ≈ 30–60` (varies by geo × daypart × platform combinations the seed
produces).

### 4.2 Map — three pockets surface

The `H3HexagonLayer` renders one hexagon per pocket, colored by tier. The seed
produces three visually distinct clusters:

**Finding 1 — Cheap but rotten publisher (`pub_rotten_338`)**
Platform-mixed pocket, ~125 rows (25% of 500). Postback truth: 85% rejected, 15%
disqualified. The fold produces:

- `counters.rejectedCount ≈ 106`, `counters.approvedCount ≈ 0`
- `metrics.contamination ≈ 0.98`, `metrics.platformTruth ≈ 0.0`
- `metrics.tier = 'poison'`

Renders as a `tier-poison-base` hex — deep red. Visible on first map render; no
interaction needed to see it.

**Finding 2 — Phoenix geo × daypart 18–22 (scale pocket)**
Geo index 0: Phoenix AZ, lat 33.4484 lng -112.074, `America/Phoenix` UTC-7 no DST.
Local hours 18–22 produce `approved` postback truth 100%. The fold produces:

- High `metrics.approvedLeadRate`, low `metrics.contamination`, stable `cplSeries`
- `metrics.tier = 'scale'` (or `'watchlist'` if volume is low; seed-dependent)
- `dimensionKey.region = 'AZ'`, `dimensionKey.daypart ∈ [18..22]`

Renders as a `tier-scale-base` hex — green. The DaypartScrubber (filter on
`selectedDaypart = 19`) isolates this pocket; other pockets at the same geo but
different dayparts dim.

**Finding 3 — Meta platform-overstatement campaign**
The first Meta campaign in the scenario (`lyingCampaignId`) reports high conversions
via the Meta adapter field while actual postbacks are 75% disqualified + 25% rejected.

- `counters.reportedConversions >> counters.postbackCount`
- `metrics.signals.platformTruth ≈ 0.05`
- `metrics.tier = 'poison'`

The `rotten-publishers` insight preset surfaces it via `RUN_INSIGHT`.

### 4.3 Select a pocket → evidence pane loads

Operator clicks the Phoenix evening pocket on the map.

```
click hex on LeadoMap
  → dispatch SELECT_POCKET { pocketId: '...phoenix...daypart:19...' }
  → FSM: AppState.selectedPocketId = pocketId
       : evidence → 'loading'
       : sends evidence query to worker
  → worker: fetches sampleIris records from graph
          : computes signals from retained fold state
          : returns evidence:result
  → FSM: AppState.evidence → 'loaded'
       : AppState.narrative → (LLM narration if available)
```

The EvidenceView ([S4]) renders the 7 signals with provenance badges: `trafficQuality`,
`tier`, the full `SignalsBreakdownType`, sample size with the `confidence` value, and
each field's `provided / derived / inferred` badge from `enrichment.provenance`.

### 4.4 Run drilldown → table expands

From the PocketsPanel or EvidenceView the operator clicks "Drilldown".

```
dispatch RUN_DRILLDOWN { pocketId, queryId: nextId(), groupBy: DEFAULT_GROUP_BY }
  → FSM: sends query to worker
  → worker: fetches sampleIris, runs HierarchicalGrouper
          : groups on ['platform', 'campaignId', 'offerId', 'device']
          : returns DrilldownGroupNodeType tree
          : in parallel: drilldown:map → DRILLDOWN_MAP_RESULT
  → FSM: AppState.drilldownTree = tree
       : AppState.drilldownPocketId = pocketId
       : AppState.drilldownMapScope = { points }
  → map: LeadoLayerFactory adds 'drilldown-scope' ScatterplotLayer
       : FLY_TO dispatched to center on Phoenix
  → bottom tab: SET_BOTTOM_TAB { tab: 'drilldown' } auto-triggers
```

The TanStack table renders the `DrilldownGroupNodeType` tree via `getSubRows`. First
level: `platform` (meta, everflow, …). Expanding the `meta` row reveals campaigns.
Expanding the lying campaign shows offer ids with near-zero approved% and a CPL
column showing `—` (no revenue returned).

### 4.5 Chart responds to table row selection

Operator clicks the `meta / lyingCampaignId` row.

```
click table row
  → dispatch TABLE_VIEW_CHANGED { id: 'drilldown', patch: { rowSelection: { 'meta/lyingCampaignId': true } } }
  → AppState.tableViews.drilldown.rowSelection updated
  → Recharts: stacked bar filters to that campaign's group metrics
            : shows approvedCount ≈ 0, rejectedCount ≈ N, reportedConversions >> postbackCount
  → map: LeadoLayerFactory highlights matching points in drilldownMapScope
       : non-matching points dimmed to palette.rgba['muted']
```

The campaign-level chart shows a bar with 0 approved, high rejected, and a
`reportedConversions` ghost bar (dashed or separate series) visually demonstrating the
platform overstatement — the core evidence for Finding 3.

### 4.6 Close drilldown

```
dispatch CLOSE_DRILLDOWN
  → FSM: drilldownTree = null, drilldownPocketId = null, drilldownMapScope = null
  → map: 'drilldown-scope' layer removed; full pocket view restored
  → table: clears; bottom tab shows placeholder
```

---

## 5. Gaps and open questions

### [DD-4] Signal breakdown not in wire format

`metrics.signals` (the 7-signal breakdown), `approvedLeadRate`, `revenuePerLead`,
`confidence`, and `margin` are computed in the worker fold but absent from
`Protocol.GeoSegmentMetricsType`. The evidence query (`evidence:result`) returns
these for a single selected pocket — but any chart rendering per-group signal
breakdowns within a drilldown needs either:
- (a) a dedicated per-group evidence sub-query dispatched per group node expansion, or
- (b) an extended `DrilldownPayloadType` that includes pre-aggregated signal scores
  per group node.

Option (b) is simpler but increases payload size. Option (a) keeps payload small but
requires additional round-trips. Resolution needed before building the signal-breakdown
chart.

### [DD-5] Group node metrics not pre-aggregated in the tree

`DrilldownGroupNodeType` carries only `recordCount`. All other metrics (`approvedLeadRate`,
CPL, rejected %) must be computed from the flat record payload in `DrilldownPayloadType`.
If the flat records are large (>5 000 rows) this computation runs on the main thread.
Consider moving group-level metric aggregation into the worker query response.

### [DD-7] `tableViews` / `TABLE_VIEW_CHANGED` not yet in AppState

These additive fields are specified in [UI-FRAMEWORK §2.1](./UI-FRAMEWORK.md) but do
not currently appear in `src/app/machine/AppState.ts` or `src/app/machine/AppEvent.ts`.
The drilldown table, rejects table, and anomaly table all depend on them. These must
land in Wave 1 before any table panel is implemented.

### [DD-9] Time-series requires a separate `REQUEST_TIMELINE`

The drilldown query (`queryVariant: 'drilldown'`) does not include time-bucketed data.
Populating a time-series chart alongside the drilldown table requires dispatching
`REQUEST_TIMELINE` with the pocket's dimension constraints. The timeline result lands in
`AppState.timeline`, separate from `AppState.drilldownTree`. The chart must reconcile
two separate state slices.

### [DD-3] `h3Cell` naming mismatch

The wire-format field `h3Cell` contains a geohash-4 string, not an H3 index. Any
`H3HexagonLayer` integration must convert using `h3.latLngToCell(lat, lng, resolution)`
before feeding deck.gl. A rename of the field to `geohashCell` in the protocol would
remove the ambiguity; this requires a coordinated worker + FSM + map change.

### [DD-10] Drilldown has no time-range filter

`HierarchicalGrouper` operates over the full set of records returned by `sampleIris`.
There is no mechanism to scope the drilldown to a time window (e.g. "show me the
Phoenix pocket but only for week 3"). The timeline and drilldown are separate query
paths with no shared filter. An operator wanting a time-scoped breakdown must rely on
the `DateRangeType` partition if the time field appears in the data, which is an
indirect workaround rather than a direct `dateRange` parameter on `RUN_DRILLDOWN`.

### [DD-11] `DEFAULT_GROUP_BY` declaration location

The default priority `['platform', 'campaignId', 'offerId', 'device']` is declared in
`src/app/panels/DrilldownPanel.tsx`. Moving it to the protocol or AppState initial
state would allow Myrm and the ⌘K command list to reference it as data without
importing the panel module.
