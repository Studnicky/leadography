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

## Finding Index

| ID | Area | Severity | Finding |
| --- | --- | --- | --- |
| MAP-AUDIT-001 | Heatmap | High | Heatmap density and tier color are distorted by zoom LOD grouping |
| MAP-AUDIT-002 | Heatmap | High | Date-window heatmap inputs can stay stale after window changes or worker errors |
| MAP-AUDIT-003 | LOD | High | Geohash LOD cache is not invalidated when data changes |
| MAP-AUDIT-004 | LOD | High | Record LOD responses can reappear after zooming out or moving |
| MAP-AUDIT-005 | LOD | High | 2D world-copy longitude wrapping can drop LOD queries |
| MAP-AUDIT-006 | Performance | High | Geohash LOD scans the full graph per viewport bucket |
| MAP-AUDIT-007 | Performance | High | Record viewport queries do costly main-thread scans and late worker application |
| MAP-AUDIT-008 | Performance | High | Campaign arc generation is quadratic and unbounded |
| MAP-AUDIT-009 | 2D rendering | High | MapLibre does not resize when the stage container changes |
| MAP-AUDIT-010 | Protocol | Medium | Record and windowed-density date windows use inconsistent date dimensions |
| MAP-AUDIT-011 | Heatmap | Medium | Split heatmap layers normalize scale and poison independently |
| MAP-AUDIT-012 | Heatmap | Low/Medium | Retired heatmap pre-bake path stays absent from production |
| MAP-AUDIT-013 | Layering | Medium | Geohash layer order lets fine badges cover coarse labels |
| MAP-AUDIT-014 | Layering | Medium | Critical pulse can be visually buried by later overlays |
| MAP-AUDIT-015 | Basemap | Medium | Basemap relief insertion can throw if the remote style drops `park` |
| MAP-AUDIT-016 | UI layout | Medium | Legend max height is based on viewport height instead of map stage bounds |
| MAP-AUDIT-017 | LOD | Medium | LOD thresholds have no hysteresis |
| MAP-AUDIT-018 | Viewport | Medium | Controller and query viewport math use surrogate dimensions |
| MAP-AUDIT-019 | Navigation | Medium | Camera commands can be dropped before a map controller is active |
| MAP-AUDIT-020 | Animation | Medium | Animation uses React state as a per-frame render clock |
| MAP-AUDIT-021 | Heatmap performance | Medium | Heatmap rendering is likely the largest GPU path |
| MAP-AUDIT-022 | 3D viewport | Medium | Globe viewport queries use Mercator bbox assumptions |
| MAP-AUDIT-023 | 3D navigation | Medium | Globe fit is antimeridian-unsafe |
| MAP-AUDIT-024 | Memory | Medium | Map caches are unbounded |
| MAP-AUDIT-025 | 3D shader | Low/Medium | Earth hue rotation adds full-fragment shader cost |
| MAP-AUDIT-026 | Validation | Medium | Real deck/globe render and performance budget tests are missing |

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
| Query/cache correctness | `src/app/map/useGeohashLodLevel.ts`, viewport-record effect in `LeadoMap`, `src/app/drilldown/useDrilldownWindowedCells.ts`, `src/app/runtime/WorkerQueryClient.ts`, protocol query/result shapes | FSM/context and geometry contracts | Layer styling |
| Worker indexes | `src/orchestration/geohashLodQuery.ts`, `src/orchestration/windowedPocketsQuery.ts`, `src/orchestration/worker.ts`, worker index modules, `src/orchestration/ViewportRecordsCap.ts` | protocol and context contracts | React layer composition |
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
  including it in geohash LOD request and cache keys. Touch points:
  `AppStateType`, `AppMachine`, `LeadoMap`, `useGeohashLodLevel`,
  `WorkerQueryClient.geohashLod`, `Protocol.GeohashLodQueryMsgType`,
  `GeohashLodQuery`. Shared-state leverage: replace local phase/count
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
  `MapLibreCanvas`, `LeadoMap`, `useGeohashLodLevel`, `BboxQuantizer`,
  `GeohashLodQuery`, record viewport filtering. Shared-state leverage: one
  canonical viewport shape should travel through UI and worker protocol.
  Order/FSM: implement after measured dimensions and before cache-key changes.
