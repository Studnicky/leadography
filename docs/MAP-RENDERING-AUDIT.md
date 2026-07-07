# Leadography Map Rendering Audit

This audit covers the current 2D and 3D map implementation, including heatmaps,
map rendering, LOD zoom behavior, layer ordering, viewport queries, and
performance. It consolidates the read-only parallel investigation lanes:

- Heatmaps and data aggregation
- 2D map rendering and layer composition
- LOD zoom and navigation
- 3D map rendering and performance

This document is the remediation contract for the map surface. It states the
target architecture, the accepted breaking changes, the touch points, and the
validation strategy. History stays in git, not in runtime code, comments, or
protocol shims.

[MAP-PARITY-EXECUTION-PLAN](./MAP-PARITY-EXECUTION-PLAN.md) is the active
sequencing document for the same scope. This audit remains the finding ledger.

## Finding Index

| ID | Area | Severity | Finding |
| --- | --- | --- | --- |
| MAP-AUDIT-001 | Heatmap | High | Heatmap density uses raw tier source separate from marker LOD |
| MAP-AUDIT-002 | Heatmap | High | Date-window heatmap inputs can stay stale after window changes or worker errors |
| MAP-AUDIT-003 | LOD | High | Geohash LOD cache is not invalidated when data changes |
| MAP-AUDIT-004 | LOD | High | Record LOD responses can reappear after zooming out or moving |
| MAP-AUDIT-005 | LOD | High | 2D world-copy longitude wrapping can drop LOD queries |
| MAP-AUDIT-006 | Performance | High | Geohash LOD scans the full graph per viewport bucket |
| MAP-AUDIT-007 | Performance | High | Record viewport queries use worker-side scope and viewport geometry |
| MAP-AUDIT-008 | Performance | High | Campaign arcs are bounded by worker index policy |
| MAP-AUDIT-009 | 2D rendering | High | MapLibre resizes with the measured stage container |
| MAP-AUDIT-010 | Protocol | Medium | Record and windowed-density date windows use inconsistent date dimensions |
| MAP-AUDIT-011 | Heatmap | Medium | Split heatmap layers declare independent scale and poison ramps |
| MAP-AUDIT-012 | Heatmap | Low/Medium | Retired heatmap pre-bake path stays absent from production |
| MAP-AUDIT-013 | Layering | Medium | Geohash fills render before geohash labels |
| MAP-AUDIT-014 | Layering | Medium | Critical pulse renders in the final attention overlay slot |
| MAP-AUDIT-015 | Basemap | Medium | Basemap relief insertion tolerates remote style layer changes |
| MAP-AUDIT-016 | UI layout | Medium | Legend max height is based on map stage bounds |
| MAP-AUDIT-017 | LOD | Medium | LOD thresholds use hysteresis bands |
| MAP-AUDIT-018 | Viewport | Medium | Controller and query viewport math use measured stage dimensions |
| MAP-AUDIT-019 | Navigation | Medium | Camera commands queue until a map controller is active |
| MAP-AUDIT-020 | Animation | Medium | Playback state publication is throttled below rAF cadence |
| MAP-AUDIT-021 | Heatmap performance | Medium | 3D heatmap input is coarsened by measured policy |
| MAP-AUDIT-022 | 3D viewport | Medium | Globe viewport queries use Mercator bbox assumptions |
| MAP-AUDIT-023 | 3D navigation | Medium | Globe fit is antimeridian-unsafe |
| MAP-AUDIT-024 | Memory | Medium | Map caches are bounded |
| MAP-AUDIT-025 | 3D shader | Low/Medium | Earth hue shader uses a zero-rotation fast path |
| MAP-AUDIT-026 | Validation | Medium | Browser map acceptance gates real renderers and ready budgets |

## Remediation Planning Model

The optimal remediation path treats map rendering as a derived projection over
FSM-owned application state and worker-owned data indexes. The map component
should not infer dataset lifecycle from local heuristics such as pocket counts,
stage transitions, or cache misses. It should receive a stable render context
that includes dataset generation, active date dimension, normalized viewport,
container dimensions, active shared filter, and display mode.

Date normalization happens at ingest inside the adapter decode / json-tology
transform boundary. Downstream consumers read the canonical UTC field and do
not parse or repair raw timestamps at query time. If a record cannot be
normalized during decode, it is rejected or left unusable by the ingest
pipeline rather than being patched in the map layer.

The same rule applies to every field-level coercion. Date/time strings,
numeric strings, booleans, enum-like values, and any other known scalar shape
are normalized once at ingest through adapter-shape dispatch and field-shape
dispatch. Use direct pattern checks or dispatch tables against the known
intake contract, not long consumer-side `if` ladders or late `parseMaybe*`
repairs. The emitted record already owns the canonical type, so render/query
code only reads normalized fields.

The ingest classifier uses exact contracts before heuristic inference. Known
adapter ids resolve through `AdapterRegistry.byId()` and direct `decode()`.
Unknown or mixed streams use `AdapterRegistry.createClassifier()`, which
computes a required-field bit vector, resolves candidate adapters through a
cached candidate-bitset table, enforces string required fields, and reorders
only the stream-local preference loop after confirmed single-adapter hits.
Ambiguous and unknown rows keep fall-through semantics and do not change the
preferred adapter order.

The accepted normalization benchmark is
`npm run bench:map-parity-normalization -- --rows=240000`. The current local
artifact reports exact known-adapter map dispatch at 6.329 ms, shape-vector
classification at 32.195 ms, stream-prioritized shape-vector classification at
27.760 ms, all-adapter schema validation at 1496.540 ms, exact known-adapter
decode at 50.017 ms, and stream-classify-then-decode at 73.029 ms. The
shape-vector path is used because it is materially faster than all-adapter
schema validation on the real adapter intake shapes while preserving explicit
fallback behavior.

Shared-memory in this codebase currently means shared app state and worker
contracts, not `SharedArrayBuffer`. A SAB path could help only if profiling
shows transfer/copy overhead on dense worker indexes or large derived buffers;
it would not replace the FSM, and it would add COOP/COEP, asset compatibility,
and isolation constraints. The first remediation pass should stay on
`AppStateType`, `StagePhaseGate`, `SharedDataFilter`, `DrilldownScope`,
`WorkerQueryClient`, `Protocol`, `activePocketRuntimeState.versions`, and the
worker fold accumulators.

FSM respect means the reducers remain the source of app data transitions:
`CLEARED`, `LOAD_COMPLETE`, `AGGREGATE_DELTA`, `SET_CAP`, query-result events,
and user events define what data is usable. Map effects may derive render-only
state, but they should key every async request by the FSM-derived render
context and ignore responses whose context no longer matches. User-driven
changes continue to enter through events guarded by `StagePhaseGate`, not
through direct map-side mutation.

Order of operations should change in these places:

- Build a dataset generation token in the machine before fixing per-component
  cache invalidation. The token gives every map query and worker cache a single
  invalidation source.
- Measure the map stage before computing bboxes, controller pan/fit values, or
  cache keys. Viewport math should consume measured dimensions, not `window`.
- Normalize and split longitude intervals before filtering, quantizing, or
  building request keys. Cache identity should represent the same wrapped
  geometry used by the query.
- Apply query-result guards before layering fixes. Correct visual stacking does
  not matter if late worker results can install stale records or cells.
- Split heatmap source data before marker LOD grouping. Heatmap semantics depend
  on raw tier density; marker LOD is only a display optimization.
- Move high-cardinality aggregation work into worker-owned ingest/finalize
  indexes before tuning deck layers. Query-time scans and quadratic arc
  expansion are the larger scaling risk.

## Implementation Playbook

This section is the implementation contract. Do not remediate findings as
isolated patches. A finding is complete only when its phase acceptance criteria
pass and no forbidden shortcut appears in the diff.

History is preserved in git, not in runtime code, comments, protocols, or test
names. Remediation code describes the current architecture only. Do not leave
comments that narrate removed behavior, old contracts, compatibility paths, or
the sequence of remediation.

Breaking changes are expected. The current tests, types, protocol contracts, and
map query contracts are planning inputs, not constraints that must be preserved.
During remediation scoping, change them when the new architecture demands it.
A finding may change state shape, protocol shape, reducer shape, and validation
shape if that is the cleanest route to the target architecture. After a phase
contract is accepted, implementation must conform to that contract directly
rather than carrying legacy shims.

### Target Architecture

Map rendering has one shared render context, one viewport geometry contract, one
date-window contract, and one dataset generation. Every map query key and every
worker result references those contracts.

The contracts below are target shapes, not compatibility requirements. Adjust
field names or file placement during implementation if a simpler strict contract
serves the same architecture, then update this audit in place to the accepted
present-state contract.

Required contracts:

