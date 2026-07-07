# Leadography — Drilldown: Data Lifecycle & Integration

> Part of the Leadography doc set ([PRD](./PRD.md) · [TRD](./TRD.md) ·
> [ARCHITECTURE](./ARCHITECTURE.md) · [FRONTEND](./FRONTEND.md)). This document traces the complete data lifecycle
> from file upload through to the operator surfaces — map, drilldown execution, charts — and
> specifies how the adopted kit (TanStack Table, Recharts, deck.gl) integrates with the
> `AppMachine` FSM contract. Use it as the build contract for [S4]–[S5] and the
> cross-panel synchronization described in [FRONTEND §7](./FRONTEND.md).

> **Current-state reconciliation.** Verified against the current tree: the protocol
> returns a `DrilldownPayloadType` with a pocket-level `counters` block (`approvedCount`,
> `clickCount`, `leadCount`, `postbackCount`, `rejectedCount`, `spend`, `totalCount`) plus
> a `groupRoot` tree of `{ counters, grouped, property, recordCount, richValue?, value }`
> — every group node, not just the root, carries its own pre-aggregated `counters`. Gap
> status now: **[DD-3]** moot — the map renders pocket nodes via `ScatterplotLayer`
> (lat/lng), there is no `H3HexagonLayer`, so the `h3Cell`-is-geohash mismatch never
> reaches the map (no H3 conversion needed). **[DD-4]** still open — signals/
> approvedRate/margin/confidence remain worker-only (evidence query), absent from the
> wire pocket. **[DD-5]** resolved — every `DrilldownGroupNodeType` carries its own
> `counters`, computed worker-side; CPL/approved-rate/margin render directly from
> `node.counters`, no main-thread flat-record aggregation. **[DD-7]** the drilldown tree
> is a deliberate bespoke recursive `GroupNode` component (§3.1), not TanStack Table —
> `tableViews`/`TABLE_VIEW_CHANGED` exist in `AppState`/`AppEvent` and other table panels
> (`RejectPanel`) use them, but the tree's unbounded recursive depth and execution
> controls don't map cleanly onto TanStack's flat-row model, so Drilldown doesn't.
> **[DD-9]** the timeline query path exists (`REQUEST_TIMELINE`→`TIMELINE_RESULT`,
> `AppState.timeline`) as a separate projection, while its date-window controls and
> panel consumers derive from drilldown discovery and scope.
> Recharts is a real dependency, driving the consumer visualizations:
> `InsightChart`, `ExperimentsChart`, `RejectChart`, `DataGapChart`, and
> `AnomalyChart`. Drilldown supplies the source scope, grouping, filters,
> projection metadata, and metrics those consumers render from; it does not render
> charts itself.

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
(`{ type: 'RUN_DRILLDOWN', scope, queryId, drilldownConfig }`).
The FSM reducer sends a `query` worker message with `queryVariant: 'drilldown'`
and the same `DrilldownScopeType`. A pocket scope resolves one accumulator
bucket; a pocket-set scope resolves an exact derived set from a drawer projection;
a filter scope resolves every bucket matching the active shared dimensions. Filter
and exact single-pocket scopes carry `projection: null | DrilldownProjectionScopeType`
when a drawer-derived action produced the scope. Drawer views such as
`anomalies severity=high`, `reject reason=X`, `data-gaps signal=missing-email`,
`experiments landingPageUrl=X`, and `pockets tier=scale` are represented in the
same canonical state as country/device/source/tier/geo filters. The worker
decodes the scoped records from the graph, analyzes their available fields through `DrillDown.analyze()`, groups them through
`DrillDown.group()`, and returns `query:result → DrilldownPayloadType`.
The FSM stores the result as:

```ts
AppState.drilldownTree:      DrilldownGroupNodeType | null
AppState.drilldownScope:     DrilldownScopeType | null
AppState.drilldownDiscovery: DrilldownDiscoveryType | null
AppState.groupBy:            string[]   // engine-selected or user-selected property order
```

In parallel the worker emits `drilldown:map → DRILLDOWN_MAP_RESULT` carrying the
geo points for the scoped map highlight, stored as:

```ts
AppState.drilldownMapScope: { points: Protocol.MapPointType[] } | null
```

### 2.2 DrillDown field discovery and grouping

**Modules:** `src/drilldown/modules/DrillDown.ts`,
`src/drilldown/modules/DataAnalyzer.ts`, `src/drilldown/modules/rules/*`.

When `propertyPriority` is present, `DrillDown.group(data, config)` consumes that
ordered list as the grouping path. When `propertyPriority` is omitted,
`ruleGenerator.orderProperties()` analyzes the decoded records, scores groupable
fields by cardinality, coverage, and distribution balance, then
`valueDiscoveryEngine` builds type-aware group values for strings, numbers, dates,
CIDR ranges, semantic versions, and sequential values. The same discovery result
is returned in `DrilldownPayloadType.discovery` so the panel and Myrm can show
the selected grouping and available fields.