- `MAP-AUDIT-006`: Investigate by profiling `GeohashLodQuery.handle` against
  10k, 100k, and 1M rows. Resolve by materializing worker-side geohash indexes
  per precision during ingest/finalize, keyed by dataset generation, and
  answering viewport requests from those indexes instead of scanning the full
  graph. The current map path fans visible pocket ids into the worker, so the
  query touch points are the pocket-index lookup and the query fold, not a
  React-side full-graph pass. Touch points: `GeohashLodQuery`, worker
  finalize flow, fold accumulator, `Protocol`, `WorkerQueryClient.geohashLod`,
  `LeadoMap`, `useGeohashLodLevel`. Shared-state leverage:
  `activePocketRuntimeState` and fold accumulators already hold the canonical
  data generation; LOD should read that shared worker memory rather than scan
  RDF on every viewport. Order/FSM: build indexes when the pipeline reaches
  projection-ready data, not from render effects.
- `MAP-AUDIT-007`: Investigate by measuring main-thread time for visible
  pocket filtering, cache-key construction, and worker decode time. Resolve by
  deriving visible pocket ids from measured viewport geometry, fanning those
  ids into the worker, and letting the worker decode only the requested
  pockets before the cap is applied. Touch points: `LeadoMap`,
  `GeoFilter.partition`, `ViewportRecordsHandler.#computePayload`,
  `GraphRecordFetch`, `ViewportRecordsCap`, `useGeohashLodLevel`,
  `useDrilldownWindowedCells`. Shared-state leverage: worker indexes should
  share the same dataset generation and scoped pocket versions already used in
  `ViewportRecordsHandler`. Order/FSM: request only when
  `StagePhaseGate.isProjectionReady(stage.phase)` and record data exist.
- `MAP-AUDIT-008`: Investigate with a campaign containing thousands of pockets.
  Resolve by computing bounded top-K campaign edges in worker shared data,
  preserving omitted-edge counts for UI disclosure, and capping the fan-out
  before pair generation explodes. Touch points: worker arc-association
  generation, `WorkerQueryClient.arcAssociations`,
  `Protocol.ArcAssociationType`, `LeadoLayerFactory.arcs`, `MapLegend`.
  Shared-state leverage: derive arcs from the worker's campaign accumulator
  once per generation instead of rebuilding unbounded pairs per query.
  Order/FSM: generate after ingest/finalize, before `stage.phase` reaches
  `ready`, so map render receives bounded data.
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
  `LeadoLayerFactory.geohashLodCells`, `LeadoMap` overlay composition.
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
  `useGeohashLodLevel`. Touch points: controller constructors, stage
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
  and timeline playback. Resolve by moving per-frame clocks to refs or direct
  deck updates where possible, and keeping layer arrays stable when no
  animation is active. The current path already removed the extra local map
  clock, so the remaining work is to keep the dynamic layer array cheap and
  stable. Touch points: `usePlaybackController`, `LeadoMap`,
  `LeadoLayerFactory.buildDynamic`, `MapLibreCanvas`. Shared-state leverage:
  playback state remains FSM-owned, while frame clocks stay render-local.
  Order/FSM: after correctness fixes, because performance refactoring should
  not mask stale data bugs.
- `MAP-AUDIT-021`: Investigate by measuring deck GPU frame time with heatmap
  enabled and disabled across large fixtures and DPR values. Resolve by keeping
  the direct `HeatmapLayer` path only if measured cost stays within budget; if
  it does not, coarsen the same generation-keyed worker density data before it
  reaches the GPU. The current implementation already gates 3D coarsening
  behind a raw-pocket threshold, so the remaining task is to keep the threshold
  measured and documented. Touch points: `LeadoLayerFactory.heatmap`, worker
  density indexes, `MapLegend`. Shared-state leverage: heatmap aggregation
  should reuse the same generation-keyed worker density data rather than
  independent GPU-only density work. Order/FSM: after heatmap semantic fixes
  and geohash indexing decisions.
- `MAP-AUDIT-022`: Investigate with globe viewport tests near poles, horizon,
  and antimeridian. Resolve by deriving visible regions from deck viewport or
  picking/frustum APIs and representing results as wrapped intervals or
  visible-cell sets. Touch points: `LeadoMap`, `_GlobeView`, viewport geometry
  utility, `useGeohashLodLevel`, `ViewportRecordsHandler`. Shared-state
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
  viewport-record cache, `useGeohashLodLevel`, `ViewportRecordsHandler` cache
  and in-flight map. Shared-state leverage: cache keys should include the
  shared generation and viewport/date keys; evictions should not change FSM
  state. Order/FSM: after key correctness, otherwise bounded caches preserve
  wrong identities more efficiently.
- `MAP-AUDIT-025`: Investigate with GPU frame-time comparison between shader
  hue rotation, pre-tinted bitmap, and color-matrix approximation. Resolve by
  keeping the shader only if measured cost is acceptable. Touch points:
  `EarthHueRotateExtension`, `LeadoLayerFactory.basemap`, palette roles.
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