```ts
type MapDateWindowContract = {
  readonly property: string | null;
  readonly start: number | null;
  readonly end: number | null;
  readonly key: string;
};

type MapLngIntervalContract = {
  readonly minLng: number;
  readonly maxLng: number;
};

type MapViewportGeometryContract = {
  readonly height: number;
  readonly key: string;
  readonly latMax: number;
  readonly latMin: number;
  readonly lngIntervals: readonly MapLngIntervalContract[];
  readonly mode: '2d' | '3d';
  readonly normalizedCenterLng: number;
  readonly strategy: 'mercator-bbox' | 'globe-visible-region';
  readonly width: number;
};

type MapLodContract = {
  readonly geohashPrecisions: readonly number[];
  readonly markerPrecision: number | null;
  readonly recordEligible: boolean;
  readonly recordState: 'hidden' | 'entering' | 'visible' | 'exiting';
};

type MapRenderContextContract = {
  readonly datasetGeneration: number;
  readonly dateWindow: MapDateWindowContract;
  readonly filterKey: string;
  readonly lod: MapLodContract;
  readonly mapMode: '2d' | '3d';
  readonly recordCount: number;
  readonly stagePhase: StagePhaseType;
  readonly viewport: MapViewportGeometryContract;
};

type MapQueryContextContract = {
  readonly datasetGeneration: number;
  readonly dateWindowKey: string;
  readonly filterKey: string;
  readonly mapMode: '2d' | '3d';
  readonly requestSeq: number;
  readonly viewportKey: string;
};
```

Implementation notes:

- `AppStateType` owns `datasetGeneration`. Increment it when loaded data changes:
  `CLEARED`, `AGGREGATE_DELTA`, and any worker retention-cap result that changes
  the loaded record or pocket set. Do not infer generations from pocket counts in
  `LeadoMap`.
- `DrilldownScope.dateWindowFromConfig` remains the source for date-window
  values, but map queries use `MapDateWindowContract`, including `property`.
- `MapViewportGeometryContract.key` is the only viewport identity used in cache
  keys. It is derived after measuring the real stage dimensions and after
  normalizing or splitting wrapped longitude intervals.
- `MapQueryContextContract` is included in all map worker requests and echoed in
  all map worker responses. The UI applies a response only when the echoed
  context matches the current active context.
- `filterKey` is a stable sorted signature of the effective shared filter and
  tier filter. It is not a JSON serialization of `Set` insertion order.
- Shared TypeScript interfaces that cross app/worker/module boundaries belong
  in `src/interfaces`. Cohesive behavior belongs beside its domain, such as
  `src/app/map/ViewportGeometry.ts` or `src/app/map/MapRenderContext.ts`. Do not
  create per-helper files or `*Types.ts` files.
- Remove or migrate old protocol fields and tests when the accepted contract
  replaces them. Do not preserve old runtime behavior with adapters, aliases,
  optional compatibility fields, or comments that explain the removed path.

### File Ownership Matrix

Parallel implementation must use these ownership boundaries. Shared contract
changes land first, then downstream lanes consume them.

| Lane | Owns | Reads | Must not change |
| --- | --- | --- | --- |
| FSM/context | `src/app/machine/AppStateType.ts`, `src/app/machine/AppMachine.ts`, `src/app/machine/StagePhaseGate.ts`, shared context interfaces | `src/app/map/LeadoMap.tsx`, `src/app/drilldown/DrilldownScope.ts` | Worker query algorithms |
| Geometry/controllers | `src/app/map/ViewportGeometry.ts`, `src/app/map/MapLibreCanvas.tsx`, `src/app/dpad/DeckMapController.ts`, `src/app/dpad/DeckGlobeController.ts`, `src/app/dpad/MajorityFit.ts`, `src/app/stage/StageController.ts` | `src/app/map/LeadoMap.tsx`, stage CSS | Worker aggregation |
| Query/cache correctness | `src/app/map/GeohashLodProjector.ts`, viewport-record effect in `LeadoMap`, `src/app/drilldown/useDrilldownWindowedCells.ts`, `src/app/runtime/WorkerQueryClient.ts`, protocol query/result shapes | FSM/context and geometry contracts | Layer styling |
| Worker indexes | `src/orchestration/MapQueryIndex.ts`, `src/orchestration/windowedPocketsQuery.ts`, `src/orchestration/worker.ts`, worker index modules, `src/orchestration/ViewportRecordsCap.ts` | protocol and context contracts | React layer composition |
| Rendering semantics | `src/app/map/LeadoMap.tsx`, `src/app/map/LeadoLayerFactory.ts`, `src/app/map/PocketGrouping.ts`, `src/app/map/GeoFilter.ts`, `src/app/map/MapLegend.tsx`, `src/app/map/BasemapStyleTheme.ts` | context, geometry, worker results | FSM reducers |
| Validation | Existing `tests/e2e/*.test.ts` coverage, browser/perf harness files, package scripts if needed | all production lanes | Production behavior except test seams |

### Phase Gates

Each phase finishes with typecheck and focused end-to-end validation. Improve
coverage in existing e2e/browser/perf harnesses first. Add a new harness only
when an existing one cannot express the behavior cleanly; never create one-off
files to mirror findings.
Do not start dependent phases until the current phase is green.

| Phase | Goal | Findings closed | Required implementation | Required validation |
| --- | --- | --- | --- | --- |
| 0 | Baseline and fixture inventory | none | Run existing typecheck/tests and record the current pass/fail state. Identify existing coverage to extend: `bbox-quantizer`, `geohash-lod-fsm`, `geohash-lod-query`, `majority-fit`, `map-lod-e2e`, `map-render-e2e`, `shared-data-filter`, and `windowed-pockets-query`. | Existing suite result is known before edits. Coverage gaps are mapped to existing harnesses before any new harness is considered. |
| 1 | Shared render context | 002, 003, 004, 010, 024 substrate | Add `datasetGeneration`, `MapDateWindowContract`, `MapRenderContextContract`, `MapQueryContextContract`, and stable `filterKey`. Thread context into map worker query/result protocols. Remove incompatible old protocol shapes. | Existing e2e/protocol coverage proves generation increments only on data changes and all map results echo context. |
| 2 | Stage and viewport geometry | 005, 009, 016, 018, 022 substrate | Add measured stage dimensions, `ResizeObserver`, MapLibre `resize()`, wrapped longitude intervals, viewport keys, and globe-visible-region strategy. Replace all `window.innerWidth/innerHeight` bbox math in map queries. | Existing geometry and map-render coverage proves wrapped intervals, world-copy views, small/wide stage sizes, legend height, canvas resize, and picking alignment. |
| 3 | Async and cache correctness | 002, 003, 004, 010, 017, 024 | Add request sequence/context guards, keyed windowed densities, context-keyed geohash and record caches, LOD hysteresis, bounded cache eviction, and immediate clears for ineligible context. | Existing LOD/windowed e2e coverage proves late record/geohash/windowed responses cannot apply, context changes miss old cache entries, and zoom oscillation produces one transition per hysteresis band. |
| 4 | Data semantics and visual order | 001, 011, 012, 013, 014, 015, 019, 023 | Split raw heatmap data from grouped marker data, define heatmap normalization policy, keep the retired heatmap pre-bake path out of production, split geohash fills/labels, reserve final attention overlay, make style insertion defensive, queue camera commands, and fix antimeridian fit. | Existing map-render and majority-fit coverage proves heatmap tier preservation, overlay order, defensive style insertion, camera replay, and 179/-179 fit behavior. |
| 5 | Worker scale fixes | 006, 007, 008, 024 | Build generation-keyed geohash/spatial indexes from worker shared state, cap record decode earlier, bound campaign arcs by top-K, expose omitted counts and cache metrics. | Existing query e2e and perf harnesses cover 10k, 100k, and 1M records; evidence shows query time scales with returned cells or bounded index lookups, not total graph rows. |
| 6 | Animation and GPU performance | 020, 021, 025 | Isolate per-frame clocks from React state churn where possible, keep empty dynamic layers stable, benchmark heatmap and Earth tint costs, add measured coarsening thresholds. | Existing browser/perf validation shows static layers do not update every frame and compares heatmap on/off plus shader/pre-tint options. |
| 7 | Browser and perf validation | 026 | Improve the real browser harness so it instantiates MapLibre, deck overlays, and globe. Add seeded perf fixtures and explicit local budgets without duplicating behavior already covered by e2e tests. | Browser validation covers 2D resize, 3D globe, antimeridian, heatmap toggles, selection highlight, geohash labels, pulse topmost order, and picking. Perf validation reports frame time, payload size, query time, cache size, and layer rebuild counts. |

### Cross-Surface Browser Contract

Map browser validation is part of the global UI acceptance gate in
[FRONTEND.md](./FRONTEND.md). The shared harness must exercise the map inside
the full operator shell rather than as an isolated component, because map
correctness depends on FSM phase gates, worker hydration, Drilldown filters,
theme state, side rails, bottom drawer layout, and Myrm-driven navigation.

The map-specific browser/perf slice covers 2D resize, 3D globe mode,
antimeridian fit, heatmap toggles, selection highlight, geohash fills and
labels, pulse topmost order, MapLibre/deck picking, controller continuity,
legend behavior, layer rebuild counts, frame time, query duration, payload
size, and cache size. The harness reuses shared e2e/perf coverage and does not
add one file per finding.