### 2.3 Default discovery config

```ts
DrillDownConfig.DEFAULT = {
  autoGrouping: { mode: 'count', target: 10 },
  excludeProperties: ['id', 'iri', 'latitude', 'longitude', 'sourceFileId', 'sourceRowNumber'],
  maxDepth: 4,
  maxNodes: 250,
  minGroupSize: 2,
  sort: [{ property: '$groupCount', direction: 'desc' }]
}
```

The default intentionally omits `propertyPriority`, so normal pocket and country
clicks use engine discovery against the actual records in scope. The panel can
rerun auto-discovery or send an explicit property order built from
`drilldownDiscovery.availableProperties`; `DRILLDOWN_RESULT` writes the engine's
`selectedGrouping` back to `AppState.groupBy`.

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

Each `DrilldownGroupNodeType` exposes `recordCount` and its own pre-aggregated
`counters` (`Protocol.DrilldownCountersType` — `approvedCount`, `clickCount`,
`leadCount`, `postbackCount`, `rejectedCount`, `revenue`, `spend`, `totalCount`),
computed worker-side for that group specifically. `DrilldownMetrics` (CPL, approved
rate, margin) derives directly from a node's own `counters` — no main-thread
aggregation over flat records is needed to render group-level metrics.

### 2.7 FSM events for the drilldown

| Event | Payload | Effect |
|---|---|---|
| `RUN_DRILLDOWN` | `{ scope, queryId, drilldownConfig }` | Worker query; stores `drilldownTree`, `drilldownScope`, `drilldownDiscovery`, begins map-scope query |
| `SET_GROUP_BY` | `{ groupBy: string[], queryId }` | Updates `AppState.groupBy`; when records are loaded the reducer immediately queries the current scope with the new grouping |
| `SET_SHARED_FILTER` | `{ dimension, values, queryId }` | Writes a country/device/geo/source filter into `drilldownScope`; when records are loaded the reducer immediately queries the new scope |
| `SET_TIER_FILTER` | `{ tier, enabled, queryId }` | Writes tier selection into `drilldownScope`; when records are loaded the reducer immediately queries the new scope |
| `RESET_DRILLDOWN` | `{ queryId }` | Restores all-data scope, default config, empty grouping, clears derived tree/map data, and runs an all-data query when records are loaded |
| `DRILLDOWN_MAP_RESULT` | `{ points: MapPointType[], queryId }` | Stores `drilldownMapScope` |

---

## 3. Kit integration: tables, charts, map

### 3.1 The drilldown tree — a bespoke recursive component, not TanStack Table

The drilldown tree renders as a plain HTML `<table>` whose body is a recursive
`GroupNode` component (`src/app/panels/DrilldownPanel.tsx`), not a TanStack Table
instance. Each `GroupNode` renders one `DrilldownGroupNodeType` row and recurses
into `node.grouped` for its children:

```ts
// src/app/panels/DrilldownPanel.tsx
function GroupNode({ depth, node, rootCount }: GroupNodePropsType): React.JSX.Element {
  const [expanded, setExpanded] = useState(depth === 0);
  // ...renders <tr> for this node, then maps node.grouped into child <GroupNode>s
  // when `expanded` is true.
}
```

Expand/collapse state is local `useState` per `GroupNode` instance (the root node
starts expanded, every other depth starts collapsed) — there is no centralized
local `useState` expansion. Other bottom panels (`RejectPanel.tsx`) do use
the generic `tableViews`/`TABLE_VIEW_CHANGED` mechanism (`AppStateType`/`AppEventType`,
`src/app/react/tableView.ts`) for their TanStack tables; Drilldown's own tree does
not, since the tree's shape (unbounded recursive grouping depth plus execution
controls) doesn't map cleanly onto TanStack's flat-row model.

**Column definitions** (rendered as literal `<td>` cells per row, not a `ColumnDef[]`):

| Column | Source | Notes |
|---|---|---|
| Group | `value` / `richValue` via `GroupLabel.format` | Renders scalar or typed-range label |
| Records | `recordCount` | Right-aligned numeric, with % share of the root |
| CPL | `DrilldownMetrics.cpl(node.counters)` | `—` when no spend |
| Spend | `node.counters.spend` | `—` when zero |
| Approved % | `DrilldownMetrics.approvedRate(node.counters)` | |
| Margin | `DrilldownMetrics.margin(node.counters)` | |