### MAP-AUDIT-001: Heatmap density and tier color are distorted by zoom LOD grouping

Severity: High

Reported by: Heatmaps lane

Evidence:

- `src/app/map/LeadoMap.tsx:209` derives `displayPockets` by grouping scoped
  pockets according to zoom.
- `src/app/map/LeadoMap.tsx:479` derives `plottablePockets` from
  `displayPockets`.
- `src/app/map/LeadoMap.tsx:491` passes `plottablePockets` into
  `LeadoLayerFactory.buildBase`.
- `src/app/map/LeadoLayerFactory.ts:439` splits heatmap data by the already
  grouped pocket tier and weights by `Math.log1p(d.count)`.
- `src/app/map/PocketGrouping.ts:111` collapses multiple members into one
  centroid/count/tier.
- `src/app/map/PocketGrouping.ts:146` chooses a single dominant tier for a
  mixed group.

Impact:

At zoom levels below native pocket detail, mixed-tier groups can lose one side
of the heatmap. A cell containing both scale and poison members renders as a
single dominant tier, so the heatmap no longer represents the underlying tier
density.

Recommended remediation:

Pass separate raw plottable pockets to heatmap construction and apply zoom LOD
grouping only to visible node markers. If heatmap aggregation also needs LOD,
aggregate by tier so mixed cells preserve independent scale and poison weights.

Verification:

- Add a fixture with mixed scale/poison pockets in the same geohash group.
- Assert heatmap layer data preserves both tier buckets at zoom 1, 4.9, and 5.
- Add a layer-prop or browser visual regression around the LOD breakpoint.

### MAP-AUDIT-002: Date-window heatmap inputs can stay stale after window changes or worker errors

Severity: High

Reported by: Heatmaps lane

Evidence:

- `src/app/drilldown/useDrilldownWindowedCells.ts:42` keeps prior densities
  while scheduling a new request.
- `src/app/drilldown/useDrilldownWindowedCells.ts:53` leaves last-known cells
  in place on error.
- `src/app/drilldown/useDrilldownWindowedCells.ts:61` turns those densities into
  `cellIds`.
- `src/app/map/LeadoMap.tsx:180` uses those cell ids to filter heatmap source
  pockets.

Impact:

A failed or slow date-window request can leave the map filtered by an earlier
window. The visual map then presents stale date-window density while the controls
show the active window.

Recommended remediation:

Key densities by the canonical `{ property, start, end }` contract and return
them only when the key matches the active window. On failure, clear stale cells
or expose an explicit error state rather than applying a previous window.

Verification:

- Hook test: window A succeeds, window B rejects, returned `cellIds` are not
  A's cells.
- Component test: `LeadoLayerFactory.buildBase` receives only pockets matching
  the active window key.

### MAP-AUDIT-003: Geohash LOD cache is not invalidated when data changes

Severity: High

Reported by: 2D rendering lane, LOD/navigation lane

Evidence:

- `src/app/map/LeadoMap.tsx:315` passes only `enabled`, `precision`,
  `queryClient`, and `viewState` into `useGeohashLodLevel`.
- `src/app/map/useGeohashLodLevel.ts:31` stores a hook-lifetime cache.
- `src/app/map/useGeohashLodLevel.ts:58` keys cached results by precision and
  quantized bbox only.
- `src/app/map/useGeohashLodLevel.ts:60` returns cached cells without checking
  data generation.
- `src/orchestration/geohashLodQuery.ts:96` aggregates current graph state
  without receiving a dataset key.
- `src/app/map/LeadoMap.tsx:780` and `src/app/map/LeadoMap.tsx:795` clear only
  the record LOD cache on data changes.

Impact:

After clear, re-ingest, or dataset replacement, coarse/fine geohash cells can
render results from a prior graph state if the viewport and precision match a
cached key.

Recommended remediation:

Introduce a dataset generation key and pass it into `useGeohashLodLevel`. Include
the key in cache keys or clear the hook cache on idle/new-ready/dataset-version
changes.

Verification:

- Fake query client returns cells A for a bbox.
- Dataset generation changes in the same bbox.
- Query returns cells B.
- Assert B is fetched and rendered instead of cached A.

### MAP-AUDIT-004: Record LOD responses can reappear after zooming out or moving

Severity: High

Reported by: LOD/navigation lane, 3D/performance lane

Evidence:

