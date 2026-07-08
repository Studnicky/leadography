# Leadography Open Todo

This is the open-work ledger for Leadography as of 2026-07-08. Items track
only what remains incomplete; resolved work is not narrated here — git
history and commit messages are the record of what shipped. Browser/perf
findings are recorded directly in this file rather than as committed raw
JSON dumps.

## Immediate Work

### CUR-UI-1: Production Browser Acceptance — narrow-width layout gaps

Two responsive-layout defects, found via manual `claude-in-chrome`
verification against the production preview build, remain unfixed pending a
design decision:

- The map header (mapped-leads/profitable/poison/unknown-region stat pills
  from `MapStatRail.tsx`, centered via `MapOverlayControl`) overlaps the
  2D/3D/Graph mode toggle (left-anchored) at narrow-desktop (1024px) and
  mobile (390px) widths — visually merging text at 390px. The two overlay
  pills have no width-aware collision avoidance between them. Needs a
  decision: wrap to a second row, or collapse to a summary stat, below some
  width threshold.
- At 1024px, the Enrichments tab's two-column grid (`EnrichmentsPanel`/
  `AskPanel`/`ExperimentsPanel` tables) does not reflow and truncates column
  headers/button labels to 1-2 characters, independent of side-rail state.

Also unverified: file-upload-driven source confirmation and schema mapping
— the available `file_upload` MCP tool rejects local filesystem paths in
this environment, so the ambiguous/drifted-schema path has not been driven
end to end in a real browser. Demo generation bypasses this path entirely
since its schema is already canonical.

Validation: manual browser verification via `claude-in-chrome` MCP tools
against the production preview build; `npm run build`.

### CUR-UI-3: Exact Interactive Controls — remaining coverage

Tier scope-filter toggling is verified (dispatches a real FSM scope change,
visible in left-rail readout/record-count/Active-Drilldown header). Not yet
exercised: exact-value filter menus, faceted shared filters, sorting,
exports, map stat rail actions beyond tier scoping, legend toggles, and
chart-to-drilldown synchronization for `DrilldownControlsPanel.tsx`,
`PocketsPanel.tsx`, `TimelinePanel.tsx`, `RejectPanel.tsx`,
`DataGapPanel.tsx`, `AnomalyPanel.tsx`, `ExperimentsPanel.tsx`,
`MapLegend.tsx`, `MapStatRail.tsx`.

Also open: an epoch-fallback timestamp (`12/31/1969`) appeared in the
timeline scrubber after a scope-filter change in a restored session —
observed once, not yet root-caused or reproduced in isolation.

Validation: broad UI browser acceptance from CUR-UI-1; affected pure e2e
tests for reducers, exports, filters, and chart projections.

### CUR-UI-5: Warning Budget — classification unexercised

Build is warning-free and manual `claude-in-chrome` console monitoring
across demo generation, map-mode switches, timeline playback, and tab
interaction recorded zero console errors/warnings — but that means the
three-bucket classification (accepted optional-adapter / accepted
Chromium-WebGL-timing / actionable-application) has never actually been
exercised against a session that produces a warning. Still open: find or
force a session that legitimately produces one of the accepted warning
classes and confirm the classification holds.

Validation: `npm run build`; manual browser verification via
`claude-in-chrome` MCP tools (`read_console_messages`).

## Map, Visualization, And Performance

### CUR-MAP-1: Repeated-World And Antimeridian Browser Coverage

2D repeated-world pan and 3D globe rotation both wrap continuously with no
visual seams in manual testing. Still open: an isolated antimeridian-crossing
frame (the exact 180°/-180° boundary) with a numeric longitude-normalization
assertion — the manual pass confirmed visual continuity, not the underlying
normalized-longitude-interval invariant at the exact boundary.

Validation: manual browser verification via `claude-in-chrome` MCP tools.

### CUR-MAP-2: Layer Rebuild And Cache Behavior

Heatmap toggle on/off rebuilds cleanly with no console errors. Still open:
layer-signature churn capture for map-mode changes/filter changes/timeline
movement/picking/idle periods, and record-cache request/result pairing and
cache-bounds assertions — no DOM/state readout currently exposes cache
internals to verify this from the browser.

Primary file targets: `src/app/map/LeadoMap.tsx`, `src/app/map/LeadoLayerFactory.ts`,
map query/cache hooks.

Validation: manual browser verification via `claude-in-chrome` MCP tools.

### CUR-MAP-3: Large-Fixture Browser Artifacts

Not started. Need 10k, 100k, and 1M row fixtures driven manually through
`claude-in-chrome`, recording query duration, payload size, cache size,
layer churn, frame cadence, memory behavior, and timeout state. Mark
hardware/runtime limits explicitly if a case cannot complete. This dataset
would also unblock CUR-DD-2's large-fixture drilldown-signal-payload-size
measurement (representative-scope measurement is already done: default
scope 3,566 bytes / 5 groups, tier-scoped 1,632 bytes / 2 groups, correctly
bounded — only the 100k+ row case is missing).

Validation: manual browser verification via `claude-in-chrome` MCP tools;
findings recorded in this doc.

### CUR-MAP-4: Campaign Arc Fan-Out Caps