### Per-Phase Acceptance Criteria

- Phase 1 accepts only when `LeadoMap` no longer clears caches based on
  `pocketsMap.size` or local stage heuristics. It reads `datasetGeneration`.
- Phase 2 accepts only when no map query uses `window.innerWidth` or
  `window.innerHeight` for bbox derivation.
- Phase 3 accepts only when every async map response has a context guard and
  every map cache has a bounded size or bounded TTL plus generation in the key.
- Phase 4 accepts only when heatmap, marker nodes, record points, geohash cells,
  pulse rings, country hit areas, and country highlights each have an explicit
  layer slot in the final composition.
- Phase 5 accepts only when geohash LOD and record LOD can be answered without a
  full graph scan per viewport request.
- Phase 6 accepts only when performance claims include measured numbers.
- Phase 7 accepts only when a contributor can run documented e2e, browser, and
  local perf validation commands without navigating test sprawl.

### Forbidden Shortcuts

- Do not preserve implementation history in runtime code, comments, protocol
  fields, test names, or implementation docs. History belongs in git. Runtime
  artifacts describe the current architecture only.
- Do not keep old contracts alive through compatibility shims, aliases, optional
  legacy fields, fallback branches, or comments that explain removed behavior.
- Do not fix stale data by adding more local `cache.clear()` calls in
  `LeadoMap` without `datasetGeneration` and context keys.
- Do not retain last-known map query results after the active date window,
  viewport, filter, stage phase, or generation changes.
- Do not use `window.innerWidth` or `window.innerHeight` for map query geometry.
- Do not compare raw longitudes against raw bbox min/max values when the map can
  repeat worlds or cross the antimeridian.
- Do not use `pocketIds.join('|')` as a cache key unless generation, date
  property, date bounds, filter key, viewport key, and LOD state are included.
- Do not apply worker responses that lack an echoed `MapQueryContextContract`.
- Do not solve heatmap distortion by changing colors or opacity while grouped
  mixed-tier cells still collapse to one dominant tier.
- Do not hide geohash labels or pulse rings by disabling overlays to pass visual
  tests; fix layer order.
- Do not weaken `StagePhaseGate`, reducer guards, TypeScript strictness, or test
  assertions to make remediation compile.
- Do not add isolated test files for every finding. Improve existing end-to-end,
  browser, and perf coverage unless a new harness is the simplest way to test a
  new runtime surface.
- Do not introduce `SharedArrayBuffer` until normal context-keyed worker indexes
  and transferable typed arrays are profiled. If `SharedArrayBuffer` is added,
  first add COOP/COEP deployment validation, third-party asset compatibility
  checks, double-buffer generation guards, and a fallback plan for environments
  that are not `crossOriginIsolated`.

### Definition of Done

All findings are remediated only when these statements are true:

- Existing end-to-end, browser, and perf validation exercises the remediated
  behavior for `MAP-AUDIT-001` through `MAP-AUDIT-026` through shared harnesses
  rather than one-test-per-finding sprawl.
- `npm run typecheck` passes.
- `npm run test` passes for the existing end-to-end suite.
- Browser render validation passes for 2D and 3D map paths.
- Local perf validation reports query duration, payload size, cache size, layer
  rebuild counts, and frame time against seeded large fixtures.
- The final implementation has no unbounded map cache, no query-time full graph
  scan for geohash LOD, no unguarded async map response, no stage-dimension
  surrogate, and no date-window contract split between density and records.

## Issue Remediation Matrix

- `MAP-AUDIT-001`: Investigate by adding a mixed-tier geohash fixture and
  logging heatmap input before and after `PocketGrouping.group`. Resolve by
  passing raw plottable pockets into `LeadoLayerFactory.heatmap` while grouped
  pockets feed only marker nodes. Touch points:
  `LeadoMap`, `LeadoLayerFactory.buildBase`, `LeadoLayerFactory.heatmap`,
  `PocketGrouping`, `GeoFilter`. Shared-state leverage: keep
  `DrilldownScope` and `SharedDataFilter` as the single scoped pocket source,
  then branch into raw heatmap data and grouped marker data. Order/FSM:
  perform this after stale query guards so heatmap input reflects the active
  dataset generation and date window.
- `MAP-AUDIT-002`: Investigate with a two-window hook test where the second
  request rejects. Resolve by storing `{ key, densities, status }` and deriving
  `cellIds` only when the key equals the active `{ property, start, end }`.
  Touch points: `useDrilldownWindowedCells`, `DrilldownScope.dateWindowFromConfig`,
  `WorkerQueryClient.windowedPockets`, `WindowedPocketsQuery`. Shared-state
  leverage: the active date-window key should be the same key used by record
  LOD, density overlay, and windowed query cache. Order/FSM: safe from
  `reifying` onward; clear render-only cells on `CLEARED` and generation
  changes.
- `MAP-AUDIT-003`: Investigate by replaying the same viewport across two
  `AGGREGATE_DELTA` generations. Resolve by adding an FSM-owned
  `datasetGeneration` to `AppStateType`, incremented on `CLEARED`,
  `AGGREGATE_DELTA`, and data-retention changes such as `SET_CAP` results, then
  including it in geohash LOD projection inputs and worker query keys. Touch points:
  `AppStateType`, `AppMachine`, `LeadoMap`, `GeohashLodProjector`,
  `WorkerQueryClient.geohashLod`, `Protocol.GeohashLodQueryMsgType`,
  `MapQueryIndex`. Shared-state leverage: replace local phase/count
  invalidation with one generation token shared by UI and worker. Order/FSM:
  this is the foundation for most cache and race fixes.
- `MAP-AUDIT-004`: Investigate with delayed `viewportRecords` promises and zoom
  changes around threshold 8. Resolve by issuing each request with a sequence
  and render context `{ generation, zoomBucket, bboxKey, dateWindowKey,
  viewportMode }`; apply results only when the latest context matches. Touch
  points: `LeadoMap`, `WorkerQueryClient.viewportRecords`,
  `Protocol.ViewportRecordsQueryMsgType`, `ViewportRecordsHandler`. Shared-state
  leverage: reuse the same generation and date-window key as geohash and
  density queries. Order/FSM: clear records immediately when the FSM enters
  `idle` or the render context becomes ineligible.
- `MAP-AUDIT-005`: Investigate by pan-testing one world east and west with
  points near longitude 0 and the dateline. Resolve by introducing a viewport
  geometry utility that normalizes center longitude and returns one or more
  wrapped longitude intervals; use those intervals for client filtering,
  quantization, cache keys, and worker predicates. Touch points:
  `MapLibreCanvas`, `LeadoMap`, `GeohashLodProjector`, `BboxQuantizer`,
  `MapQueryIndex`, record viewport filtering. Shared-state leverage: one
  canonical viewport shape should travel through UI and worker protocol.
  Order/FSM: implement after measured dimensions and before cache-key changes.
- `MAP-AUDIT-006`: Investigate by profiling the `pockets:geohash-lod` worker
  request against 10k, 100k, and 1M rows. Resolve through `MapQueryIndex`, a
  worker-side index keyed by ingest generation plus metrics/sample versions.
  Coarse geohash LOD reads pocket projections and fine geohash LOD reads
  canonical sample coordinates; neither path performs a viewport-time graph
  scan. Touch points: `MapQueryIndex`, worker finalize/sample runtime state,
  fold accumulator, `Protocol`, `WorkerQueryClient.geohashLod`, `LeadoMap`,
  `GeohashLodProjector`. Shared-state leverage: `activePocketRuntimeState`,
  `activeSampleRuntimeState`, and pocket projections are the shared memory
  substrate for map LOD; render effects request indexed views instead of
  deriving spatial truth. Order/FSM: build or refresh the index only from
  generation/versioned worker state and apply results only when the projection
  replay guard remains current.
- `MAP-AUDIT-007`: Investigate by measuring main-thread time for visible
  pocket filtering, cache-key construction, and worker query time. Resolve by
  deriving visible pocket ids from measured viewport geometry, fanning those
  ids into `ViewportRecordsHandler`, and answering from `MapQueryIndex`
  canonical sample records before applying `ViewportRecordsCap`. Touch points:
  `LeadoMap`, `GeoFilter.partition`, `ViewportRecordsHandler.#computePayload`,
  `MapQueryIndex`, `ViewportRecordsCap`, `GeohashLodProjector`,
  `useDrilldownWindowedCells`. Shared-state leverage: worker indexes share the
  same dataset generation, canonical epoch fields, sample version, and scoped
  pocket versions already used in `ViewportRecordsHandler`. Order/FSM: request
  only when `StagePhaseGate.isProjectionReady(stage.phase)` and apply payloads
  only when scoped pocket versions remain current.