- `src/app/map/LeadoMap.tsx:260` clears viewport records below zoom 8.
- `src/app/map/LeadoMap.tsx:301` starts the async `viewportRecords` request.
- `src/app/map/LeadoMap.tsx:303` applies async results without a cancellation
  flag or request sequence guard.

Impact:

An old high-zoom response can populate record points after the user zooms out,
moves to a different viewport, or changes date filters.

Recommended remediation:

Add a request sequence id or cancellation guard to viewport record requests.
Ignore late results when zoom, viewport, date window, or dataset generation no
longer match the active request.

Verification:

- Component or hook test: zoom 8.1 starts a request.
- Zoom 7.9 clears record points.
- Resolve the old promise.
- Assert records and info remain empty.

### MAP-AUDIT-005: 2D world-copy longitude wrapping can drop LOD queries

Severity: High

Reported by: LOD/navigation lane

Evidence:

- `src/app/map/MapLibreCanvas.tsx:180` enables repeated worlds.
- `src/app/map/MapLibreCanvas.tsx:258` reports raw center longitude.
- `src/app/map/LeadoMap.tsx:279` filters records against raw viewport bounds.
- `src/app/map/useGeohashLodLevel.ts:53` derives geohash LOD from raw bounds.
- `src/app/map/BboxQuantizer.ts:41` quantizes the raw bounds.
- `src/orchestration/geohashLodQuery.ts:71` uses a plain
  `minLng <= lng <= maxLng` predicate.

Impact:

Panning one world east or west can produce bbox ranges outside the normal
longitude domain. Points that are visually inside the repeated world can be
excluded from record LOD and geohash LOD queries.

Recommended remediation:

Normalize or split bboxes that cross or leave `[-180, 180]`. Compare pockets
against wrapped longitude intervals in both client-side filtering and worker
queries.

Verification:

- Pan the 2D map one world east.
- Use data near longitude 0 and near the dateline.
- Assert geohash cells and record LOD match the unwrapped view.

### MAP-AUDIT-006: Geohash LOD scans the full graph per viewport bucket

Severity: High

Reported by: 3D/performance lane

Evidence:

- `src/app/map/useGeohashLodLevel.ts:65` sends a worker query per quantized bbox
  and precision.
- `src/app/map/LeadoMap.tsx:315` derives the visible pocket ids that bound the
  query fan-out.
- `src/orchestration/geohashLodQuery.ts:95` still has a fallback full-scan
  path.
- `src/orchestration/geohashLodQuery.ts:120` folds every returned record.

Impact:

Viewport LOD query cost scales with total graph rows when the worker falls
back to a scan path. Coarse and fine toggles can still duplicate work for the
same viewport if they do not share the same request context.

Recommended remediation:

Materialize worker-side geohash indexes per precision from the existing fold
accumulator, then answer bbox queries from those indexes. Keep the visible
pocket id fan-out in the UI, but let the worker answer from indexed rows. A
single combined coarse/fine request is preferable if the query surface can
share the same viewport/context key.

Verification:

- Benchmark 10k, 100k, and 1M record fixtures.
- Assert query time scales with returned cells, not total graph rows.
- Extend existing geohash LOD coverage to exercise real ingest; current
  `tests/e2e/geohash-lod-query.test.ts:2` uses a stub store.

Open lead:

The fold accumulator may already contain enough per-cell counters to avoid
graph access entirely.

### MAP-AUDIT-007: Record viewport queries do costly main-thread scans and late worker application

Severity: High

Reported by: 3D/performance lane

Evidence:

- `src/app/map/LeadoMap.tsx:280` partitions all pockets.
- `src/app/map/LeadoMap.tsx:281` filters all plottable pockets by bbox.
- `src/app/map/LeadoMap.tsx:293` builds a cache key by joining visible pocket
  ids.
- `src/app/map/LeadoMap.tsx:301` starts async record lookup without a sequence
  guard.
- `src/orchestration/worker.ts:7655` decodes matching records before capping.
- `src/orchestration/worker.ts:7706` applies the cap after decode work.

Impact:

High-zoom panning can do repeated main-thread scans and large cache-key
construction. Worker work can decode more records than needed, and late responses
can replace newer viewport state.

Recommended remediation:

Move viewport filtering behind a spatial index or worker-side bbox query. Add a
request sequence guard. Cap earlier where possible.

Verification:

- Simulate rapid pan/zoom with delayed worker responses.
- Assert older responses cannot replace the newest viewport.
- Profile high-zoom panning with large pocket counts.

Open lead:

A worker-side bbox query may remove the need to send visible pocket id lists from
React.

### MAP-AUDIT-008: Campaign arc generation is quadratic and unbounded

Severity: High

