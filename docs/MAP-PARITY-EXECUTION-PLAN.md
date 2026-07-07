# Leadography Map Parity Execution Plan

This document coordinates the active work for map rendering, 2D/3D parity,
accuracy, drilldown synchronization, performance, and Myrm integration. It is a
work-order plan that sits beside [MAP-RENDERING-AUDIT](./MAP-RENDERING-AUDIT.md),
[DRILLDOWN](./DRILLDOWN.md), [FRONTEND](./FRONTEND.md), and
[MYRM-DESIGN](./MYRM-DESIGN.md).

The audit remains the issue ledger. This document explains the architecture and
sequencing required to close the ledger without losing the original 3D globe
optimization and parity goals.

History is preserved in git, not in runtime code, comments, protocol shims, test
names, or present-state implementation docs. Breaking changes are allowed when
they are the cleanest route to the target architecture. Tests, types, worker
protocols, and query contracts are negotiable planning surfaces until the new
contract is accepted.

## Source Context

The active mandate comes from the map investigation that covers heatmaps, map
rendering, LOD zoom, layering, and performance for both 2D and 3D maps. The
investigation split into four read-only lanes:

- Heatmaps and data aggregation.
- 2D map rendering and layer composition.
- LOD zoom and navigation.
- 3D map rendering and performance.

The unresolved 3D globe goals are part of the same map remediation scope, not a
separate future feature. The 3D map must reach behavioral parity with 2D for
shared data scope, drilldown semantics, selection, filtering, layer meaning,
accuracy, and browser validation. It may use mode-specific rendering and
geometry, but it must not implement a separate product contract.

The recovered transcript locations are local development artifacts:

- Root investigation:
  `/Users/studs/.codex/sessions/2026/07/06/rollout-2026-07-06T21-08-31-019f3a1e-98a5-7390-9476-96ae21e2a1ea.jsonl`
- Heatmap lane:
  `/Users/studs/.codex/sessions/2026/07/06/rollout-2026-07-06T21-12-01-019f3a21-ceb7-7853-acb3-3e13237c55bf.jsonl`
- 2D rendering lane:
  `/Users/studs/.codex/sessions/2026/07/06/rollout-2026-07-06T21-12-02-019f3a21-cf20-7900-b8cc-e65dee078ebc.jsonl`
- LOD/navigation lane:
  `/Users/studs/.codex/sessions/2026/07/06/rollout-2026-07-06T21-12-02-019f3a21-d010-7af3-903e-0ec12e2c87d8.jsonl`
- 3D/performance lane:
  `/Users/studs/.codex/sessions/2026/07/06/rollout-2026-07-06T21-12-02-019f3a21-d0bb-7b23-826b-7eaf1a40c7b1.jsonl`

## Target Outcome

The map is a projection over canonical worker-owned data and FSM-owned app
state. It is not a local state silo.

Required outcome:

- 2D, 3D, and graph modes consume the same scoped data contract.
- Map clicks, chart clicks, graph selections, Drilldown controls, and Myrm
  commands all change shared state through FSM events.
- 3D globe visibility, fit, pan, picking, and antimeridian behavior are
  geometry-correct rather than Mercator approximations.
- Heatmaps represent raw tier density, not grouped marker artifacts.
- LOD and record queries are keyed by dataset generation, viewport geometry,
  date window, filter signature, and mode.
- Worker responses are applied only when their echoed query context still
  matches the active render context.
- Browser validation instantiates the real map stack and proves 2D/3D behavior,
  not just pure layer factories.
- Performance claims include measured local artifacts for large fixtures.

## Non-Negotiable Rules

- Normalize dates, numbers, booleans, enums, geo fields, and vendor fields at
  ingest through adapter/json-tology decode contracts. Consumers after ingest
  read canonical types and never repair raw vendor shapes.
- Use exact known intake contracts. Select normalizers by detected adapter and
  field schema. Use dispatch maps and prioritized parser loops where unknown
  or mixed streams require fallback.
- Do not instantiate `Date` objects in hot date parsing paths. Canonical date
  normalization uses string checks and arithmetic at ingest.
- Do not preserve old runtime behavior through compatibility branches. Remove
  obsolete protocol fields, tests, and types when the accepted contract replaces
  them.
- Do not add one test file per audit finding. Improve existing end-to-end,
  browser, and perf harnesses first. Add a new harness only when the behavior
  cannot fit an existing one cleanly.
- Do not use `SharedArrayBuffer` until profiling proves transfer/copy overhead
  is the limiting factor after worker-side indexes and transferable typed arrays
  exist. If a SAB path lands, it requires COOP/COEP deployment validation,
  `crossOriginIsolated` checks, double-buffer generation guards, and an explicit
  non-SAB fallback.