- `MAP-AUDIT-008`: Investigate with a campaign containing thousands of pockets.
  Resolve through `ArcAssociationIndex`, which bounds pocket fan-out per
  campaign, bounds pair candidates per campaign, returns the global strongest
  associations, and emits candidate/omitted/truncated counts for UI disclosure.
  Touch points: `ArcAssociationIndex`, worker arc-association cache,
  `WorkerQueryClient.arcAssociations`, `Protocol.ArcAssociationSummaryType`,
  `LeadoMap`, `LeadoLayerFactory.arcs`, `MapLegend`. Shared-state leverage:
  the worker derives arcs from `activeCampaignRuntimeState` and caches the
  result by ingest generation plus scoped campaign versions. Order/FSM: fetch
  only after `stage.phase` reaches `ready`, clear on `idle`, and apply only
  when the map render context matches the response context.
- `MAP-AUDIT-009`: Investigate with panel collapse and drawer resize while
  checking MapLibre canvas size and deck picking coordinates. Resolve with a
  `ResizeObserver` on the map container that calls `map.resize()` and updates
  shared stage dimensions. Touch points: `MapLibreCanvas`, `LeadoMap`,
  `DeckMapController`, `DeckGlobeController`, stage layout CSS. Shared-state
  leverage: expose measured dimensions once and reuse them for resize,
  controller math, bbox queries, legend height, and cache keys. Order/FSM:
  this can land before query changes because it is render infrastructure.
- `MAP-AUDIT-010`: Investigate with two date properties sharing the same
  numeric window but selecting different records. Resolve by adding
  `property` to `ViewportRecordsQueryMsgType.dateWindow`, keeping the
  canonical UTC property in the contract before worker filtering and UI/worker
  cache keys. Touch points: `Protocol`, `LeadoMap`,
  `WorkerQueryClient.viewportRecords`, `ViewportRecordsHandler`,
  `WindowedPocketsQuery`, `MapRenderContext`, `DrilldownScope`.
  Shared-state leverage: date-window identity should be a shared contract, not
  two independently interpreted start/end pairs.
  Order/FSM: land before request cache bounds and before browser validation.
- `MAP-AUDIT-011`: Investigate with an intentionally imbalanced scale/poison
  fixture. Resolve by defining a shared heatmap domain across both
  `HeatmapLayer` instances or documenting independent normalization in the
  legend. The 3D path may coarsen only after the layer split, never before it
  collapses tier meaning. Touch points: `LeadoLayerFactory.heatmap`,
  `MapLegend`, map palette roles. Shared-state leverage: use a single heatmap
  stats object derived from the active raw heatmap data. Order/FSM: perform
  after `MAP-AUDIT-001` so the domain is computed from correct tier-preserving
  data.
- `MAP-AUDIT-012`: Resolve by keeping the retired heatmap pre-bake path absent
  from the production tree. Touch points: `LeadoLayerFactory`, texture cleanup
  owners, heatmap coverage. Shared-state leverage: if a pre-bake path is ever
  revived, the baked texture cache must be keyed by generation, palette,
  viewport mode, and date-window key. Order/FSM: keep the retired path out of
  the runtime tree; any revival waits until heatmap semantics and viewport
  geometry are fixed.
- `MAP-AUDIT-013`: Investigate by enabling coarse and fine cells in the same
  viewport and inspecting layer order. Resolve by returning fill and label
  layers separately and composing all fills before all labels. Touch points:
  `GeohashLodLayerOrder`, `LeadoLayerFactory.geohashLodOverlayLayers`,
  `LeadoMap` overlay composition.
  Shared-state leverage: none beyond shared layer visibility; the fix is
  deterministic render ordering. Order/FSM: safe after stale geohash results
  are guarded.
- `MAP-AUDIT-014`: Investigate with a high/critical pulse overlapping geohash
  overlays. Resolve by reserving a final attention overlay slot and rendering
  pulse after geohash fill/label layers. Touch points: `LeadoMap`,
  `PulseGate`, `LeadoLayerFactory.severityPulse`, overlay composition.
  Shared-state leverage: anomaly state already enters through the FSM; keep
  pulse as render-derived attention state. Order/FSM: no reducer change needed.
- `MAP-AUDIT-015`: Investigate with a minimal mocked remote style that omits
  `park`. Resolve by querying `map.getLayer('park')` before insertion and
  falling back to known land/water insertion points or safe append. Touch
  points: `BasemapStyleTheme`, `MapLibreCanvas`, style mock tests.
  Shared-state leverage: no shared-memory requirement. Order/FSM: independent
  defensive fix.
- `MAP-AUDIT-016`: Investigate with bottom drawer open and legend expanded.
  Resolve by reading available height from the measured map stage rather than
  `window.innerHeight`. Touch points: `MapLegend`, stage layout,
  `MapLibreCanvas` container measurement. Shared-state leverage: reuse the
  same measured stage geometry introduced for viewport math. Order/FSM:
  follows the resize/dimension substrate.
- `MAP-AUDIT-017`: Investigate by replaying zoom oscillations around 2, 5, and
  8. Resolve with stateful LOD buckets and enter/exit hysteresis bands for
  grouping and record LOD. Touch points: `PocketGrouping`, `LeadoMap`,
  record LOD threshold logic, tests. Shared-state leverage: keep the active LOD
  bucket in map render state or a dedicated hook keyed by view context; do not
  add an FSM event unless the bucket affects cross-panel state. Order/FSM:
  after request sequencing, so bucket changes cannot resurrect stale results.
- `MAP-AUDIT-018`: Investigate by comparing pan, fit, and bbox results at
  different container sizes. Resolve by passing measured stage dimensions into
  `DeckMapController`, `DeckGlobeController`, `LeadoMap` bbox derivation, and
  `GeohashLodProjector`. Touch points: controller constructors, stage
  controller registration, viewport hooks, `MapLibreCanvas`. Shared-state
  leverage: one stage geometry source feeds controllers, legend, and queries.
  Order/FSM: foundation before wrapped longitude and globe viewport work.
- `MAP-AUDIT-019`: Investigate by dispatching camera commands before map
  registration during lazy load and mode changes. Resolve with a latest-command
  queue in `StageController` or reactive controller availability replay.
  Touch points: `MainStage`, `StageController`, `LeadoMap` registration,
  `useStageController`. Shared-state leverage: camera command nonce already
  lives in FSM state; the controller holder should consume and replay that
  shared command exactly once. Order/FSM: keep camera commands as events and
  avoid direct map-side state mutation.
- `MAP-AUDIT-020`: Investigate with React Profiler and deck stats during trips
  and timeline playback. Resolve by keeping per-frame clocks in refs,
  publishing React state below rAF cadence, and keeping layer arrays stable
  when no animation is active. Touch points: `usePlaybackController`, `LeadoMap`,
  `LeadoLayerFactory.buildDynamic`, `MapLibreCanvas`. Shared-state leverage:
  playback state remains FSM-owned, while frame clocks stay render-local.
  Order/FSM: after correctness fixes, because performance refactoring should
  not mask stale data bugs.
- `MAP-AUDIT-021`: Investigate by measuring deck GPU frame time with heatmap
  enabled and disabled across large fixtures and DPR values. Resolve by keeping
  the direct `HeatmapLayer` path only if measured cost stays within budget; if
  it does not, coarsen the same generation-keyed worker density data before it
  reaches the GPU. The production path gates 3D coarsening behind the measured
  raw-pocket threshold and records the threshold artifact in
  `docs/perf/MAP-PARITY-012-render-performance.json`. Touch points:
  `LeadoLayerFactory.heatmap`, worker density indexes, `MapLegend`.
  Shared-state leverage: heatmap aggregation
  should reuse the same generation-keyed worker density data rather than
  independent GPU-only density work. Order/FSM: after heatmap semantic fixes
  and geohash indexing decisions.
- `MAP-AUDIT-022`: Investigate with globe viewport tests near poles, horizon,
  and antimeridian. Resolve by deriving visible regions from deck viewport or
  picking/frustum APIs and representing results as wrapped intervals or
  visible-cell sets. Touch points: `LeadoMap`, `_GlobeView`, viewport geometry
  utility, `GeohashLodProjector`, `ViewportRecordsHandler`. Shared-state
  leverage: share the same normalized viewport contract across 2D and 3D, with
  mode-specific derivation. Order/FSM: after measured dimensions and longitude
  normalization.
- `MAP-AUDIT-023`: Investigate with 179/-179 fixture tests. Resolve by using a
  circular longitude mean or spherical centroid in `MajorityFit`, then applying
  the same normalization in globe center operations. Touch points:
  `MajorityFit`, `DeckGlobeController.fit`, `DeckGlobeController.center`,
  tests. Shared-state leverage: none beyond consuming the shared plottable
  pocket set. Order/FSM: independent math fix, but verify against viewport
  normalization.
- `MAP-AUDIT-024`: Investigate by panning through many quantized viewports and
  taking heap snapshots. Resolve with bounded LRU caches, TTL pruning on
  schedule or writes, and cache metrics. Touch points: `LeadoMap`
  viewport-record cache, `GeohashLodProjector`, `ViewportRecordsHandler` cache
  and in-flight map. Shared-state leverage: cache keys should include the
  shared generation and viewport/date keys; evictions should not change FSM
  state. Order/FSM: after key correctness, otherwise bounded caches preserve
  wrong identities more efficiently.