Reported by: 3D/performance lane

Evidence:

- `src/orchestration/worker.ts:7826` expands every campaign pocket list into all
  pair combinations.
- `src/orchestration/worker.ts:7849` stores all pairs.
- `src/app/map/LeadoLayerFactory.ts:516` maps every association into ArcLayer
  data.

Impact:

A campaign touching many pockets can produce a quadratic number of arcs, large
payloads, visual clutter, and expensive layer construction unless the worker
caps the fan-out before pair generation.

Recommended remediation:

Bound arcs by top K per campaign or global top K by weight. Drop weak edges and
emit counts for omitted edges. Precompute incrementally during ingest rather
than rebuilding on query, and cap the fan-out before pair generation.

Verification:

- Synthetic campaign with thousands of pockets.
- Assert arc count, worker time, payload size, and layer build time stay bounded.

Open lead:

Choose a UX cap that preserves strongest relationships without overwhelming the
map.

### MAP-AUDIT-009: MapLibre does not resize when the stage container changes

Severity: High

Reported by: 2D rendering lane

Evidence:

- `src/app/App.tsx:184` resizes stage layout through CSS vars.
- `src/app/styles/index.css:401` places the stage in a grid cell.
- `src/app/map/MapLibreCanvas.tsx:171` mounts MapLibre once.
- No `map.resize()` or container `ResizeObserver` path exists in
  `MapLibreCanvas`.

Impact:

Collapsing panels or changing drawers can leave MapLibre canvas dimensions and
deck overlay picking out of sync with the visible stage.

Recommended remediation:

Observe `containerRef.current` with `ResizeObserver` and call `map.resize()` on
content-box changes. Verify the deck overlay remains aligned after resize.

Verification:

- Resize/collapse side rails and bottom drawer.
- Assert MapLibre canvas dimensions match the container.
- Assert deck picks still land on visible markers.

### MAP-AUDIT-010: Record and windowed-density date windows use inconsistent date dimensions

Severity: Medium

Reported by: Heatmaps lane

Evidence:

- `src/app/worker/protocol.ts:1290` carries `property` for windowed density
  requests.
- `src/orchestration/windowedPocketsQuery.ts:47` reads the canonical date
  property from the query contract.
- `src/app/worker/protocol.ts:1381` types record LOD `dateWindow` with start/end
  only.
- `src/orchestration/worker.ts:7686` and `src/orchestration/worker.ts:7693`
  filter record LOD only by `occurredAtUtc`.
- `src/app/map/LeadoMap.tsx:293` omits date property from the record LOD cache
  key.

Impact:

Windowed density and record LOD can disagree when users select a date dimension
other than the worker's fixed record timestamp field.

Recommended remediation:

Add `property` to `ViewportRecordsQueryMsgType.dateWindow`, include it in UI
and worker cache keys, and keep the canonical UTC property in the query
contract before record LOD filtering.

Verification:

Extend existing e2e coverage with two date properties sharing the same start/end
but matching different records.

### MAP-AUDIT-011: Split heatmap layers normalize scale and poison independently

Severity: Medium

Reported by: Heatmaps lane

Evidence:

- `src/app/map/LeadoLayerFactory.ts:443` creates the scale `HeatmapLayer`.
- `src/app/map/LeadoLayerFactory.ts:454` creates the poison `HeatmapLayer`.
- No shared domain or intensity normalization is supplied.

Impact:

A tiny poison cluster can render as visually hot as a much larger scale cluster,
because each layer normalizes independently.

Recommended remediation:

Use a shared normalization domain for both heatmap layers, or explicitly
communicate in the legend that each tier heatmap is independently normalized.

Verification:

Fixture with one poison point and one hundred scale points. Assert rendered
alpha/intensity ordering matches intended semantics.

### MAP-AUDIT-012: Retired heatmap pre-bake path remains absent from production

Severity: Low/Medium

Reported by: Heatmaps lane

Evidence:

- `rg HeatmapBaker` reports no production caller in the current tree.
- `LeadoLayerFactory` constructs active `HeatmapLayer` instances directly.
- The retired pre-bake path no longer participates in the build or runtime path.

Impact:

The retired path is not part of the runtime. If revived, it can leak bitmap
resources, use wrong palette roles, and produce edge artifacts near longitude
boundaries.

Recommended remediation:

Keep the pre-bake path absent, or reintroduce it only through an explicit
texture lifecycle with current palette roles, antimeridian handling, and
measured validation.

Verification:

- Confirm `rg HeatmapBaker` reports no production caller.
- If reintroducing the path, extend the closest heatmap/geometry coverage for
  +/-180 and +/-90 edge pixels and resource cleanup on replacement.

