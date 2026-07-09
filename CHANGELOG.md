# Changelog

## [Unreleased]

### Added

### Changed

### Fixed

## [1.1.12] - 2026-07-09

### Added

### Changed

- Consolidated five duplicated `hardwareConcurrency`-based worker-pool sizing implementations into `Parallelism.compute()`.
- Consolidated five duplicated `normalizeLng`/`clampLat` geometry implementations into `CoordinateGeometry`.
- Consolidated five duplicated currency-formatting reimplementations to use the existing shared `FormatCurrency.standard()`.
- Consolidated duplicated `clamp01`/`nonNegative` number-guard helpers into `NumberBounds`.

### Fixed

- `ParallelFinalizeDeriver`'s worker pool scales with `hardwareConcurrency` instead of being hardcoded to 2 workers.
- `normalizeLng` guards against `NaN` at every call site; 3 of 5 call sites previously let `NaN` propagate into map/globe rendering.

## [1.1.11] - 2026-07-08

### Added

- `GraphReadSession` and `VectorReadSession` — version-pinned, read-only views over the graph and vector stores.

### Changed

- D-pad control chrome is uniform across all buttons, with the Layers toggle moved to the bottom-left cell.
- Consolidated five duplicated `collectRequiredKeys` implementations into one shared module.
- Browser/map QA verification is manual via `claude-in-chrome` MCP tools rather than a scripted acceptance harness; the scripted harness is removed.
- `docs/TODO.md` tracks only remaining open work; the Productization Roadmap section is removed and folded into `docs/ARCHITECTURE.md`.

### Fixed

- Drilldown panel restored as a bottom tab; the seven-signal contract renders again.
- Drilldown state now rebuilds its by-pocket index correctly on snapshot restore, fixing a reload/hydration bug that always showed 0 retained records after a page reload.
- Graph mode now respects drilldown scope; fixed two compounding IRI-minting bugs in scoped `graph:query`.

## [1.1.10] - 2026-07-07

### Changed

- GitHub Pages deployment uses current Node 24-compatible action releases.

## [1.1.9] - 2026-07-07

### Added

- D-pad layer triggers share the same chrome source as the camera controls across map and graph surfaces.

### Changed

- Left rail data entry now renders upload and sample-data generation before all drilldown readout and configuration controls.
- Map HUD controls align on a shared top edge, with the mode selector top-left, the stat rail top-center, and the D-pad top-right.
- Map and graph layer legends open from the final D-pad cell instead of a separate floating layers control.
- Timeline playback camera targeting follows active bucket centroids with record-LOD-safe zoom and fits the map again after playback completes.

### Fixed

- Timeline playback no longer flies to a hard-coded low zoom that can sit below record-level data fidelity.
- Timeline playback retargeting uses weighted bucket centroid geometry instead of only the largest centroid.

## [1.1.8] - 2026-07-07

### Added

- Production browser acceptance covers the 2D map, 3D globe, graph transition, side rails, bottom drawer tabs, theme toggle, cross-surface focus, and Myrm chat submit/response path.
- Focused map artifacts record browser frame budgets, reload hydration, viewport record-cache delivery, targeted geohash behavior, payload bounds, and operator-surface coverage.

### Changed

- No-LLM pocket-ranking prompts answer directly from deterministic pocket state while campaign, source, anomaly, experiment, and map diagnostic prompts continue through the deterministic Myrm router.
- Map parity documentation describes the accepted 2D/3D/FSM contracts, performance gates, shared-memory constraints, and current validation posture in present tense.

### Fixed

- Full repo typechecks pass by removing unused worker persistence ticket helpers.
- Myrm no-LLM ranking fallback no longer intercepts campaign/source ranking questions that have more specific deterministic routes.

## [1.1.7] - 2026-07-07

### Changed