- `MAP-AUDIT-025`: Investigate with `npm run bench:map-render-performance`,
  which emits `docs/perf/MAP-PARITY-012-render-performance.json`. The artifact
  records the 3D heatmap coarsening policy, the static Earth tint shader cost
  proxy, and the zero-rotation shader fast path. Keep the fragment HSL shader
  for non-zero 2D/3D hue parity until the browser perf harness supplies GPU
  frame-time evidence for a pre-tinted bitmap or cheaper approximation. Touch
  points: `EarthHueRotateExtension`, `MapRenderPerformancePolicy`,
  `LeadoLayerFactory.basemap`, palette roles.
  Shared-state leverage: palette artifact is the shared input; any pre-tint
  cache keys by palette and texture identity. Order/FSM: performance-only and
  independent of data lifecycle.
- `MAP-AUDIT-026`: Investigate by identifying the smallest browser harness
  that instantiates MapLibre, deck, and globe reliably. Resolve with layered
  validation: pure tests for keys/math/races, browser tests for real layer
  composition, and local perf tests for budgets, all by extending the shared
  harnesses that already exist instead of adding one file per finding. Touch
  points: `tests/e2e`, package scripts, seeded fixtures, map harness
  components. Shared-state leverage: fixtures should exercise FSM events and
  shared filters, not manually mount isolated layer factories only. Order/FSM:
  validation lands throughout the phases, with perf gates added after budgets
  are measured.

## Findings

### MAP-AUDIT-001: Heatmap density uses raw tier source separate from marker LOD

Severity: High

Status: Remediated

Reported by: Heatmaps lane

Current architecture:

- `src/app/map/LeadoMap.tsx` derives marker-node input from
  `displayPockets`, which is allowed to be zoom-grouped.
- `src/app/map/LeadoMap.tsx` derives heatmap input from raw scoped `pockets`,
  not from grouped `displayPockets`.
- `src/app/map/LeadoLayerFactory.ts` accepts `heatmapPockets` separately from
  marker `pockets` in `buildBase()`.
- `src/app/map/LeadoLayerFactory.ts` splits heatmap source data into
  scale/non-poison and poison tier inputs before constructing the heatmap
  layers.

Resolution:

Marker LOD grouping affects marker nodes only. Heatmap density is sourced from
raw plottable scoped pockets, so mixed scale/poison neighborhoods keep both
tier density paths instead of collapsing through a grouped marker's dominant
tier.

Verification:

- `npm run test:map-parity-heatmap` verifies raw heatmap source separation from
  grouped marker display pockets.

### MAP-AUDIT-002: Date-window heatmap inputs use current-context guards

Severity: High

Status: Remediated

Reported by: Heatmaps lane

Current architecture:

- `src/app/drilldown/useDrilldownWindowedCells.ts` derives the canonical
  date-window key from `DrilldownScope.dateWindowFromConfig`.
- The hook clears active windowed densities before a new eligible request starts.
- Worker `pockets:windowed:result` messages echo `MapQueryContext`.
- The hook applies densities only when
  `MapRenderContext.sameQueryContext(requestContext, result.context)` is true.

Resolution:

Date-window density overlays are cleared for the next eligible context and only
installed from worker responses that echo the same dataset generation,
date-window key, filter key, map mode, request sequence, and viewport key.

Verification:

- `tests/e2e/windowed-pockets-query.test.ts` covers canonical date-window query
  behavior and fail-closed unknown date properties.
- `tests/e2e/map-render-e2e.test.ts` covers exact query-context equality.

### MAP-AUDIT-003: Geohash LOD cache is keyed by render context

Severity: High

Status: Remediated

Reported by: 2D rendering lane, LOD/navigation lane

Current architecture:

- `src/app/map/LeadoMap.tsx` derives geohash LOD cells from the FSM-owned
  visible pocket projections for the active measured viewport.
- `src/app/map/GeohashLodProjector.ts` groups visible pockets by geohash
  precision and filters projected cell centroids through `MapViewportGeometry`.
- `src/orchestration/worker.ts` still answers typed `pockets:geohash-lod`
  queries for non-render callers through a scoped `MapQueryIndex` and returns
  `query:error` for stale guarded requests.

Resolution:

Clear, re-ingest, date-window changes, filter changes, mode changes, and
viewport changes produce distinct geohash LOD inputs because the overlay is
derived from current visible pockets and measured viewport geometry.

Verification:

- `npm run test:browser-map-targeted` covers data-backed 2D and 3D geohash
  overlay liveness, label-over-fill layer ordering, real 2D pocket picking,
  payload budget, and headless frame-cadence telemetry in the production
  browser build.
- `tests/e2e/geohash-lod-query.test.ts` covers geohash LOD query behavior.
- `tests/e2e/map-render-e2e.test.ts` covers exact query-context equality.

### MAP-AUDIT-004: Record LOD responses use effect-local context guards

Severity: High

Status: Remediated

Reported by: LOD/navigation lane, 3D/performance lane

Current architecture:

- `src/app/map/LeadoMap.tsx` clears viewport records when record LOD is
  ineligible and before each new eligible request context starts.
- `records:viewport` requests carry `MapQueryContext` and the active canonical
  date-window contract.
- `records:viewport:result` payloads are cached and applied only when the
  echoed context matches the request context for the active effect.

Resolution:

Record LOD points cannot reappear from a late response after zoom, viewport,
date-window, dataset generation, filter, or map mode changes. Ineligible record
LOD state clears immediately through the reducer-owned render context.

Verification:

- `tests/e2e/map-lod-e2e.test.ts` covers real `records:viewport` behavior.
- `tests/e2e/map-render-e2e.test.ts` covers exact query-context equality.

### MAP-AUDIT-005: 2D world-copy longitude wrapping can drop LOD queries

Severity: High

Status: Remediated

Reported by: LOD/navigation lane

Current architecture:

- `src/app/map/MapLibreCanvas.tsx:180` enables repeated worlds.
- `src/interfaces/MapViewportGeometry.ts` normalizes center longitude and emits
  one or more longitude intervals for repeated-world and antimeridian views.
- `src/app/map/LeadoMap.tsx` filters visible pockets through
  `MapViewportGeometryType.lngIntervals`.
- `src/app/map/GeohashLodProjector.ts` filters projected geohash cells through
  the same viewport geometry contract.
- `src/orchestration/MapQueryIndex.ts` uses the same viewport geometry contract
  for typed geohash query callers.

Resolution:

Geohash LOD and visible-pocket filtering use normalized longitude intervals for
repeated-world 2D views and antimeridian splits.

Verification:

- `npm run test:map-parity-010` covers split-antimeridian geohash LOD
  intervals and viewport-index filtering.
- `npm run test:browser-map-targeted` covers data-backed 2D and 3D geohash
  layer liveness in the production browser build.

Open lead:

Browser acceptance still needs a pan-driven repeated-world visual check.

### MAP-AUDIT-006: Geohash LOD scans the full graph per viewport bucket

Severity: High

Status: Remediated

Reported by: 3D/performance lane

Current architecture:

- `src/orchestration/worker.ts` answers `pockets:geohash-lod` through
  a `MapQueryIndex` scoped to the requested pocket ids.
- `src/orchestration/MapQueryIndex.ts` is keyed by ingest generation,
  projection metrics version, and sample-record version.
- Coarse geohash LOD reads indexed pocket projections. Fine geohash LOD reads
  indexed sample-record coordinates. Neither path performs viewport-time graph
  access.
- `Protocol.GeohashLodQueryMsgType` carries `MapViewportGeometryType` as the
  viewport contract.
- The live browser overlay derives from already-visible FSM pocket projections
  through `GeohashLodProjector`, avoiding orchestration-worker round trips for
  viewport-local rendering.

Resolution:

Viewport LOD query cost is bounded by requested pocket ids and indexed sample
records for those pockets. Query identity is tied to generation, date window,
filter key, map mode, request sequence, and viewport key through
`MapQueryContextType`.

Verification:

- `npm run test:map-parity-010` covers `MapQueryIndex.geohashLod`,
  split-antimeridian and polar viewport geometry, real-ingest map query
  budgets, viewport records, and bounded campaign arcs.
- `npm run test:browser-map-targeted` covers production-browser geohash overlay
  liveness, 2D antimeridian split intervals, layer-signature churn,
  visible-pocket-scoped `records:viewport` request issuance and cache bounds,
  real 2D pocket picking, payload budget, frame-cadence telemetry, and records
  `docs/perf/MAP-PARITY-browser-targeted.json`.
- `npm run test:browser-map-record-cache` covers production-browser
  `records:viewport` request/result delivery and UI cache insertion for a
  current 2D record-LOD viewport. The artifact records
  `docs/perf/MAP-PARITY-browser-record-cache.json`.
- `npm run test:browser-map-reload-hydration` covers durable worker snapshot
  persistence, production-page reload, hydrated `load:complete`,
  `embed:complete`, aggregate replay, `restored` persistence status, and
  data-backed map readiness. The artifact records
  `docs/perf/MAP-PARITY-browser-reload-hydration.json`.