### MAP-AUDIT-013: Geohash layer order lets fine badges cover coarse labels

Severity: Medium

Reported by: 2D rendering lane

Evidence:

- `src/app/map/LeadoLayerFactory.ts:788` returns `[ScatterplotLayer, TextLayer]`
  for each geohash level.
- `src/app/map/LeadoMap.tsx:639` appends coarse layers before fine layers.

Impact:

Fine fills can draw after coarse text, hiding coarse count labels when both LOD
levels are enabled.

Recommended remediation:

Split geohash fills and labels so all fills render before all labels, or define
an explicit order: coarse fill, fine fill, coarse label, fine label.

Verification:

Enable both coarse and fine cells over the same viewport and assert both count
labels remain visible.

### MAP-AUDIT-014: Critical pulse can be visually buried by later overlays

Severity: Medium

Reported by: 2D rendering lane

Evidence:

- `src/app/map/LeadoMap.tsx:639` orders overlays as
  `[recordLayer, densityLayer, pulseLayer, geohashCoarseLayers, geohashFineLayers]`.

Impact:

Opt-in geohash cells can draw over critical/high anomaly pulse rings, reducing
the visibility of an attention affordance.

Recommended remediation:

Render `pulseLayer` after geohash layers, or reserve a final attention overlay
slot for pulse and related alert affordances.

Verification:

Enable geohash LOD, trigger a high or critical anomaly pulse in the same area,
and visually or pixel-check that the pulse ring remains on top.

### MAP-AUDIT-015: Basemap relief insertion can throw if the remote style drops `park`

Severity: Medium

Reported by: 2D rendering lane

Evidence:

- `src/app/map/BasemapStyleTheme.ts:139` inserts relief before a hardcoded
  layer id, `park`.
- `src/app/map/MapLibreCanvas.tsx:33` fetches the OpenFreeMap style at runtime.

Impact:

If the remote style changes and no longer exposes `park`, theming can throw or
fail during style application.

Recommended remediation:

Check `map.getLayer('park')` before insertion and fall back to the first known
land/water layer or append safely.

Verification:

Unit-test `applyToMap` against a minimal mock style with `ne2_shaded` but no
`park` layer.

### MAP-AUDIT-016: Legend max height is based on viewport height instead of map stage bounds

Severity: Medium

Reported by: 2D rendering lane

Evidence:

- `src/app/map/MapLegend.tsx:346` measures `window.innerHeight`.
- `src/app/styles/index.css:392` makes the map stage one grid row while bottom
  gutter and drawer occupy later rows.

Impact:

The legend panel can receive a max height larger than the visible map stage and
be clipped without usable internal scrolling.

Recommended remediation:

Compute available height from the map or stage container rect rather than the
full window height.

Verification:

Open the bottom drawer, open the legend, and assert the panel bottom remains
inside the visible stage with scroll available.

### MAP-AUDIT-017: LOD thresholds have no hysteresis

Severity: Medium

Reported by: LOD/navigation lane

Evidence:

- `src/app/map/PocketGrouping.ts:49` defines hard precision breakpoints at zoom
  2 and 5.
- `src/app/map/PocketGrouping.ts:66` returns the current bucket directly from
  live zoom.
- `src/app/map/LeadoMap.tsx:209` consumes live zoom directly.
- `src/app/map/LeadoMap.tsx:43` defines record LOD threshold at zoom 8.
- `src/app/map/LeadoMap.tsx:261` clears record LOD directly below zoom 8.

Impact:

Small wheel or touch oscillations near zoom 2, 5, and 8 can repeatedly rebuild
groups, clear/fetch records, and flicker between LOD states.

Recommended remediation:

Keep a stateful LOD bucket with enter/exit bands, such as ungroup at 5.15 and
regroup at 4.85. Apply the same concept around record LOD threshold 8.

Verification:

Zoom sequences oscillating around 5 and 8 produce one bucket transition rather
than repeated group/clear/refetch churn.

### MAP-AUDIT-018: Controller and query viewport math use surrogate dimensions

Severity: Medium

Reported by: LOD/navigation lane

Evidence:

- `src/app/dpad/DeckMapController.ts:10` hardcodes `800x600`.
- `src/app/dpad/DeckMapController.ts:41` uses those dimensions for pan.
- `src/app/dpad/DeckMapController.ts:80` uses those dimensions for fit.
- `src/app/map/useGeohashLodLevel.ts:43` uses `window.innerWidth` and
  `window.innerHeight`.