Every row's counters already arrive pre-aggregated in `DrilldownGroupNodeType.counters`
(`Protocol.DrilldownCountersType`) — no flat-record post-aggregation on the main
thread.

**Group-by reorder:** `GroupByPicker` renders the current `AppState.groupBy` order
from `drilldownDiscovery.selectedGrouping` and offers additional discovered fields
from `drilldownDiscovery.availableProperties`. Reordering dispatches
`SET_GROUP_BY`; the FSM updates `propertyPriority` and reruns the active scope when
data is loaded. Auto grouping reruns discovery for the active scope.

**Execution role:** expanding a row reveals deeper grouped records and metrics.
Charts belong to consumer panels that use the active drilldown scope, projection
metadata, and filtered row set.

### 3.2 Recharts — consumer charts driven by drilldown state

Drilldown does not render charts. It tells charts what to render by maintaining the
active scope, grouping order, filters, projection metadata, and grouped result tree.
Consumer panels choose the visual grammar that matches their analytical question:

| Consumer | Chart | Drilldown contract |
|---|---|---|
| Insights / Ask | Horizontal bars for chartable result rows or semantic hit scores | Rows are scoped by `drilldownScope`; row/chart selection writes an `insights` projection or exact pocket scope with projection metadata; semantic result-set selection writes an exact pocket-set projection over resolved hit pockets |
| Experiments | Holdout scatter, creative-lift bars, landing before/after bars | Running an analysis writes an `experiments analysis=...` projection; chart/table selections write exact pocket-set scopes when rows expose or resolve to pocket IDs through the current pocket dimensions, otherwise projection-filter scopes |
| Rejects | Reason-category bar chart | Reason selection writes a `rejects` projection, using an exact pocket-set scope when rejected rows expose pocket IDs and a projection-filter scope otherwise |
| Data Gaps | Signal distribution bars | Signal/group selection writes a `data-gaps` projection and exact pocket-set scope; dataset-wide surface warnings write a `data-gaps globalWarning` projection over the currently scoped pockets |
| Anomalies | Metric by severity stacked bars | Severity/metric selection writes an `anomalies` projection and exact pocket-set scope; pocket rows keep anomaly projection metadata |
| Pockets | Tier summaries and grouped pocket lists | Tier/group/pocket selection writes a `pockets` projection and exact pocket-set or exact pocket scope |

**[DD-8]** Consumer chart series use `fill="var(--chart-N)"` tokens — never hard-coded
colors — so every chart respects the iridis palette ([RT-7]).

**[DD-9]** The time-series chart uses the `timeline:query` path — a separate worker
request and a separate `AppState.timeline` slice. Drilldown discovery supplies the
date bounds and the shared double-slider writes `SET_DRILLDOWN_DATE_RANGE`; map
density, deep-zoom records, and bottom-drawer projections read the resulting
drilldown scope/config rather than maintaining an independent date filter.

### 3.3 deck.gl map — drilldown scope highlight

When `AppState.drilldownMapScope` is non-null the map renders an additional layer over
the existing pockets, showing the records belonging to the active drilldown scope.
This produces the scope-narrowing visual: the rest of the map dims, and the scoped
points pulse.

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

`drilldownMapScope` is populated by `RUN_DRILLDOWN`'s parallel `drilldown:map`
reply (§2.1). Map pocket clicks, country clicks, map stat-rail counters, graph
pocket clicks, toast anomaly jumps, bottom-drawer rows, bottom-drawer chart
selections, experiment analysis launches, experiment deep links, Myrm navigation
commands, and Myrm experiment commands all converge on `RUN_DRILLDOWN` or the
drilldown-aware FSM events. Myrm's scratchpad-only `drilldown` query reads with the
active drilldown config/grouping when no explicit config is supplied. These writers
preserve the active drilldown scope, config, and grouping unless the user explicitly
changes them, so the map reflects the same filter, group, and projection state that
the active drawer view is using. `RESET_DRILLDOWN` clears `drilldownMapScope` while
the all-data reset query runs.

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

### 4.4 Run drilldown → execution state updates

From the map, graph, PocketsPanel, MYRM, or the left-rail Drilldown controls, the
operator executes drilldown for a pocket or shared filter scope.

```
dispatch RUN_DRILLDOWN { scope: { kind: 'pocket', pocketId, projection }, queryId: nextId(), drilldownConfig: DrilldownScope.configForGrouping(groupBy, activeConfig) }
  → FSM: sends query to worker
  → worker: resolves scope, decodes graph records, runs DrillDown.analyze/group
          : discovers selectedGrouping and availableProperties
          : returns DrilldownGroupNodeType tree plus discovery metadata
          : in parallel: drilldown:map → DRILLDOWN_MAP_RESULT
  → FSM: AppState.drilldownTree = tree
       : AppState.drilldownScope = scope
       : AppState.drilldownDiscovery = discovery
       : AppState.drilldownMapScope = { points }
       : AppState.groupBy mirrors the active grouping order
  → map: LeadoLayerFactory adds 'drilldown-scope' ScatterplotLayer
       : FLY_TO dispatched to center on Phoenix
```