Open lead:

Large-fixture perf artifacts still need 10k, 100k, and 1M browser measurements.

### MAP-AUDIT-007: Record viewport queries use worker-side viewport geometry

Severity: High

Status: Remediated

Reported by: 3D/performance lane

Current architecture:

- `src/app/map/LeadoMap.tsx` sends active drilldown scope, active date window,
  render query context, and typed viewport geometry to `records:viewport`.
- `src/app/map/LeadoMap.tsx` applies viewport-record results only when
  `MapRenderContext.sameQueryContext()` matches the request context.
- `src/app/map/LeadoMap.tsx` keys its viewport-record cache by render context
  and drilldown-scope signature instead of joining scoped pocket ids.
- `src/orchestration/worker.ts` derives scoped pocket ids from
  `DrilldownScopeType` against worker-owned runtime state.
- `src/orchestration/MapQueryIndex.ts` filters indexed canonical record
  coordinates by `MapViewportGeometryType` before applying the record cap.
- `src/orchestration/worker.ts` keys the worker viewport-record cache by
  generation, date-window key, filter key, map mode, viewport key, active
  config version, pocket metrics version, sample version, and drilldown-scope
  signature.
- `src/orchestration/worker.ts` bounds the worker viewport-record cache with
  `VIEWPORT_RECORD_REQUEST_CACHE_MAX`.

Resolution:

Record LOD viewport filtering runs in the worker-owned map query index, and
late results are rejected by echoed query context. Returned record points are
cap-honest and tied to the current generation, date window, filter key,
viewport, map mode, sample version, metrics version, and drilldown scope.

Verification:

- `npm run test:map-parity-007` covers `MapQueryIndex.viewportRecords`
  viewport filtering, real-ingest `records:viewport`, and cap honesty.

### MAP-AUDIT-008: Campaign arcs are bounded by worker index policy

Severity: High

Status: Remediated

Reported by: 3D/performance lane

Current architecture:

- `src/orchestration/ArcAssociationIndex.ts` caps campaign pocket fan-out,
  caps per-campaign pair candidates, ranks global associations by weight, and
  reports omitted candidate counts.
- `src/orchestration/worker.ts` caches the bounded arc result by generation and
  campaign-version key.
- `src/app/map/MapLegend.tsx` discloses when only the strongest candidate edges
  are shown.

Resolution:

Keep the bounded arc index as the only production `arcs:associations` path.
Tune `maxPocketsPerCampaign`, `maxPairsPerCampaign`, and `maxAssociations` from
measured fixtures rather than increasing render payloads. If campaign-volume
profiles show query-time cache rebuilds dominating, move the same index build
into finalize and keep the protocol summary unchanged.

Verification:

- `npm run test:map-parity-010` verifies high-fanout campaign arc bounds,
  omitted candidate reporting, cache behavior, and large-fixture query budgets.

Open lead:

Measure production-scale campaign distributions to set the UX cap that
preserves strongest relationships without overwhelming the map.

### MAP-AUDIT-009: MapLibre resizes with the measured stage container

Severity: High

Status: Remediated

Reported by: 2D rendering lane

Current architecture:

- `src/app/map/MapLibreCanvas.tsx` observes its container with
  `ResizeObserver` and calls `map.resize()` on size changes.
- `src/app/map/LeadoMap.tsx` observes the map stage with `ResizeObserver` and
  stores measured width and height for map geometry consumers.
- `MapLibreCanvas` keeps camera and layer updates separate from resize
  handling, so container resize does not recreate the map instance.

Resolution:

MapLibre canvas dimensions track the visible stage container when panels,
drawers, or grid rows change.

Verification:

- `npm run test:map-parity-018` verifies the resize observer and measured
  geometry substrate used by map render consumers.

### MAP-AUDIT-010: Record and windowed-density date windows use inconsistent date dimensions

Severity: Medium

Status: Remediated

Reported by: Heatmaps lane

Current architecture:

- `MapQueryContextType.dateWindowKey` carries the canonical date property,
  start, and end.
- `ViewportRecordsQueryMsgType.dateWindow` carries `property`, `start`, and
  `end` as canonical epoch-ms filter identity.
- `src/interfaces/CanonicalDateField.ts` defines the accepted date-filter
  fields: `occurredAtEpochMs`, `approvedAtEpochMs`, and `rejectedAtEpochMs`.
- `AppMachine`, `DrilldownScope`, and `DateRangeScrubber` accept only
  canonical epoch-ms date fields when constructing date-window state.
- `WindowedPocketsQuery` resolves the selected canonical epoch-ms property to
  the matching RDF predicate.
- `ViewportRecordsHandler` resolves the selected canonical epoch-ms property to
  the matching decoded record field before applying the filter.
- `LeadoMap` includes date-window identity in record LOD cache keys through the
  shared map query context.

Resolution:

Windowed density and record LOD use the same numeric, canonical date-window
contract. Unknown or raw date properties fail closed rather than reparsing raw
strings or switching date dimensions.

Verification:

- `tests/e2e/windowed-pockets-query.test.ts` exercises windowed-density
  filtering, canonical predicate resolution, and fail-closed raw date aliases.
- `tests/e2e/app-machine-state-integrity.test.ts` asserts
  `SET_DRILLDOWN_DATE_RANGE` applies canonical fields and ignores
  non-canonical date properties.

### MAP-AUDIT-011: Split heatmap layers declare independent scale and poison ramps

Severity: Medium

Status: Remediated

Reported by: Heatmaps lane

Current architecture:

- `src/app/map/LeadoLayerFactory.ts` creates distinct `heat-scale` and
  `heat-poison` layers from the raw heatmap source.
- `src/app/map/MapLegend.tsx` presents the heatmap as independent scale and
  poison density ramps instead of one shared normalized domain.
- `src/app/map/LeadoLayerFactory.ts` and `src/app/map/MapLegend.tsx` read the
  same heat-scale and heat-poison palette roles.

Resolution:

The accepted heatmap semantics are explicit: scale and poison density are
separate overlays with independent ramps. The legend communicates that policy
so the visual model does not imply a single shared heatmap normalization
domain.

Verification:

- `npm run test:map-parity-heatmap` verifies the explicit scale/poison layer
  ids and legend meaning.

### MAP-AUDIT-012: Retired heatmap pre-bake path remains absent from production

Severity: Low/Medium

Status: Remediated

Reported by: Heatmaps lane

Current architecture:

- `src/app/map/LeadoLayerFactory.ts` constructs active `HeatmapLayer`
  instances directly.
- Production source contains no `HeatmapBaker` runtime path.

Resolution:

The heatmap pre-bake path stays absent from production. Any future pre-bake
path requires an explicit texture lifecycle, current palette roles,
antimeridian handling, and measured browser validation.

Verification:

- `npm run test:map-parity-heatmap` verifies `LeadoLayerFactory.ts` contains
  no `HeatmapBaker` path while the direct `HeatmapLayer` path remains present.

### MAP-AUDIT-013: Geohash fills render before geohash labels

Severity: Medium

Status: Remediated

Reported by: 2D rendering lane

Current architecture:

- `src/app/map/LeadoLayerFactory.ts` returns geohash LOD fill and label
  layers as an explicit pair per level.
- `src/app/map/GeohashLodLayerOrder.ts` defines the deck-free order contract:
  all enabled geohash fills before all enabled geohash labels.
- `LeadoLayerFactory.geohashLodOverlayLayers` applies that order to real deck
  layers.
- `src/app/map/LeadoMap.tsx` consumes the ordered geohash overlay array as a
  single overlay segment before the final pulse layer.

Resolution:

Coarse and fine geohash count labels render above all geohash badge fills when
both LOD levels are enabled.

Verification:

- `tests/e2e/map-render-e2e.test.ts` asserts the geohash LOD overlay order:
  coarse fill, fine fill, coarse label, fine label.

### MAP-AUDIT-014: Critical pulse renders in the final attention overlay slot

Severity: Medium

Status: Remediated

Reported by: 2D rendering lane

Current architecture:

- `src/app/map/LeadoMap.tsx` builds overlay layers as record LOD, windowed
  density, geohash LOD, then severity pulse.
- `src/app/map/LeadoLayerFactory.ts` returns geohash LOD fills before labels
  inside the geohash overlay slot.
- `severity-pulse` is the last map attention overlay when it is active.

Resolution:

Opt-in geohash cells cannot draw over critical/high anomaly pulse rings because
the pulse layer is appended after geohash LOD overlays.

Verification:

- `npm run test:map-parity-014-render` verifies the map overlay order keeps
  severity pulse in the final attention slot.

### MAP-AUDIT-015: Basemap relief insertion tolerates remote style layer changes

Severity: Medium

Status: Remediated

Reported by: 2D rendering lane

Current architecture:

- `src/app/map/BasemapStyleTheme.ts` defines the minimal MapLibre style
  surface required for basemap theming.
- `BasemapStyleTheme.applyToMap()` adds the relief raster only when the
  `ne2_shaded` source exists and the relief layer is not already present.