- Do not apply map query results without a current-context guard.
- Do not use `window.innerWidth` or `window.innerHeight` for map query geometry.
- Do not let 3D maintain separate drilldown, filter, or selection semantics.
- Do not work from `main`, `develop`, or an implicit dirty branch. Start from
  current `develop` and create an explicit feature branch for this remediation.
- Do not close a phase without validation, code-memory re-scan, documentation
  alignment, and a phase commit.

## Delivery Workflow

This remediation runs on an explicit feature branch created from current
`develop`. Work does not begin from `main`, from `develop`, from a stale local
branch, or from an unnamed dirty branch.

Required branch flow:

```bash
git fetch
git checkout develop
git merge --ff-only origin/develop
git checkout -b feature/map-parity-remediation
```

Use the project branch name that matches the active ticket or release train when
one exists, but keep the rule: branch from current `develop`, not from stale
local state.

Every phase uses this mandatory gate. Do not reorder, skip, defer, or soften
these steps for speed:

1. Start on the explicit feature branch created from current `develop`.
2. Re-scan the branch with codebase-memory MCP before production exploration.
3. Use code-graph tools first for code discovery: `search_graph`, `trace_path`,
   `get_code_snippet`, `query_graph`, and `get_architecture`.
4. Assign agent lanes only after shared contracts, owned files, validation
   commands, and FSM constraints are written down.
5. Keep the coordinator on code-graph verification while agents work so call
   chains, reducers, selectors, worker boundaries, and render consumers are
   checked against the intended architecture.
6. Implement the phase without weakening types, reducers, worker protocols,
   browser gates, perf gates, or user-facing functionality.
7. Re-scan with codebase-memory MCP after the phase implementation lands and
   before declaring the phase implementation complete.
8. Run the phase validation commands and any affected browser/perf gates.
9. Align current-state docs with the accepted phase state.
10. Commit the completed phase before starting the next phase.

If codebase-memory MCP is unavailable, the phase records the tool failure, uses
local structural artifacts only as a fallback, and keeps the re-scan as a phase
blocker until the graph can be refreshed. A phase is not complete when the graph
is stale, validation is red, or documentation does not match the accepted
contract.

Phase closure means the branch contains a durable integration checkpoint:
validated code, accepted contract changes, aligned present-state documentation,
a current code-memory graph, and a git commit. Work does not continue into the
next phase on uncommitted phase output or a stale graph. Git preserves the
historical sequence between phase checkpoints; runtime code, comments, and
current-state documents describe only the accepted present architecture.

Each phase is a closed delivery unit:

- Start the phase by re-scanning the codebase with codebase-memory MCP or by
  re-indexing first when the graph is stale.
- Use the code graph for exploration before editing production files:
  `search_graph`, `trace_path`, `get_code_snippet`, `query_graph`, and
  `get_architecture` are the primary navigation tools.
- Use shell search and direct reads for docs, configs, generated artifacts, and
  cases where the code graph does not have coverage.
- Keep agents on explicit ownership lanes. Each worker receives owned files,
  shared contracts, validation commands, and the rule that FSM behavior and
  existing functionality must be preserved unless the phase contract changes it.
- While agents work, the coordinator uses code-graph queries to verify call
  chains, cross-module effects, and contract consumers before accepting reports.
- Agents use the code graph for their owned lanes before touching files, and
  their reports cite the discovered symbols, call chains, reducers, selectors,
  worker boundaries, and render consumers that prove the lane is complete.
- Re-run code-memory indexing or re-scan after implementation so the graph
  reflects the accepted phase state.
- Run the phase validation commands before commit.
- Update present-state docs that changed because of the phase.
- Commit the phase before starting the next phase.

Commit boundaries are mandatory because phase completion is an integration
checkpoint. A phase commit should contain the working code, contract changes,
validation updates, and current documentation for that phase. Do not defer
cleanup or doc reconciliation into the next phase when it belongs to the current
phase.

Agent coordination rules:

- Optimize for delivery by sequencing substrate before leaves, finishing one
  valid phase before opening the next, and keeping parallel lanes disjoint.
- Optimize for correctness and throughput together: use exact contracts,
  dispatch maps, streaming adapter state, worker-side indexes, and measured
  browser/perf evidence instead of speculative compatibility branches.
- Do not use shortcuts that weaken TypeScript, reducers, phase gates, tests, or
  runtime contracts.
- Do not bypass the FSM to make a UI behavior work quickly.
- Do not replace shared state with component-local state for data lifecycle,
  selection, filtering, map mode, Drilldown scope, or Myrm command effects.