The map legend's Arc encoding already reports its own live fan-out cap
("Campaign association — showing 4,096 strongest of 32,109 candidate
edges" at 3,112 demo records), satisfying the honest-omission requirement.
Still open: measuring a larger, more realistically production-scale
campaign-to-pocket distribution (see CUR-MAP-3) to confirm the cap and UX
copy still hold at scale.

Primary file targets: campaign association / arc-building code, map layer
factory arc rendering.

Validation: `npm run test:map-parity-010`; manual browser verification for
high-fan-out campaigns.

### CUR-MAP-5: Timeline And Trips Animation Profiling

Not started. Needs long timeline/trips playback profiled manually through
`claude-in-chrome` to prove static deck layers stay cold while the
animation clock runs. Frame-spike attribution (animation vs. deck layer
rebuild vs. MapLibre vs. GPU raster) requires CDP trace collection, which
is not in the current toolset — record functional/frame-cadence
observations and note the attribution gap explicitly rather than fabricate
it.

Validation: timeline/trips browser profiling findings recorded in this
doc; broad UI browser acceptance from CUR-UI-1.

### CUR-MAP-6: Heatmap And Earth Tint GPU Cost

`npm run bench:map-render-performance` gives real CPU-side numbers (heatmap
weight scan at 50k pockets: 6.8-10.8ms; heatmap coarsen scan at 50k pockets:
128-611ms depending on tier — coarsening, not the raw scan, dominates at
scale) but the benchmark's own limitation note is explicit: actual GPU frame
cost (shader execution, DPR-scaled raster cost) requires a real browser
measurement via a CDP-capable tool, which is not currently available (same
gap as CUR-MAP-5).

Validation: `npm run bench:map-render-performance`; browser GPU timing
findings recorded in this doc once a CDP tool is available.

### CUR-MAP-7: Heap Snapshots For Quantized Viewports

Not started — no heap-snapshot-capable tool is in the current toolset
(`claude-in-chrome` drives DOM/console/network, not the memory profiler).
Cache-size counters observable via DOM/state can substitute for cache
growth tracking across idle/clear/reload, but retained-object-class
analysis needs real heap snapshots.

Validation: manual browser verification via `claude-in-chrome` MCP tools of
cache-size counters across idle/clear/reload, once a heap-snapshot tool is
available for the rest.

### CUR-MAP-8: Basemap Style Reliability

`BasemapStyleTheme.ts` already guards every style layer/source property
read with explicit `!== undefined` checks, defensive against shape changes
by construction; the live OpenFreeMap style renders correctly across dozens
of manual interactions with zero style-insertion errors. Still open: no
changed-style-shape fixture test exists (`tests/` has no
BasemapStyleTheme-specific file), and no decision has been made on whether
production reliability needs a local fallback style.

Primary file targets: `src/app/map/BasemapStyleTheme.ts`,
`src/app/map/MapLibreCanvas.tsx`.

Validation: style insertion tests for expected and changed style shapes.

## Architecture

### CUR-MEM-1: Canonical Memory Model Read Sessions — swap phase

`GraphReadSession` (`src/graph/GraphReadSession.ts`) and `VectorReadSession`
(`src/semantic/VectorReadSession.ts`) exist, unit tested
(`tests/e2e/read-session-lifecycle.test.ts`), and are additive — nothing in
the pipeline consumes them yet. `AppStateType.ts` (UI state) was already
pointer-only and remount hydration already loads incrementally, so neither
needed changes.

Still open — the swap phase: `AppendOnlyGraphPublisher`/
`AppendOnlyVectorPublisher` (`src/orchestration/worker.ts`) still manage
their own private clone-and-chain fields (`#commitSnapshot`,
`#nextDetachedSnapshotPromise`, `#ownsDetachedSnapshot`) instead of
consuming `GraphReadSession`/`VectorReadSession`, and
`activeGraphRuntimeState.detachedGraphStoreCache`/
`activeSemanticRuntimeState.detachedSemanticSnapshotCache` still hold the
detached clones those publishers hand off across the append→persist→sync
path. This is a delicate rewrite of the exact code the F-PERF/
aggregate-delta correctness tests exercise (disjoint/overlapping-campaign
re-post exactness, cross-upload reattribution timing), already carefully
optimized around clone-ownership tracking — needs a dedicated session with
headroom to run the full test suite repeatedly while rewiring the
publishers one at a time, not something to rush alongside unrelated work.

Primary file targets: `src/orchestration/worker.ts` (the two
`AppendOnly*Publisher` classes and the runtime-state capture/commit
functions around lines 590-1340).

Validation: `npm run typecheck`; `npm run test`; `npm run build`; remount
hydration tests; persistence replay tests.

## Required Release Validation

Run the narrowest affected gates during each task. Before a release or broad
handoff, run:

```bash
npm run typecheck:app
npm run typecheck
npm run typecheck:tests
npm run test
npm run build
```

Browser/UI behavior is verified manually against the production build through
the `claude-in-chrome` MCP tools rather than a scripted acceptance harness.
Map/perf tasks record findings directly in this doc rather than as committed
raw JSON dumps.