- Relief insertion anchors before the first loaded style layer after
  `background`, or appends when no non-background layer exists.
- `src/app/map/MapLibreCanvas.tsx` applies basemap theming idempotently on
  `load`, `styledata`, and `idle`.

Resolution:

Basemap relief insertion is independent of the remote style retaining a `park`
layer. A style update can remove or rename `park` without throwing during
relief-layer insertion.

Verification:

- `npm run test:map-parity-015-basemap` verifies `applyToMap()` against a
  minimal style with `ne2_shaded` and no `park` layer.

### MAP-AUDIT-016: Legend max height is based on map stage bounds

Severity: Medium

Status: Remediated

Reported by: 2D rendering lane

Current architecture:

- `src/app/map/MapLegend.tsx` measures the map overlay parent element height
  with `getBoundingClientRect()`.
- `src/app/map/MapLegend.tsx` observes the map overlay parent with
  `ResizeObserver` and recomputes panel max height when the stage changes.
- `MapLegend` does not use `window.innerHeight` for panel sizing.

Resolution:

Legend max height is bounded by the visible map stage, not by the full browser
viewport.

Verification:

- `npm run test:map-parity-018` verifies the legend measures the map stage
  parent and avoids viewport-height sizing.

### MAP-AUDIT-017: LOD thresholds use hysteresis bands

Severity: Medium

Status: Remediated

Reported by: LOD/navigation lane

Current architecture:

- `src/app/map/PocketGrouping.ts` keeps the previous marker precision across a
  0.25 zoom hysteresis band around the precision 1/2 and precision 2/native
  breakpoints.
- `src/app/map/RecordLodGate.ts` enters record LOD at zoom 8.15 and exits at
  zoom 7.85.
- `src/app/map/LeadoMap.tsx` stores the prior record LOD gate state in a ref
  and derives render context and record queries from the hysteresis gate
  instead of raw zoom comparisons.

Resolution:

Small wheel or touch oscillations near zoom 2, 5, and 8 do not repeatedly flip
grouping precision or record LOD eligibility while the camera remains inside
the hysteresis band.

Verification:

- `npm run test:map-parity-017` covers pocket precision hysteresis and record
  LOD enter/exit hysteresis.

### MAP-AUDIT-018: Controller and query viewport math use measured stage dimensions

Severity: Medium

Status: Remediated

Reported by: LOD/navigation lane

Current architecture:

- `src/app/map/LeadoMap.tsx` measures the map stage and builds
  `MapViewportGeometry` from measured width and height.
- `src/app/map/GeohashLodProjector.ts` accepts typed `MapViewportGeometryType`
  and does not read browser viewport dimensions.
- `src/app/dpad/DeckMapController.ts` and
  `src/app/dpad/DeckGlobeController.ts` receive measured viewport size through
  injected accessors for pan and fit math.
- Controller fallbacks remain bounded for pre-measurement startup, while
  steady-state map commands use measured stage dimensions.

Resolution:

Pan, fit, geohash LOD, and record LOD use the same measured stage geometry
contract instead of browser viewport dimensions.

Verification:

- `npm run test:map-parity-018` verifies map geometry consumers use measured
  stage dimensions and resize observers.

### MAP-AUDIT-019: Camera commands queue until a map controller is active

Severity: Medium

Status: Remediated

Reported by: LOD/navigation lane

Current architecture:

- `src/app/stage/MainStage.tsx` stores the latest camera command in
  `pendingCameraCommandRef`.
- `MainStage` retries command delivery with `requestAnimationFrame` while
  `stageController.active()` is null or undefined.
- `MainStage` executes the command once a controller is active and clears the
  pending command only when the executed nonce still matches the pending nonce.
- `LeadoMap` and `GraphExplorer` continue registering the active controller
  through the shared stage controller provider.

Resolution:

Camera commands dispatched during lazy load or map/graph transitions are
retained until an active controller is available, then executed once.

Verification:

- `npm run test:map-parity-019` verifies the queued camera-command delivery
  contract in `MainStage`.

### MAP-AUDIT-020: Playback state publication is throttled below rAF cadence

Severity: Medium

Status: Remediated

Reported by: 3D/performance lane

Current architecture:

- `src/app/map/usePlaybackController.ts` keeps a rAF loop for accurate
  playback cursor math, bucket crossing, SEEK dispatch, FLY_TO dispatch, and
  STOP playback behavior.
- `src/app/map/PlaybackFrameGate.ts` limits React animation state publication
  to a 50ms interval.
- `src/app/map/LeadoMap.tsx` pre-shapes trips and timeline centroid data on
  stable source references before dynamic layer construction.
- `src/app/map/LeadoLayerFactory.ts` returns the shared empty dynamic layer
  array when no timeline/trips animation layer is active.

Resolution:

Playback no longer uses React state as a per-rAF render clock. The internal rAF
loop remains responsible for accurate playback lifecycle work, while React and
deck layer updates are coalesced below frame cadence.

Verification:

- `npm run test:map-parity-020` verifies the playback publication gate and the
  hook's use of the throttled state-publish contract.

Open lead:

Browser profiler artifacts still need to confirm static deck layers stay cold
during long timeline/trips playback.

### MAP-AUDIT-021: 3D heatmap input is coarsened by measured policy

Severity: Medium

Status: Remediated

Reported by: 3D/performance lane

Current architecture:

- `src/app/map/LeadoLayerFactory.ts` preserves two tier-specific `HeatmapLayer`
  passes: one scale layer and one poison layer.
- `src/app/map/MapRenderPerformancePolicy.ts` defines the 3D heatmap policy:
  coarsen at `750` raw pockets and group to precision `2`.
- `src/app/map/LeadoLayerFactory.ts` applies the coarsening policy only when
  rendering the 3D basemap path; 2D heatmap input remains raw and
  tier-preserving.
- `docs/perf/MAP-PARITY-012-render-performance.json` records the measured
  heatmap policy artifact. The current demo-sized run reduces each 847-pocket
  tier path to about `518-519` 3D heatmap points, each 10k tier path to about
  `831-832` points, and each 100k tier path to `832` points.

Resolution:

The 3D heatmap path sends a bounded precision-2 density set into the globe GPU
aggregation path for large inputs while preserving the separate scale and
poison heatmap semantics.

Verification:

- `npm run test:map-parity-021` refreshes and validates
  `docs/perf/MAP-PARITY-012-render-performance.json` for 847, 1.5k, 10k, 50k,
  and 100k heatmap samples.

Open lead:

Browser GPU frame-time capture still needs to compare heatmap on/off at target
DPR values. Any future pre-bake path needs globe projection validation before
adoption.

### MAP-AUDIT-022: Globe viewport queries use globe-visible geometry

Severity: Medium

Status: Remediated

Reported by: 3D/performance lane

Current architecture:

- `src/interfaces/MapViewportGeometry.ts` selects `globe-visible-region` for
  3D view state and `mercator-bbox` for 2D view state.
- 3D viewport geometry is derived from deck's globe viewport with the live
  stage size.
- Longitude intervals split at the antimeridian, so worker-side viewport
  filters can match both visible sides without widening to the hidden horizon.
- `src/orchestration/MapQueryIndex.ts` filters geohash cells through the
  typed viewport geometry contract.

Resolution:

Globe LOD queries use the current 3D viewport geometry and support split
longitude intervals. The query contract represents visible globe regions,
including polar and antimeridian cases, without replacing 3D behavior with a
Mercator approximation.

Verification:

- `tests/e2e/geohash-lod-query.test.ts` covers split-antimeridian globe
  viewports, off-horizon exclusion, and polar viewport inclusion.
- `tests/e2e/map-lod-e2e.test.ts` covers real viewport record and map query
  budgets.

### MAP-AUDIT-023: Globe fit and pan use globe-safe geometry

Severity: Medium

Status: Remediated

Reported by: 3D/performance lane

Current architecture:

- `src/app/dpad/MajorityFit.ts` computes count-weighted globe fit longitude
  with circular longitude math.
- `src/app/dpad/DeckGlobeController.ts` receives live stage dimensions and
  derives pan distance from current `MapViewportGeometry` visible spans.
- `src/app/dpad/GlobePanGeometry.ts` applies pan deltas through visible
  latitude and longitude spans, clamps latitude to the renderable globe range,
  and normalizes longitude across the antimeridian.
- `DeckGlobeController.center()` uses circular longitude averaging for
  antimeridian-spanning data.

Resolution:

Antimeridian-spanning clusters center near the antimeridian. Globe D-pad pan
distance scales with the current visible region, so zoomed-in globe movement is
precise and whole-globe movement remains useful.

Verification:

- `tests/e2e/majority-fit.test.ts` covers antimeridian fit, viewport-scaled
  globe pan, and split-antimeridian pan wrapping.

### MAP-AUDIT-024: Map caches are bounded

Severity: Medium

Status: Remediated

Reported by: 3D/performance lane

Current architecture:

- `src/app/map/LeadoMap.tsx` caps the renderer-side viewport-record cache with
  `VIEWPORT_RECORD_CACHE_MAX`.