- Preserve current user-facing functionality unless the accepted phase contract
  intentionally changes it.
- Breaking contract changes are valid when they simplify the architecture and
  remove obsolete runtime paths. Reconcile tests, types, schemas, worker
  protocols, and docs to the accepted contract in the same phase.
- Reconcile every branch-only or agent-produced delta by value. Do not blindly
  accept ours/theirs during merges and do not abandon useful work.
- Respect the app FSM as the source of truth for data lifecycle, map mode,
  Drilldown scope, selection, filtering, worker query identity, and Myrm command
  effects.
- Prefer direct contract changes over compatibility shims when a breaking change
  is the clean route to the accepted architecture.

## Shared Contracts

The map runtime needs one render context and one query context. These contracts
are implementation targets; names may change if the accepted type remains strict
and direct.

```ts
type MapDateWindowContract = {
  readonly property: string | null;
  readonly start: number | null;
  readonly end: number | null;
  readonly key: string;
};

type MapViewportGeometryContract = {
  readonly height: number;
  readonly key: string;
  readonly latMax: number;
  readonly latMin: number;
  readonly lngIntervals: readonly {
    readonly minLng: number;
    readonly maxLng: number;
  }[];
  readonly mode: '2d' | '3d';
  readonly normalizedCenterLng: number;
  readonly strategy: 'mercator-bbox' | 'globe-visible-region';
  readonly width: number;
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

The active implementation must align all map-related requests to these concepts:

- `datasetGeneration` comes from the FSM and increments only when usable data
  changes.
- `dateWindowKey` includes the canonical date property, start, and end.
- `filterKey` is a stable sorted signature of the effective shared filter,
  tier filter, and drilldown scope.
- `viewportKey` is derived from measured stage dimensions and normalized
  longitude intervals.
- `mapMode` is part of identity because 2D and 3D use different visible-region
  derivation.
- `requestSeq` prevents late results from winning over current state.

## Execution Order

Do not remediate leaf symptoms before the substrate exists. The phases below are
ordered so every later phase consumes a stable contract from earlier phases.
At the end of every phase, run the relevant validation, refresh the code-memory
graph, update affected current-state docs, and commit the phase on the feature
branch before opening the next phase.

### Phase 0: Baseline and Coverage Inventory

Identify the current state of typecheck, tests, browser validation, and perf
coverage. Map existing harnesses to the behaviors they can cover:
`map-render-e2e`, `map-lod-e2e`, `geohash-lod-query`, `bbox-quantizer`,
`majority-fit`, `shared-data-filter`, `windowed-pockets-query`, and browser
functional smoke coverage.

Acceptance:

- Current pass/fail state is known.
- Existing harnesses are assigned before any new harness is created.
- Missing browser/perf coverage is documented as one shared validation gap.
- Code-memory MCP has a current index for the branch, or the phase records the
  explicit indexing blocker before any implementation work starts.

### Phase 1: Ingest and Canonical Field Contracts

Make ingest the only place where raw vendor fields become canonical values.
Adapter identification selects a vendor normalizer directly. Unknown or mixed
streams use a prioritized fallback loop whose order adapts at the stream level,
not by globally replacing the parser for all future data.

Relevant work:

- Adapter dispatch maps for known intake shapes.
- Schema-shape vector comparison only where it is faster than exact keyed
  dispatch. Exact contracts win when the adapter is known.
- Field-level dispatch maps for dates, enums, booleans, numbers, geo fields, and
  identifiers.
- Date parsing through string manipulation and arithmetic, not `Date` objects.
- jsontology/json-tology decode/encode contracts as the boundary for canonical
  records.

Current implementation:

- `AdapterRegistry.createClassifier()` provides a per-stream classifier for
  load-phase services. It computes a required-field bit vector from the intake
  row shape, resolves candidate adapters through cached candidate bitsets, and
  accepts only rows whose required contract fields are strings.
- Confirmed single-adapter hits update the stream-local preference loop through
  a ring-buffer score. Ambiguous and unknown rows fall through without changing
  the preferred adapter order.
- Exact intake contracts use `AdapterRegistry.byId()` and direct adapter
  `decode()` when the upstream source already provides the adapter id. Shape
  vectors are used for unknown or mixed streams.
- `CanonicalFieldParser.scalarNormalizers` and
  `CanonicalFieldParser.timestampNormalizers` are module-scope dispatch maps.
  Boolean, enum/status, device, date, number, amount, currency, coordinate, and
  nullable-string normalizers resolve through keyed normalizer functions rather
  than consumer-side repair.
- `scripts/map-parity-normalization-benchmark.ts` measures real adapter intake
  shapes. A 240,000-row run reports exact known-adapter map dispatch at 6.329
  ms, shape-vector classification at 32.195 ms, stream-prioritized
  shape-vector classification at 27.760 ms, all-adapter schema validation at
  1496.540 ms, exact known-adapter decode at 50.017 ms, and
  stream-classify-then-decode at 73.029 ms.

Acceptance:

- Render/query code does not parse or repair raw dates.
- Canonical record types expose normalized fields to map, Drilldown, graph, and
  Myrm consumers.
- Benchmarks justify any vectorized shape comparison used in hot ingest paths.
- Code-memory has been re-scanned after contract changes and the phase commit
  records the accepted ingest boundary.

### Phase 2: FSM Render Context

Add or verify the FSM-owned data generation and map render context. Component
local heuristics such as pocket count, stage transition timing, or cache misses
do not define data freshness.

Relevant work:

- `AppStateType` owns `datasetGeneration`.
- Reducers increment generation on data-changing events.
- `DrilldownScope` remains the source of shared scope and date-window config.
- Map render state derives from FSM selectors and measured stage geometry.
- Myrm commands dispatch the same FSM events as visual controls.

Acceptance:

- Every map query key includes generation, date, filter, viewport, and mode.
- Query-result reducers and effects reject stale context.
- Clear, reload, cap changes, ingest deltas, and drilldown resets cannot leave
  stale map overlays visible.
- FSM transitions remain the only path for app data lifecycle, selection,
  filtering, map mode, Drilldown scope, and Myrm command effects.

### Phase 3: Viewport Geometry and 2D/3D Parity

Make viewport geometry a shared contract with mode-specific derivation. 2D uses
Mercator/world-copy semantics. 3D uses globe visible-region semantics.

Relevant work:

- Measure the actual map stage before deriving view bounds.
- Normalize and split longitude intervals before filtering or cache-key
  construction.
- Replace remaining surrogate dimensions.
- Make globe fit and center operations antimeridian-safe.
- Make globe pan/zoom behavior viewport-aware.
- Preserve mode-specific renderers while sharing data and selection semantics.

Acceptance:

- 2D repeated-world views and 3D antimeridian views return correct visible
  pockets.
- 179/-179 clusters fit and center correctly.
- 3D pan, fit, and picking are tested in a real browser harness.
- Geometry tests prove wrapped intervals and measured dimensions.
- Code-graph traces confirm controllers, viewport queries, layer picking, and
  Drilldown event paths consume the same geometry contract.

### Phase 4: Async Query and Cache Correctness

All map queries must be context-keyed, bounded, and reject stale responses.

Relevant work:

- Geohash LOD cache keys include the shared query context.
- Viewport record requests include echoed query context and effect-local
  cancellation.
- Windowed density requests include the same date-window identity as record LOD.
- Cache sizes are bounded or TTL-bounded with generation-aware keys.
- LOD hysteresis prevents zoom-boundary thrash.

Acceptance:

- Late geohash, viewport-record, and windowed-density responses do not apply.
- Cache eviction cannot preserve stale data under a current key.
- Zoom oscillation around LOD thresholds is stable.
- Code-memory re-scan confirms all map worker response consumers use the echoed
  query context.

### Phase 5: Worker Spatial Indexes and Scale

Move high-cardinality map work into worker-owned indexes that are built from
canonical fold state. Rendering effects should not force full graph scans.

Relevant work:

- Generation-keyed geohash indexes by precision.
- Spatial or pocket indexes for viewport records.
- Bounded campaign arc/top-K generation with omitted counts.
- Query metrics for duration, payload size, cache size, and result counts.
- Transferable typed-array payloads where they beat object payloads.

Acceptance:

- Geohash LOD and viewport records do not scan the full graph per viewport
  request.
- Query time scales with returned cells/records or bounded index lookup cost.
- Large fixtures cover 10k, 100k, and 1M row behavior in the shared perf
  harness.
- Worker index ownership and call chains are verified with code-graph traces
  before the phase commit.

### Phase 6: Rendering Semantics and Layer Order

Make the visual layer stack deterministic and semantically correct.

Relevant work:

- Heatmap input uses raw tier-preserving pockets, not grouped marker output.
- Marker LOD grouping affects marker nodes only.
- Heatmap normalization is shared across scale/poison layers or explicitly
  represented in the legend.
- Geohash fills render before all geohash labels.
- Pulse rings and selection affordances occupy final attention slots.
- 2D MapLibre basemap insertion is defensive.
- 3D basemap and country hit areas preserve drilldown click behavior.

Acceptance:

- Mixed scale/poison pockets preserve both heatmap densities at low zoom.
- Coarse labels remain visible when fine geohash fills are present.
- Critical pulse and selection highlights render above density and LOD layers.
- Country clicks in 2D and 3D dispatch the same drilldown event and produce the
  same scoped state.
- Code-graph traces confirm rendering changes do not introduce a second
  filtering, selection, or Drilldown path.

### Phase 7: Animation and GPU Performance

Optimize after correctness. Animation should not make React re-render every
frame when deck or refs can own presentation clocks.

Relevant work:

- Keep static layer arrays stable.
- Keep playback and trips clocks render-local unless state must cross panels.
- Measure heatmap on/off cost by mode, data size, and device pixel ratio.
- Measure Earth tint shader versus pre-tinted bitmap or cheaper color strategy.
- Define measured 3D coarsening thresholds.
- Keep `docs/perf/MAP-PARITY-012-render-performance.json` current with
  `npm run bench:map-render-performance`.

Acceptance:

- Perf artifacts show frame time, layer rebuild count, query duration, payload
  size, and cache size.
- 3D globe remains interactive with seeded large fixtures.
- Any heatmap or shader threshold is tied to measured behavior.
- Performance changes preserve the FSM boundary: animation clocks may be
  render-local, but stateful app transitions remain reducer-driven.

### Phase 8: Browser Acceptance and Documentation Closure

Browser acceptance proves the app as an integrated operator surface.

Relevant work:

- Browser harness runs against the production build or dev server.
- Harness covers desktop, narrow desktop, tablet, and mobile widths.
- Real MapLibre/deck/globe rendering is instantiated.
- Console warnings are classified.
- Documentation reflects the accepted architecture in present tense.

Acceptance:

- 2D, 3D, and graph mode transitions preserve scope and selection.
- Browser coverage verifies resize, antimeridian, heatmap toggles, geohash
  labels, pulse order, selection highlight, picking, side rails, bottom drawer,
  Drilldown controls, Myrm chat submit/response completion, theme changes, and reload
  hydration.
- README, FRONTEND, DRILLDOWN, ARCHITECTURE, MYRM-DESIGN, and
  MAP-RENDERING-AUDIT agree with the implemented contracts.
- Final code-memory re-scan matches the completed feature branch before release
  merge preparation.

## 2D and 3D Parity Contract

Parity does not mean identical rendering technology. It means identical product
semantics over shared state.

| Capability | 2D contract | 3D contract | Shared requirement |
| --- | --- | --- | --- |
| Data scope | MapLibre/deck overlays read scoped pockets | Globe/deck overlays read scoped pockets | Scope comes from Drilldown/FSM selectors |
| View geometry | Mercator bounds with repeated-world handling | Globe visible region with antimeridian handling | Geometry emits normalized intervals and a stable key |
| Selection | Clicked pocket/country dispatches FSM events | Clicked pocket/country dispatches FSM events | No direct component-side state mutation |
| Drilldown | Map clicks update shared drilldown | Globe clicks update shared drilldown | Same event, same payload, same reducer path |
| Heatmap | Raw tier-preserving density | Raw tier-preserving density, optionally coarsened after semantics | Heatmap input is not marker LOD output |
| LOD | Context-keyed geohash and record queries | Context-keyed geohash and record queries | Worker responses echo context |
| Labels | Geohash fills before labels | Same semantic order where labels exist | Attention overlays render last |
| Navigation | Measured viewport pan/fit | Measured viewport-aware globe pan/fit | Camera commands queue/replay through stage controller |
| Validation | Browser MapLibre/deck checks | Browser globe/deck checks | One browser acceptance gate covers both |

## Accuracy Contract

Accuracy is a data contract and a rendering contract.

Data accuracy:

- Canonical dates are epoch-millisecond fields created at ingest
  (`occurredAtEpochMs`, `approvedAtEpochMs`, `rejectedAtEpochMs`). Raw ISO
  date strings are display/provenance values, not filter inputs.
- Canonical coordinates carry provenance: provided, derived, or inferred.
- Inferred geo renders with lower precision and lower visual certainty.
- Date-window filtering uses the selected canonical epoch-ms date property
  across Drilldown, map density, record LOD, graph, and Myrm commands.
- Local-time filters use enriched local-hour fields, not UI-time conversions.
- Shared filters are deterministic and stable across map, graph, charts,
  tables, Drilldown, and Myrm.

Rendering accuracy:

- 2D world copies and 3D antimeridian views use normalized longitude intervals.
- Globe visible-region queries do not pretend `_GlobeView` is Mercator.
- Heatmap color and density correspond to raw tier membership.
- Geohash and record LOD are display optimizations, not data semantics.
- Selection highlights reflect the active FSM selection, not local hover state.

## Drilldown Integration

Drilldown is the shared control plane. The map consumes Drilldown scope and can
emit Drilldown-changing events, but it does not own a separate filter system.

Map responsibilities:

- Render the active Drilldown scope.
- Emit pocket, country, geohash, record, and layer-selection events through the
  FSM.
- Reflect shared filters, tier toggles, exact-value filters, date windows, and
  reset state.
- Clear render-only overlays when the shared scope no longer supports them.

Drilldown responsibilities:

- Own grouping, exact-value filters, date-window config, and shared data scope.
- Provide stable signatures for map query keys.
- Expose selected records and grouped results through worker query contracts.
- Coordinate with charts, graph, tables, exports, and Myrm through the same
  state contract.

Acceptance:

- Clicking a country or pocket in either map mode produces the same Drilldown
  scope.
- Resetting Drilldown clears map scope overlays only after the reset query state
  is current.
- Chart selection, graph selection, Myrm `open-drilldown`, and map selection all
  converge to one scoped report.

## Myrm Integration

Myrm is an operator interface over deterministic state and worker evidence. It
does not become a second control plane for maps.

Myrm query responsibilities:

- Read map, Drilldown, graph, and worker evidence through registered
  capabilities.
- Report current map mode, renderer readiness, selected pocket, active
  Drilldown scope, grouping, visible map layers, trip visibility, geohash LOD
  overlays, scoped pocket counts, scoped lead counts, tier counts, and the
  highest-scoring scoped pockets.
- Use deterministic fallbacks when no LLM is available.
- Never infer map truth from prose or stale chat history.

Myrm command responsibilities:

- Dispatch the same FSM events as visual controls.
- Open Drilldown, graph, map mode, panels, and experiments through existing
  command routes.
- Route map and Drilldown commands through `MyrmActions.toEvents` and
  `MyrmCapabilityExecutor` only; commands do not mutate map components,
  panels, worker state, or Drilldown state directly.
- Explain pockets and map findings from current worker evidence.
- Refuse destructive or unsupported operations unless the existing UI exposes
  that exact operation.

Map/Myrm integration tasks:

- Keep `map-diagnostics` as deterministic capability output backed by
  `MyrmState`, `MyrmCapabilityExecutor`, `MyrmIntentRouter`, and the Myrm
  capability registry. It is read-only and emits no FSM events.
- Extend map diagnostics with viewport key, dataset generation, filter key,
  pending query state, and latest warning budget when those state selectors
  are formalized for all render modes.
- Add Myrm explanations for map selection and map accuracy caveats using
  provenance and current scope.
- Keep Myrm `open-drilldown`, `show-insight`, `show-search`,
  `run-experiment`, timeline, trips, layer, LOD, tier, mode, selection, and map
  navigation commands on existing FSM events only.
- Ensure Myrm responses after reload or clear cannot reference stale map data.

Acceptance:

- Myrm can explain what the operator is seeing on 2D and 3D maps using current
  evidence.
- Myrm can navigate to map/drilldown contexts without direct component mutation.
- Myrm degrades to deterministic map and Drilldown summaries with no LLM.

## SharedArrayBuffer Position

The current architecture uses Web Workers, structured clone, transferables,
worker-owned indexes, and FSM-owned context. That is the correct first path.

`SharedArrayBuffer` is only justified when measurements show buffer copy or
transfer coordination is the bottleneck after these steps are complete:

- Worker-side spatial/geohash indexes exist.
- Hot payloads use compact typed arrays where useful.
- Query results are capped and context-keyed.
- Large fixture perf reports isolate transfer time from query time and render
  time.

Potential SAB benefit:

- Zero-copy shared spatial indexes between worker and renderer-side query
  adapters.
- Double-buffered viewport result pages keyed by dataset generation.
- Shared counters for perf telemetry without message churn.

SAB cost:

- Static deployment must serve COOP/COEP headers.
- Third-party assets and workers must remain cross-origin isolated compatible.
- Browser fallback behavior must remain correct when SAB is unavailable.
- The app must prevent readers from observing mixed-generation buffers.

Decision:

- Do not build SAB first.
- Build worker indexes and transferables first.
- Profile large fixtures.
- Add SAB only if it beats the indexed transferable path by a meaningful margin
  in the browser acceptance/perf harness.

## Ownership Matrix

| Lane | Owns | Coordinates with |
| --- | --- | --- |
| Ingest contracts | Adapter detection, field normalizers, json-tology transforms, canonical record schemas | Drilldown, map, Myrm consumers |
| FSM/context | `AppStateType`, reducers, phase gates, render/query context selectors | All map and Myrm lanes |
| Geometry/controllers | viewport geometry, MapLibre resize, globe pan/fit, antimeridian math, stage controller replay | Query/cache, rendering, browser validation |
| Query/cache | geohash LOD hook, viewport-record effects, windowed density hooks, worker query client, protocol echo guards | FSM/context and worker indexes |
| Worker indexes | geohash/spatial indexes, viewport record lookup, arc bounds, query metrics | Query/cache and perf validation |
| Rendering | layer source separation, heatmap semantics, overlay order, basemap defense, legends | Geometry, Drilldown, browser validation |
| Drilldown | shared scope, date windows, grouping, exact-value filters, scoped exports | Map, graph, charts, Myrm |
| Myrm | capability outputs, command routing, deterministic map summaries, stale-chat guards | FSM/context, Drilldown, worker evidence |
| Validation | existing e2e expansion, browser acceptance, perf artifacts, warning budget | Every production lane |
| Docs | present-state docs and accepted commands | Every lane at phase close |

## Validation Strategy

Use layered validation rather than test sprawl.

Pure/e2e validation proves:

- Reducer events and phase gates.
- Canonical contracts.
- Query key identity.
- Wrapped longitude intervals.
- Antimeridian fit math.
- Late response rejection.
- Drilldown scope convergence.
- Myrm command routing.

Browser validation proves:

- Real MapLibre/deck/globe initialization.
- Resize and picking alignment.
- 2D/3D/graph mode continuity.
- Layer order and selection visibility.
- Heatmap toggles and density meaning.
- Side rail, bottom drawer, theme, reload, and Myrm behavior.
- Runtime console cleanliness.

Perf validation proves:

- Query duration.
- Payload size.
- Cache size.
- Layer rebuild count.
- Frame time.
- Heatmap and Earth shader cost.
- 10k, 100k, and 1M fixture behavior.

MAP-PARITY-010 and MAP-PARITY-011 use this targeted development runner for the
worker-side geohash, viewport-record, and campaign-arc index paths:

```bash
npm run test:map-parity-010
```

MAP-PARITY-013 uses this focused browser runner for production 2D/3D renderer
instantiation, heatmap toggle persistence, graph transition control visibility,
data-backed desktop layer diagnostics, and renderer-ready budgets:

```bash
npm run test:browser-map
```

MAP-PARITY-014 uses this focused Myrm diagnostics runner:

```bash
npm run test:map-parity-014
```

MAP-PARITY-015 uses this focused Myrm command-routing runner:

```bash
npm run test:map-parity-015
```

Targeted development phases run the focused command that owns the changed
surface first. Release validation uses the full command sequence:

```bash
npm run typecheck:app
npm run typecheck
npm run typecheck:tests
npm run test
npm run build
```

The focused browser command covers real 2D MapLibre/deck and 3D deck globe
renderer instantiation, heatmap toggle persistence, graph transition control
visibility, data-backed desktop layer diagnostics, antimeridian split-interval
behavior, layer-signature churn, visible-pocket record-query scoping, and
renderer-ready budgets across desktop, narrow desktop, tablet, and mobile
viewports. Broader browser/perf coverage remains scoped to the validation
phases that exercise hard frame-budget behavior.

## Browser Performance Measurement Contract

The map surface owns the frame-budget diagnostic substrate. When
`window.__leadographyMapPerfDiagnosticsEnabled === true` or
`?mapPerfDiagnostics=1` is present, `LeadoMap` samples frame cadence after the
FSM reaches `ready` and after each renderer/layer-signature transition. The
diagnostic is exposed on `[data-map-surface="leadography-map"]` as the current
mode, sequence, sample count, p95, max, average, timeout state, and frame budget
counter. Normal runtime does not run the diagnostic loop unless one of those
explicit enablement paths is active.

The focused frame-budget browser gate uses the existing targeted browser
runner as an artifact collector. It enables the production diagnostic substrate,
loads real demo data, exercises 2D MapLibre/deck and 3D deck globe paths, waits
for app-owned diagnostic samples, and enforces the declared per-mode p95
budgets from the map surface. The gate does not create a parallel measurement
model outside the app.

External measurement can strengthen this contract without changing the product
architecture:

- Provide direct Chrome DevTools Protocol access so the same phase can capture
  `devtools.timeline`, `blink.user_timing`, raster/composite, and FPS traces
  around the app-owned diagnostic windows.
- Provide a persistent headed Chrome profile when visual compositor behavior,
  GPU selection, or display scaling must match an operator workstation.
- Provide explicit p95, max-frame, and trace-event budgets for target hardware
  classes. The app diagnostic remains the primary contract; CDP traces provide
  attribution when a budget fails.

## Accepted Targeted Gates

| ID | Accepted evidence | Command or artifact |
| --- | --- | --- |
| MAP-PARITY-010 | Worker-side geohash, viewport-record, windowed-density, and map query budgets use indexed canonical data and context-aware geometry. | `npm run test:map-parity-010` |
| MAP-PARITY-011 | Campaign association arcs are bounded with honest omitted-candidate counts instead of fabricated proximity fallbacks. | `npm run test:map-parity-010` |
| MAP-PARITY-012 | 3D heatmap coarsening thresholds and Earth shader strategy are measured in the render-performance artifact. | `npm run bench:map-render-performance`; `docs/perf/MAP-PARITY-012-render-performance.json` |
| MAP-PARITY-013 | The production browser gate instantiates real 2D MapLibre/deck and 3D deck globe renderers, enforces renderer-ready budgets, verifies heatmap toggle persistence, verifies graph transition control visibility, records data-backed desktop layer diagnostics across 2D and 3D, and records operator-surface coverage for side rails, bottom drawer tabs, Myrm chat submit/response completion, theme changes, and cross-surface focus behavior. | `npm run test:browser-map`; `docs/perf/MAP-PARITY-013-browser-acceptance.json` |
| MAP-PARITY-013T | The focused production browser map gate loads data, enables coarse and fine geohash overlays, verifies 2D and 3D cell counts plus fill/label layer ordering, proves a real 2D pocket pick updates FSM selection and installs the selection highlight, verifies 2D antimeridian split intervals through D-pad panning, records layer-signature churn, verifies visible-pocket-scoped `records:viewport` request issuance and cache bounds, enforces the browser payload budget, and records headless frame-cadence telemetry. | `npm run test:browser-map-targeted`; `docs/perf/MAP-PARITY-browser-targeted.json` |
| MAP-PARITY-013R | The focused record-cache browser gate loads data, enters the 2D record LOD band with a visible data-backed pocket, verifies a current-viewport `records:viewport` request, verifies the matching inbound `records:viewport:result`, and verifies UI cache insertion. | `npm run test:browser-map-record-cache`; `docs/perf/MAP-PARITY-browser-record-cache.json` |
| MAP-PARITY-013H | The focused reload-hydration browser gate loads data, verifies a durable worker snapshot reaches `persisted`, reloads the production page, verifies the worker emits hydrated `load:complete`, `embed:complete`, aggregate data, and `restored` persistence status, and verifies the restored map returns to ready state with data-backed pockets. | `npm run test:browser-map-reload-hydration`; `docs/perf/MAP-PARITY-browser-reload-hydration.json` |
| MAP-PARITY-013F | The focused frame-budget browser gate enables the production map diagnostic substrate, waits for a quiet layer-signature period after 2D and 3D renderer readiness, requests a steady-state app-owned frame sample, and enforces p95 budgets from the map surface. The accepted artifact records 2D p95 `184ms` against a `250ms` budget and 3D p95 `1717ms` against a `2500ms` budget. | `npm run test:browser-map-frame-budget`; `docs/perf/MAP-PARITY-browser-frame-budget.json` |
| MAP-PARITY-014 | Myrm exposes deterministic map diagnostics without query calls or emitted FSM events. | `npm run test:map-parity-014` |
| MAP-PARITY-015 | Myrm map and Drilldown commands route through existing FSM events only. | `npm run test:map-parity-015` |
| MAP-PARITY-016 | Phase documents describe the accepted map architecture, targeted runners, artifacts, and validation ownership in present tense. | `README.md`, `docs/FRONTEND.md`, `docs/DRILLDOWN.md`, `docs/ARCHITECTURE.md`, `docs/MYRM-DESIGN.md`, `docs/MAP-RENDERING-AUDIT.md` |

## Open Validation Register

No open map-parity validation items remain in the current execution plan.

## Completion Definition

The map remediation work is complete when:

- All map modes render the same scoped truth with mode-correct geometry.
- 2D and 3D map interactions drive the same Drilldown and FSM events.
- Canonical ingest contracts prevent consumer-side raw date and field parsing.
- Worker indexes eliminate full graph scans from viewport LOD paths.
- Async map results cannot install stale data.
- Layer order and heatmap semantics are deterministic.
- Myrm can explain and navigate the current map state without bypassing the
  shared control plane.
- Browser acceptance and perf artifacts cover real 2D and 3D rendering.
- Present-state docs describe the implemented architecture without preserving
  implementation history in runtime code or comments.