- `src/app/map/LeadoMap.tsx:269` uses `window.innerWidth` and
  `window.innerHeight`.

Impact:

Pan, fit, record LOD, and geohash LOD can be wrong in split layouts, small
containers, wide monitors, drawers, and resizable stage states.

Recommended remediation:

Measure the actual stage/map container with `ResizeObserver` and inject
dimensions into controllers and bbox derivation.

Verification:

Pan/fit/query tests at small and wide container sizes produce correct center,
fit zoom, and visible pocket id sets.

### MAP-AUDIT-019: Camera commands can be dropped before a map controller is active

Severity: Medium

Reported by: LOD/navigation lane

Evidence:

- `src/app/stage/MainStage.tsx:58` handles camera commands only when nonce
  changes.
- `src/app/stage/MainStage.tsx:63` returns if `active()` is null.
- `src/app/stage/StageController.ts:3` is a mutable holder without a queue.
- `src/app/map/LeadoMap.tsx:740` registers the map/globe controller later.

Impact:

A camera command dispatched during map lazy load or a map/graph transition can
be ignored permanently.

Recommended remediation:

Queue the latest camera command until a controller registers, or make controller
availability reactive and replay the command once.

Verification:

Dispatch `CAMERA_CONTROL` during map lazy load or map/graph transition and
assert it executes once after registration.

### MAP-AUDIT-020: Animation uses React state as a per-frame render clock

Severity: Medium

Reported by: 3D/performance lane

Evidence:

- `src/app/map/usePlaybackController.ts:72` sets state every rAF during timeline
  playback.
- `src/app/map/LeadoMap.tsx:436` sets `currentTime` every rAF for trips.
- `src/app/map/LeadoMap.tsx:570` rebuilds dynamic layers each render.
- `src/app/map/LeadoMap.tsx:650` rebuilds the final layers array.
- `src/app/map/MapLibreCanvas.tsx:283` forwards each new array to
  `MapboxOverlay`.

Impact:

Playback can cause React and deck overlay churn every frame, including layer
array rebuilds and static layer update paths.

Recommended remediation:

Drive deck layer clock props through refs or direct deck updates where possible.
Memoize final layer arrays, and return stable empty dynamic layers when no
animation is active. The current path already removed the extra local map
clock, so the remaining work is to keep the dynamic layer array cheap and
stable.

Verification:

Use React Profiler and deck stats during timeline/trips playback. Static layers
do not update every frame.

Open lead:

Evaluate whether controlled `viewState` can be isolated from layer prop churn.

### MAP-AUDIT-021: Heatmap rendering is likely the largest GPU path

Severity: Medium

Reported by: 3D/performance lane

Evidence:

- `src/app/map/LeadoLayerFactory.ts:443` creates a `HeatmapLayer`.
- `src/app/map/LeadoLayerFactory.ts:446` allocates position arrays in accessors.

Impact:

Two live `HeatmapLayer` passes can dominate GPU frame time for large pocket
sets, particularly in 3D or high-DPR displays.

Recommended remediation:

Evaluate pre-aggregated geohash/grid density or a globe-safe baked texture path.
At minimum, add a large-data threshold that disables or coarsens heatmap in
3D. The current implementation already gates 3D coarsening behind a raw-pocket
threshold, so the remaining task is to keep that threshold measured and
documented.

Verification:

Measure deck GPU frame time with heatmap on/off across 10k+ pockets and 1.5 DPR.

Open lead:

Any future pre-bake path needs globe projection validation before adoption.

### MAP-AUDIT-022: Globe viewport queries use Mercator bbox assumptions

Severity: Medium

Reported by: 3D/performance lane

Evidence:

- `src/app/map/LeadoMap.tsx:269` uses `WebMercatorViewport.getBounds()`.
- `src/app/map/LeadoMap.tsx:283` filters records with simple lng/lat bounds.
- `src/app/map/useGeohashLodLevel.ts:43` repeats the Mercator bbox path.
- `src/app/map/LeadoMap.tsx:655` renders 3D with `_GlobeView`.

Impact:

Globe visible regions and Mercator bboxes are not equivalent. Near the
antimeridian, poles, or horizon, record and geohash LOD can include or exclude
the wrong data.

Recommended remediation:

Compute bounds from the actual deck viewport/canvas and handle antimeridian
wrapping explicitly.

Verification:

Playwright globe test centered near 179/-179 longitude with points on both
sides. Visible records and cells do not disappear.

Open lead:

Deck `_GlobeView` picking or frustum APIs may support a better visible-hemisphere
query.

### MAP-AUDIT-023: Globe fit is antimeridian-unsafe