- Adapter decode paths select shared schema-normalization functions for scalar and timestamp fields during ingest.
- Canonical timestamp normalization uses fail-fast parser shapes and arithmetic UTC conversion without `Date` construction on the ingest normalization path.
- Scalar normalization keeps measured fast paths for tiny mapped domains, membership checks, and exact vendor-shape values.

### Fixed

- Adapter scalar fields normalize consistently during decode, including currency, device, amount, boolean, coordinate, status, and nullable-string values.
- Downstream map and query consumers receive canonical ingest-normalized timestamp fields instead of parsing raw vendor date shapes.

## [1.1.6] - 2026-07-06

### Changed

- Left-panel drilldown controls stay in the existing readout, group, and config cards, with the active drilldown header fixed in the bottom drawer across all tabs.
- The sample-data button changes to an add-more-data prompt once records already exist.
- Default FSM retention caps increase for rejects, insight history, experiment history, workflow audit, and budget activation runs.
- Map bottom controls keep the date-range scrubber, playback transport, and click-lead toggle in a centered width split, with the timeline chart matching the transport bar width.

### Fixed

- Sidebar and bottom-drawer control handles sit in the vertical and horizontal middles of their gutters.
- Toasts cap active count and stack in a denser viewport to avoid overwhelming the user.
- Graph legend server-rendered tests avoid browser layout-effect warnings while preserving browser-side viewport measurement.

## [1.1.5] - 2026-07-06

### Added

- App-wide canonical-memory audit coverage for graph, worker, and runtime state boundaries.

### Changed

- Graph view rendering now reads canonical pocket state from the app instead of a graph-local pocket copy.
- Graph buffering and inspection now receive pocket data by reference so the graph model does not double-store pocket payloads.
- Sample runtime state now derives record IDs from canonical records instead of storing a second id set.

### Fixed

- Removed duplicate pocket and sample-record ownership from the graph and worker state paths while preserving existing behavior.

## [1.1.4] - 2026-07-06

### Added

- Canonical-memory architecture documentation for the graph, semantic, and worker storage contract.

### Changed

- Graph view state now stays pointer-only during streaming, with the loading overlay driven by transient component state instead of replay payloads.
- App FSM state no longer stores graph chunk payloads; graph progress is now handled as transient worker events.
- The graph model keeps canonical pocket and entity stores separately so streamed entity labels can upsert without duplicating pocket state.

### Fixed

- Removed worker-side serialized graph/vector cache layers that duplicated canonical payloads without adding new behavior.

## [1.1.3] - 2026-07-06

### Added

- Browser-side dry-run budget activation execution from Ops Handoff, including newest-first activation run history and workflow audit advancement for approved queue items.
- `leadography.server-job-manifest.v2` export coverage for local activation execution history so server and operator handoffs retain queue results alongside queued requests.
- Verified implementation status coverage in `docs/TODO.md`, including the current browser-side profit-ops surface and the remaining connector/server gaps.

### Changed

- Onboarding now aligns with live app usage so the user can operate the app immediately while step completion tracks the same real workflow state.
- Ops Handoff now exposes queued activation review, local run execution, latest run summaries, and updated server-manifest metadata from the current drilldown-scoped state.
- Profit-ops release documentation and handoff language now reflect local execution plus exported run history instead of queue-only browser handoff.

### Fixed

- Approved budget activations no longer stop at queue-only browser state; they can now be processed locally, marked done, and exported with execution context.

## [1.1.0] - 2026-07-05

### Added

- Product and market analysis covering attribution suites, marketing data hubs, affiliate trackers, geospatial BI tools, and Leadography's unique traffic-quality investigation wedge.
- README goal-fit section tying the current build back to the challenge requirements and release posture.

### Changed