The left rail owns Drilldown as the immediate control surface for scope, grouping,
filters, and sort. The bottom Drilldown drawer shows the active scope, metrics,
retained-record status, export, and grouped result tree. Drilldown supplies the
scope, grouping order, filters, and result tree that the visual panels consume.

### 4.5 Charts consume drilldown state

The operator changes grouping or filters in Drilldown.

```
change Drilldown grouping/filter/sort, or select a data view from map/graph/Myrm/panels
  → dispatch SET_GROUP_BY, SET_SHARED_FILTER, SET_TIER_FILTER, or RUN_DRILLDOWN
  → AppState.drilldownScope / groupBy / drilldownTree update
  → Pockets, Insights, Experiments, Rejects, Data Gaps, and Anomalies read the shared scope/group state
  → each consumer renders its own center text/table area and right-side chart/graph area
  → map: LeadoLayerFactory highlights matching points in drilldownMapScope
```

The consuming chart shows the grouped records, counts, rates, or experiment
series for the active drilldown state. A campaign-level consumer can show 0
approved, high rejected, and a `reportedConversions` ghost bar visually
demonstrating platform overstatement.

### 4.6 Reset drilldown

```
dispatch RESET_DRILLDOWN
  → FSM: drilldownScope = all, groupBy = [], drilldownConfig = DrillDownConfig.DEFAULT
  → FSM: drilldownTree = null, drilldownDiscovery = null, drilldownMapScope = null
  → worker: all-data drilldown query runs when records are loaded
  → bottom Drilldown drawer shows the reset result when the query returns
```

---

## 5. Gaps and open questions

### [DD-4] Signal breakdown not in wire format

`metrics.signals` (the 7-signal breakdown), `approvedLeadRate`, `revenuePerLead`,
`confidence`, and `margin` are computed in the worker fold but absent from
`Protocol.GeoSegmentMetricsType`. The evidence query (`evidence:result`) returns
these for a single selected pocket. Any consumer panel that visualizes per-group
signal breakdowns from an active drilldown requires either:
- (a) a dedicated per-group evidence sub-query dispatched per group node expansion, or
- (b) an extended `DrilldownPayloadType` that includes pre-aggregated signal scores
  per group node.

Option (b) is simpler but increases payload size. Option (a) keeps payload small but
requires additional round-trips. Resolution needed before adding a signal-breakdown
consumer visualization.

### [DD-9] Time-series requires a separate `REQUEST_TIMELINE`

The drilldown query (`queryVariant: 'drilldown'`) does not include time-bucketed data.
A consumer panel that visualizes a time series for the active drilldown scope
dispatches `REQUEST_TIMELINE` with the pocket's dimension constraints. The timeline
result lands in `AppState.timeline`, separate from `AppState.drilldownTree`, so the
consumer reconciles both state slices.

### [DD-3] `h3Cell` naming mismatch

The wire-format field `h3Cell` contains a geohash-4 string, not an H3 index. Any
`H3HexagonLayer` integration must convert using `h3.latLngToCell(lat, lng, resolution)`
before feeding deck.gl. A rename of the field to `geohashCell` in the protocol would
remove the ambiguity; this requires a coordinated worker + FSM + map change.

### [DD-10] Drilldown date scoping

`DrillDown` operates over the records resolved by the active scope and supports
date filters in `drilldownConfig.filter` plus date grouping through `granularity.date`.
The map date-range control uses the discovered date-property bounds from the active
drilldown payload and applies its range as a drilldown date filter. Map density and
record overlays read `drilldownScope` as a projection of the active drilldown config/result;
they do not maintain an independent temporal filter.

### [DD-11] Default grouping source

The default grouping source is `DrillDownConfig.DEFAULT` in
`src/drilldown/schema/DrillDownConfig.ts`. It is discovery-driven and shared by
map clicks, pocket rows, graph selection, Myrm drilldown queries, and
open-drilldown commands. Myrm commands that change map or Drilldown context use
the same FSM event vocabulary as visual controls: `SELECT_POCKET`,
`RUN_DRILLDOWN`, `SET_MAP_MODE`, `SET_TIER_FILTER`, `SET_LAYER_VISIBILITY`,
`SET_GEOHASH_LOD`, `RESET_DRILLDOWN`, `REQUEST_TIMELINE`, `REQUEST_TRIPS`,
`SET_TRIPS_VISIBLE`, and `FLY_TO`.