Severity: Medium

Reported by: 3D/performance lane

Evidence:

- `src/app/dpad/MajorityFit.ts:59` computes longitude as a linear weighted mean.
- `src/app/dpad/DeckGlobeController.ts:91` consumes `MajorityFit` in `fit()`.
- `tests/e2e/majority-fit.test.ts:23` covers weighting and outliers, not
  179/-179 wrapping.

Impact:

Data clustered around the antimeridian can center near longitude 0 rather than
near +/-180.

Recommended remediation:

Use a circular longitude mean or spherical centroid for globe fit and center.

Verification:

Extend `majority-fit` coverage so points at 179 and -179 center near the
antimeridian, not 0.

Open lead:

The same correction may be needed in `DeckGlobeController.center()` at
`src/app/dpad/DeckGlobeController.ts:108`.

### MAP-AUDIT-024: Map caches are unbounded

Severity: Medium

Reported by: 3D/performance lane

Evidence:

- `src/app/map/LeadoMap.tsx:258` creates an unbounded viewport records cache.
- `src/app/map/useGeohashLodLevel.ts:31` creates an unbounded geohash hook
  cache.
- `src/orchestration/worker.ts:7632` has a worker viewport cache with TTL checked
  only on lookup.

Impact:

Long map sessions with many panned quantized viewports can retain stale entries
and grow heap usage. Cache keys containing full pocket id sets may dominate
memory.

Recommended remediation:

Add LRU or size limits and periodic TTL pruning. Expose cache hit, miss, and
eviction counters for profiling.

Verification:

Pan across many quantized viewports and compare heap snapshots before and after
the cache bounds are introduced.

### MAP-AUDIT-025: Earth hue rotation adds full-fragment shader cost

Severity: Low/Medium

Reported by: 3D/performance lane

Evidence:

- `src/app/map/EarthHueRotateExtension.ts:54` injects RGB/HSL conversion code.
- `src/app/map/EarthHueRotateExtension.ts:108` applies the conversion to every
  bitmap fragment.
- `src/app/map/LeadoLayerFactory.ts:327` installs the extension on the globe
  basemap.

Impact:

Globe rotation pays a per-fragment color conversion cost for the Earth texture.
The cost may be acceptable, but it is unmeasured.

Recommended remediation:

Benchmark current shader tint against a pre-tinted bitmap on palette changes or
a cheaper color-matrix approximation.

Verification:

Compare GPU frame time during globe rotation with shader tint and pre-tinted
bitmap.

Open lead:

Visual parity with MapLibre hue rotation may justify keeping the shader if
measured cost is small.

### MAP-AUDIT-026: Real deck/globe render and performance budget tests are missing

Severity: Medium

Reported by: 2D rendering lane, 3D/performance lane

Evidence:

- `tests/e2e/browser-functional-smoke.test.ts` exercises the app shell and map
  surface without splitting behavior into one-off finding tests.
- `tests/e2e/map-render-e2e.test.ts:22` explicitly avoids deck.gl
  instantiation.
- `tests/e2e/majority-fit.test.ts:5` avoids importing `DeckGlobeController` and
  deck.
- `tests/e2e/geohash-lod-query.test.ts:2` uses a stub store.
- `tests/e2e/map-lod-e2e.test.ts` carries a measured perf budget artifact for
  query fan-out and viewport-scoped record retrieval.
- Existing reducer tests cover layer visibility, but not runtime layer
  composition or MapLibre/deck synchronization.
- `package.json` has no browser/screenshot test harness for this map surface.

Impact:

Core rendering failures can pass unit/e2e tests because the tests avoid the real
deck, globe, MapLibre, and canvas paths.

Recommended remediation:

Extend browser-level validation coverage for 3D globe, antimeridian behavior,
heatmap toggles, selection highlight, geohash labels, pulse layering, and layer
presence. Add performance instrumentation for worker query durations, payload
sizes, layer rebuild counts, cache behavior, and frame time by extending the
existing harnesses instead of creating one-off validation files.

Verification:

Keep pure tests in CI. Extend the existing e2e/browser/perf harnesses with
seeded large fixtures and explicit budgets for frame time and payload size. Do
not add isolated test files per finding; only add a new harness when an
existing one cannot express the contract cleanly.

Open lead:

Decide budget thresholds before enforcing performance gates.

## Additional Open Leads

- Current tests cover pure grouping and quantization, plus the shared browser
  smoke and map-lod perf paths, but not `useGeohashLodLevel`, antimeridian /
  world-copy behavior, async LOD race handling, deck layer composition, or
  globe rendering.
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