- `src/app/map/GeohashLodProjector.ts` derives geohash LOD cells without a
  persistent renderer-side result cache.
- `src/orchestration/worker.ts` caps the worker viewport-record payload cache
  with `VIEWPORT_RECORD_REQUEST_CACHE_MAX` and prunes expired entries on cache
  insert.
- `MapQueryIndex` is a single generation/version-keyed worker index, and
  campaign-association caching is a single generation/version-keyed result.

Resolution:

Long map sessions retain bounded viewport-record cache entries and avoid a
persistent renderer-side geohash-result cache. Generation/version identity keeps
worker indexes tied to the current data fold, while UI query context keys keep
renderer caches tied to the current scope, date window, viewport, and mode.

Verification:

- `npm run test:map-parity-010` exercises the worker-side geohash,
  viewport-record, and bounded campaign-arc paths.

Open lead:

Large-fixture browser perf telemetry still needs heap snapshots while panning
across many quantized viewports.

### MAP-AUDIT-025: Earth hue shader uses a zero-rotation fast path

Severity: Low/Medium

Status: Remediated

Reported by: 3D/performance lane

Current architecture:

- `src/app/map/EarthHueRotateExtension.ts` injects RGB/HSL conversion code and
  applies it through `DECKGL_FILTER_COLOR` only for non-zero globe basemap hue
  rotations.
- `src/app/map/MapRenderPerformancePolicy.ts` owns the
  `fragment-hsl-hue-rotate-zero-fast-path` strategy and zero-rotation
  tolerance.
- `src/app/map/LeadoLayerFactory.ts` creates a plain `BitmapLayer` when the
  computed globe hue rotation is effectively `0` or `360` degrees, and creates
  the shader-backed `BitmapLayer` when non-zero rotation is required for
  2D/3D hue parity.
- `docs/perf/MAP-PARITY-012-render-performance.json` records the shader cost
  proxy and verifies that zero rotation omits the shader while non-zero
  rotation keeps it.

Resolution:

The globe basemap avoids full-fragment hue conversion when no tint is needed
and preserves the exact HSL shader path when tinting is needed for parity with
the 2D MapLibre raster.

Verification:

- `npm run test:map-parity-025` refreshes
  `docs/perf/MAP-PARITY-012-render-performance.json` and validates the
  zero-rotation, near-full-rotation, and non-zero-rotation shader policy.

Open lead:

Browser GPU timing still needs to compare the non-zero shader path against a
pre-tinted bitmap or cheaper color approximation before replacing the parity
shader.

### MAP-AUDIT-026: Browser map acceptance gates real renderers and ready budgets

Severity: Medium

Status: Remediated

Reported by: 2D rendering lane, 3D/performance lane

Current architecture:

- `scripts/browser-map-acceptance.ts` builds the production bundle, serves it
  through Vite preview, and verifies real 2D MapLibre/deck and 3D deck globe
  canvas/WebGL instantiation, heatmap toggle persistence, and graph transition
  control visibility across desktop, narrow desktop, tablet, and mobile
  viewports.
- `scripts/browser-map-acceptance.ts` runs the real demo generator/ingest path
  on the desktop viewport and records data-backed map layer diagnostics for
  both 2D and 3D.
- `scripts/browser-map-acceptance.ts` records renderer-ready duration for each
  mode and viewport and enforces a `30_000ms` ready budget.
- `src/app/map/LeadoMap.tsx` exposes opt-in frame diagnostics on the map
  surface when `window.__leadographyMapPerfDiagnosticsEnabled === true` or
  `?mapPerfDiagnostics=1` is active. The diagnostic samples app frame cadence
  after FSM `ready` and renderer/layer-signature transitions, then publishes
  mode, sequence, sample count, p95, max, average, timeout state, and budget
  counter on `[data-map-surface="leadography-map"]`.
- `scripts/browser-map-targeted-runner.ts --frame-budget-only` uses the existing
  production browser runner as an artifact collector for the app-owned frame
  diagnostic contract.
- `docs/perf/MAP-PARITY-013-browser-acceptance.json` records the browser
  acceptance artifact for `MAP-PARITY-013`; it contains zero runtime errors,
  mode-specific canvas counts, WebGL counts, ready-budget measurements, heatmap
  toggle state, graph/map control visibility results for each viewport, and
  data-backed layer diagnostics for the desktop 2D/3D map paths, and
  Myrm submit/response completion.
- `tests/e2e/map-lod-e2e.test.ts` carries measured query fan-out and
  viewport-scoped record retrieval budgets.
- `package.json` exposes the focused map browser gate as `test:browser-map` and
  focused Myrm map gates as `test:map-parity-014` and `test:map-parity-015`.

Resolution:

The map surface has a focused browser acceptance gate that exercises the real
production bundle, real 2D and 3D renderer paths, runtime error collection,
per-mode renderer-ready budgets, heatmap toggle persistence, and graph
transition control visibility. The same gate also proves data-backed desktop
layer stacks after real demo ingest and records operator-surface readiness for
side rails, bottom drawer tabs, Myrm chat submit/response completion, theme
changes, and cross-surface focus behavior. Pure e2e tests cover worker/query and FSM
contracts without pretending to instantiate deck or MapLibre.

Verification:

- `npm run test:browser-map` verifies the production browser map bundle,
  renderer instantiation, WebGL presence, runtime error capture, viewport
  matrix, renderer-ready budgets, heatmap toggle persistence, and graph
  transition control visibility. The artifact records the desktop data-backed
  layer stack, including heatmap ramps, arcs, nodes, drilldown scope, timeline
  centroids, pulse, the 3D basemap layers, side rail collapse/restore, bottom
  drawer tab traversal, Myrm chat submit/response completion, theme toggle restore, and
  cross-surface focus retention.
- `npm run test:browser-map-record-cache` verifies current-viewport
  `records:viewport` request/result delivery and record-cache insertion.
- `npm run test:browser-map-reload-hydration` verifies persisted worker state
  hydrates the production browser map across a real page reload.
- `npm run test:browser-map-frame-budget` verifies app-owned 2D and 3D frame
  diagnostics against the focused hard frame-budget contract. The accepted
  artifact records 2D p95 `184ms` against a `250ms` budget and 3D p95
  `1717ms` against a `2500ms` budget.
- `npm run test:map-parity-014` and `npm run test:map-parity-015` verify
  focused Myrm map diagnostics and command routing through existing FSM events.

Open lead:

Use the same browser harness for antimeridian behavior, layer rebuild count,
cache behavior, and frame time. The frame-time path reads the app-owned
diagnostic surface and can be strengthened with Chrome DevTools Protocol trace
collection when direct browser tooling is available. Do not add isolated test
files per finding; extend existing e2e/browser/perf harnesses unless the
contract cannot fit them cleanly.

## Additional Open Leads

- Current tests cover pure grouping and quantization, plus the shared browser
  smoke, targeted geohash browser liveness, targeted pocket picking, payload
  budget, record-cache insertion, reload hydration, focused frame diagnostics,
  map-lod perf paths, and map operator-surface browser readiness.
- `src/app/map/BasemapStyleTheme.ts` depends on remote style shape. Runtime style
  changes from OpenFreeMap remain an availability and compatibility risk until
  insertion points are defensive.

## Suggested Remediation Order

1. Establish the shared render context. Add an FSM-owned dataset generation,
   define the canonical date-window contract in the FSM/contract layer,
   measure stage dimensions, and define normalized viewport geometry. This
   creates the substrate for cache keys, request guards, controller math, and
   legend layout.
2. Fix stale-state correctness. Apply request sequencing/context matching to
   windowed cells, record LOD, geohash LOD, and worker caches. Clear render-only
   data on `CLEARED`, generation changes, and ineligible zoom buckets.
3. Fix viewport correctness. Replace `window` dimensions with stage dimensions,
   call `map.resize()` from a `ResizeObserver`, normalize/split wrapped
   longitude intervals, and add globe-specific visible-region handling.
4. Fix data semantics. Feed heatmap from raw scoped plottable pockets, keep
   node LOD grouping separate, keep canonical date normalization out of the
   render path, and choose shared or explicitly independent heatmap
   normalization.
5. Fix layer composition. Render geohash fills before labels, reserve a final
   attention overlay slot for pulse rings, and keep country hit/highlight layers
   ordered by pickability and visibility.
6. Move scale-sensitive work to worker indexes. Materialize geohash density
   indexes, bound campaign arcs, cap record decoding earlier, and add LRU/TTL
   bounds to UI and worker caches.
7. Optimize animation and GPU paths. Isolate per-frame clocks from React layer
   churn, benchmark heatmap and Earth tint costs, and choose measured thresholds
   for 3D coarsening or pre-baked density.
8. Improve validation in lockstep. Extend existing end-to-end, browser, and
   perf coverage for generation keys, request races, wrapped intervals,
   controller math, heatmap tier preservation, cache eviction, MapLibre resize,
   deck layer order, globe antimeridian behavior, picking, query duration,
   payload size, cache growth, layer rebuild counts, and frame time. Do not
   split validation into one-off files.