- Drilldown owns active date scoping; map, graph, timeline/trips refresh, filters, grouping, and date range all derive from the shared drilldown state instead of a separate active date-window path.
- Myrm onboarding and ingest narration now explain staged browser-side processing while preserving map interaction during setup and ingestion.
- Ingest and enrichment paths use batched/streamed worker handoffs more consistently for source detection, row processing, graph mutation, vector writes, and projection refreshes.
- Side rail, bottom drawer, drilldown readout, and collapse/resize controls use the shared panel primitives and keep current readout, editable active filters/groups, and drilldown configuration in separate accordion sections.

### Fixed

- Completed ingest progress panels dismiss after terminal pipeline states instead of lingering after completion.
- Duplicate drilldown-ready narration is suppressed so Myrm does not repeat the same scoped readout event.
- Map, graph, timeline, trips, exports, charts, and panel rows respect the current drilldown scope and config.
- Restored sidebar drag handles and added matching bottom drawer expand/collapse and resize behavior.

## [1.0.0] - 2026-06-30

### Features

- **Myrm AI agent** — bounded ReAct agent (Dagonizer DAG runner) with 17-mood sprite FSM, cursor-gazing, and degraded-first LLM detection
- **Myrm session context** — conversation stored in a dedicated RDF named graph in the worker; save/load/clear via worker protocol messages; clear-memory button in chat
- **Myrm system prompt** — personality injected as system role message; all prompts as JS template literals
- **Myrm context window management** — collapses oldest turns via LLM summary (≤500 chars) when conversation exceeds 20 turns
- **Myrm reactive narration** — 10 useEffects covering all data events: pocket milestones, anomaly severity, rejects, insights, experiments, drilldown, semantic hits, data gaps, schema proposals, record milestones
- **Myrm help integration** — `MYRM_EXPLAIN` / `CLEAR_MYRM_EXPLAIN` FSM events; HelpCircle buttons on all left-panel sections dispatch contextual onboarding questions to Myrm
- **Left panel refactor** — new `LeftPanel` with `SourceConfirmPanel` and `SchemaMappingPanel` moved into Upload accordion; tuning groups promoted to individual sidebar accordions
- **Human-readable tuning labels** — Duplicate Detection, AI Verification, Signals & Blank Fill; field overrides for coref and LLM confidence threshold names
- **MultiSelect component** — `DropdownMenuCheckboxItem`-based multi-select for platform and country selection; `targetCountry: string|null` → `targetCountries: string[]` throughout FSM
- **Signals & Blank Fill section** — blank-fill slider moved from Demo Data into the Signals accordion; Auto checkbox removed
- **Memory limit** — cap slider only; duplicate number input removed; sticky clear-data footer always visible
- **Globe projection** — 3D globe view with pre-baked heatmap textures
- **Full design system** — Tailwind v4, shadcn primitives, iridis palette engine, dark token set, all panels restyled
- **Interactive surface** — data-gaps, evidence-why, scrubber, trips, source-confirm, absolute-time playback timeline
- **7-signal intelligence model** — configurable weight + enable per signal; `SET_CONFIG` recalc-on-change
- **Ingest pipeline** — streaming DAG with never-drop-data rejects graph; dead-letter capture for all rejects with reasons
- **DrillDown engine** — single canonical engine driven solely by `DrillDownConfig`; exhaustive per-dimension query
- **Generators** — 12 vendor platforms with full real-column fidelity, device × placement × geo breakdowns, per-run `targetCountry` / `blankFillRate` config
- **LLM resilience** — real ingest LLM client with circuit-breaker, retry, and degrade-first fallback

### Fixes

- `occurredAtUtc` normalized in `DecodeEdgeGuardNode`; `TrafficJoinProjector` replaces unsafe cast
- Map `FLY_TO` gated on `mapReady` to prevent camera changes before style load
- No-geo pockets excluded from map plot instead of rendering a sentinel pin

[1.1.12]: https://github.com/Studnicky/leadography/compare/v1.1.11...v1.1.12
[1.1.11]: https://github.com/Studnicky/leadography/compare/v1.1.10...v1.1.11
[1.0.0]: v1.0.0
