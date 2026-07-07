# Leadography — Front-End

> This document is the build descriptor for the front-end work. It describes what
> is delivered and what is planned. The front end is built out after the substrate
> (ingest pipeline, scoring, graph store) is stable.
>
> **Build standard:** every interactive component lands first in a plain, unstyled
> front end, wired into the FSM dispatch/reducer. Visual design and CSS styling are
> out of scope until the interaction layer is proven.
>
> What is delivered: the pure-FSM runtime, the worker bridge, the deck.gl map
> (MapView/GlobeView) with tier-coloured LOD-clamped pockets, the 7-signal
> `TuningPanel` driven by `SchemaIntrospect.configFields()`, the Myrm conversational
> agent panel, the schema-mapping confirm surface (`SchemaMappingPanel` + `InducedAdapter`),
> anomaly detection toast + `AnomalyPanel`, `ExperimentsPanel`, `NarrativeComposer`
> (evidence-gated, fires on evidence load and via Myrm `explain-pocket`), and
> `DataGapPanel` (data-gap warnings). Current run, deploy, and future-phase notes live
> in the README.

## Binding runtime constraints (still govern all FE work)

- **[RT-1] Pure-static, zero backend.** GitHub Pages target. Every layer is
  browser-capable: Dagonizer ingest, `TieredGraphStore.oneTier` (N3 + Comunica),
  deck.gl, and the LLM. No serverless functions, no API keys, no origin server.
- **[RT-2] Pipeline runs in a Web Worker.** The worker owns the graph store, the vector
  index, and the bounded fold; it streams delta messages to the main thread. The UI
  never writes to the store.
- **[RT-3] Pure FSM, no callbacks.** Every interaction is a deterministic bus dispatch
  through the state machine (`src/app/machine`), so events can be cleanly forwarded to
  different sources. No ad-hoc callbacks.
- **[RT-4] Worker ⇄ UI protocol.** `src/app/worker/protocol.ts`. Discriminate messages
  on `type` (never `kind`). New surfaces extend it additively.
- **[RT-5] In-browser LLM only, graceful degradation.** `LlmProvider` resolves backends
  via a 9-provider BackendMatrix priority chain: gemini-nano → web-llm → groq → cerebras →
  gemini-api → anthropic → mistral → openrouter → ollama → deterministic output with no
  narration. Narration is always a presentation layer over already-computed evidence; the
  product never depends on it and never calls an origin. No `SharedArrayBuffer` (no
  COOP/COEP) — standard Web Workers.
- **[RT-6] Browser build.** `tsconfig.app.json` (`dom` lib, `react-jsx`). Uploads stream
  from `File`/`Blob`. The 2D basemap is `maplibre-gl` with the keyless OpenFreeMap
  vector-tile style and a deck.gl `MapboxOverlay`; 3D uses deck.gl `_GlobeView` with
  bundled country geometry. The static app still has no origin server and no API key.
  Current build warnings include browser externalization of `node:fs`/`node:url` from
  `SqliteVecStore.ts`; the production bundle succeeds, but the warning remains open.
- **[RT-7] Recalc from stored data.** A settings change re-derives outputs from the
  worker's already-stored fold/graph — never a re-ingest.

## Remaining FE requirements

### Settings & self-description (delivered)

`TuningPanel` generates its controls and help text from `SchemaIntrospect.configFields()`
(`FE-CFG-1`/`FE-CFG-2`). Every knob change dispatches `SET_CONFIG` → worker recalc
without re-ingest (`RT-7`). All config fields, entity fields, derived-analysis schemas,
and LLM schemas carry `description`/`examples`.

### Conversational agent — Myrm (delivered)

- **[FE-MYRM-1] Myrm surface.** `MyrmPanel` (`src/app/panels/MyrmPanel.tsx`) hosts a
  multi-turn chat that runs the `MyrmAgent` bounded ReAct loop (`src/app/myrm/`;
  `MyrmStep`: thought → action → observe) over `MyrmCapabilities` (29 query
  capabilities and 41 command capabilities) mapped to `AppEvents` via `MyrmActions`
  and dispatched through the runtime. Visual answers are part of the command contract:
  `show-insight`/`show-search` open Enrichments, `run-experiment` writes an
  experiment enrichment drilldown projection and opens Enrichments,
  `open-drilldown` updates the left-rail drilldown state, and deterministic routes open Pockets, Rejects,
  Data Gaps, or Anomalies based on the question. The agent reads worker data via
  `WorkerQueryClient` (exposed by `AppRuntime`) and resolves its LLM from `LlmProvider`,
  degrading to deterministic ranking, anomaly, data-quality, data-gap, lead-volume,
  dimension, and experiment routing before semantic fallback. It does not clear data,
  upload user files, or cap state; demo generation uses the visible generator config.
  Myrm-only query tools are scratchpad readers: guarded `compose-sparql`, structured
  `query-graph`, `trace-lineage`, `describe-schema`, and deterministic
  `map-diagnostics`; UI-equivalent commands route through the same FSM events
  and drilldown scope/config/grouping as the visual controls.
  Current verification notes live in the README.

### Source-type confirm & schema mapping

- **[FE-5a] Source-type confirm surface (delivered).** The worker runs a cheap
  sample-detect pass on each uploaded file (first 64 KB, up to 20 rows,
  deterministic coin-sort), emits `source:detected { detectedModel, recordType,
  confidence }`, and auto-proceeds when `confidence >= llmConfidenceThreshold`
  (all 12 known vendors classify at 1.0). Low-confidence uploads pause for user
  confirmation via `SourceConfirmPanel`.

### [S1-COLUMNS] Per-column schema mapping (delivered)

`ShapeObservationAccumulator` + `SchemaInducer` (coinsort induction) run on
unknown uploads to produce a candidate field map. `SchemaMappingPanel` surfaces
the mapping for operator confirmation — an editable grid showing detected column
headers alongside the proposed canonical field map. `InducedAdapter` ingests the
file under the confirmed map; a `remap` protocol message triggers re-ingest under
a corrected field map. The worker retains the upload blob (keyed by `uploadId`)
through the confirm lifecycle.

### Provenance & confidence

- **[PROV-UI-1] Provenance affordances.** Every enriched field reports provided /
  derived / inferred (from the provenance graph); inferred values are never presented as
  hard fact.
- **[PROV-UI-2] Inferred geo at its fidelity (delivered).** Pockets carry a real
  `geoType` (`derived`/`inferred`); `PocketCoord` prefers the record's actual
  geohash-4 cell over the coarse country centroid; inferred-geo pockets render distinctly
  (fainter) so inference is never shown as precise.
- **[PROV-UI-3] Data-gap warnings (delivered).** `DataGapPanel` lists per-pocket data
  gaps and global surface warnings (e.g. no postback file uploaded); low-sample-size
  pockets are labelled prominently. `DataGapChart` summarizes the same scoped rows by
  missing signal. Wired in `App.tsx` as the `data-gaps` bottom tab.

### Map content (behavior, not styling)

- **[MAP-2] Inferred-geo distinct (delivered)** — `geoType` drives the faint rendering
  of inferred-centroid pockets.
- **[MAP-HEAT] Scale-vs-poison density (delivered)** — two `HeatmapLayer` passes
  beneath the scatter nodes: scale pockets in green, poison pockets in red, both
  weighted by pocket score. Renders kernel-density concentration for the two
  decisive tiers; uncertain/watchlist pockets are excluded from the heat layer.
- **[MAP-3] Local-time scrubber (delivered)** — `SET_DAYPART` filters the map to a
  pocket-local hour (0–23) from already-streamed pockets, client-side (RT-7).
- **[MAP-TRIPS] Click→lead motion (delivered)** — `TripsLayer` animates click→lead
  trip paths (lead records carry a realistic intra-geohash-4-cell geo offset from their
  click so the motion is visible without disturbing pocket aggregation).
- **[MAP-PLAY] Absolute-time playback (delivered)** — a `TimelinePanel` transport
  (play/pause/seek) over the data's `occurredAt` range; a local rAF clock animates each
  time bucket's centroids (burst bright → exponential fade) while the worker-derived
  timeline drives auto-navigation (`FLY_TO` to the largest centroid per bucket) so users
  watch campaigns spread across the map. The rAF clock is presentation-only; `SEEK`
  (throttled) and `FLY_TO` are FSM dispatches (RT-3).
- **[MAP-DRILLDOWN] Map follows drilldown (delivered)** — drilling a pocket emits the
  drilled records' geo points (`drilldown:map` → `drilldownMapScope`); the map renders
  the drilled-down data. `RESET_DRILLDOWN` returns Drilldown to the all-data scope,
  default config, empty grouping, and no map-scope overlay until the reset query returns.

### Anomaly detection (delivered)

`AnomalyDetector` (`src/alerts/AnomalyDetector.ts`) runs z-score anomaly detection and
fires `ANOMALIES_DETECTED` into the FSM. `ToastHost` surfaces a popup notification;
`AnomalyPanel` (wired as the `anomalies` bottom tab) lists detected anomalies grouped by
severity and renders `AnomalyChart` severity-by-metric counts from the same rows. No
Slack/Discord delivery.

### Narrative (delivered)

`NarrativeComposer` (`src/narrative/NarrativeComposer.ts`) composes evidence-gated
narratives with a deterministic fallback when no LLM is available. It fires on evidence
load via `AppRuntime` (output surfaced in `EvidenceView`) and on `explain-pocket` via
`MyrmCapabilityExecutor` (output surfaced in Myrm chat).

### Experiment enrichments (delivered)

`HoldoutSuggester`, `CreativeAngleCorrelator`, and `LandingPageDiff`
(`src/experiments/`) back `ExperimentsPanel` inside the Enrichments bottom tab.
Dispatches `RUN_EXPERIMENT` events; reads `experimentResult` and `experimentPending`
from state. Myrm `run-experiment` command capability triggers the panel. The panel
renders analysis-specific charts: holdout confidence vs. expected-information-gain
scatter, creative signal/lift bars, and landing before/after bars.

## Current UI remediation and browser acceptance gates

The UI substrate is present, but completion requires a real browser acceptance
and perf gate in addition to the end-to-end suite. Pure tests prove reducers,
templates, query surfaces, and contracts. Browser acceptance proves layout,
focus, canvas behavior, MapLibre/deck.gl integration, persistence, and runtime
console cleanliness.

The current map-specific browser gate is:

```bash
npm run test:browser-map
```

That command builds the production bundle, serves it through Vite preview,
intercepts the external MapLibre style with a local acceptance style, and
asserts real 2D MapLibre/deck and 3D deck globe canvas/WebGL instantiation,
renderer-ready budgets, heatmap toggle persistence, and graph transition
control visibility across desktop, narrow desktop, tablet, and mobile
viewports. The desktop path also runs the real demo generator/ingest flow and
verifies data-backed 2D/3D layer stacks. It writes
`docs/perf/MAP-PARITY-013-browser-acceptance.json`.

The focused Myrm map gates are:

```bash
npm run test:map-parity-014
npm run test:map-parity-015
```

These commands verify deterministic map diagnostics and map/Drilldown command
routing without running unrelated Myrm LLM scenarios.

### Open tasks

| ID | Owner | Task | Acceptance |
| --- | --- | --- | --- |
| UI-QA-1 | QA-1 | Extend production browser acceptance beyond the focused map gate. | The command exercises desktop, narrow desktop, tablet, and mobile widths across the remaining upload, source confirmation, schema mapping, popover, anchored panel, drilldown control, export, chart, timeline, and toast flows without adding unrelated test sprawl. The focused map gate already covers 2D map, 3D globe, graph transition, legends, bottom tabs, side rails, canvas readouts, Myrm chat submit/response, theme changes, picking, and frame-budget behavior. |
| UI-QA-2 | QA-1 + STATE-1 | Verify persisted reload and hydrated drilldown in a real browser. | Acceptance reloads after ingest, verifies persisted worker snapshot hydration, Drilldown discovery, exact-value controls, map/graph state, and no stale conversation/data mismatch. |
| UI-QA-3 | QA-1 + DATA-1 + SURFACE-MAP | Verify exact interactive controls rather than static render only. | Acceptance covers exact-value filter menus, faceted shared filters, tier/filter toggles, sorting, exports, map stat rail actions, legend toggles, graph/map mode continuity, and chart-to-drilldown synchronization. |
| UI-QA-4 | KIT-1 + SURFACE-* | Replace surface-level native title-only help with accessible UI patterns. | Panels use `HelpTooltip`, `ContextualHelp`, visible copy, semantic labels, or ARIA where help is required. The primitive substrate test covers primitives; surface files must not depend on native `title` bubbles as the only explanation path. |
| UI-QA-5 | QA-1 + SURFACE-MAP | Own the warning budget. | `npm run build` and browser acceptance classify every build/runtime warning. The current `SqliteVecStore.ts` browser-externalized `node:fs`/`node:url` warning and any MapLibre/deck.gl runtime warnings are fixed or explicitly accepted in current docs. |
| UI-QA-6 | QA-1 + SURFACE-MAP + DATA-1 | Add local browser/perf artifacts without one-test-per-finding sprawl. | Perf validation reports frame time, layer rebuild count, query duration, payload size, cache size, and large-fixture behavior through shared browser/perf harnesses that also satisfy the map audit validation gate. |
| UI-DOC-1 | DOCS-1 | Keep current docs aligned with the actual surface contracts. | README, this document, DRILLDOWN, ARCHITECTURE, and MAP-RENDERING-AUDIT describe current state only. History remains in git, not runtime code, comments, or present-state docs. |

### Ownership matrix

| Owner | Primary touch points | Validation focus |
| --- | --- | --- |
| KIT-1 | `src/app/ui/**`, `src/app/templates/action/**`, `src/app/templates/disclosure/**`, `src/app/templates/feedback/**`, `src/app/templates/form/**` | Primitive forwarding, accessible labels/help, template consistency, no duplicated one-off primitive behavior. |
| TOKENS-1 | `src/app/styles/index.css`, `src/app/theme/**`, `src/app/templates/layout/**` | Theme token application, direct color-seed flow, contrast, compact density, responsive shell spacing. |
| STATE-1 | `src/app/machine/AppStateType.ts`, `src/app/machine/AppEvent.ts`, `src/app/machine/AppMachine.ts`, `src/app/react/**` | FSM ownership, reducer guards, hydration, persistence, phase gates, no direct component-side state mutation for app transitions. |
| DATA-1 | `src/app/react/tableView.ts`, `src/app/react/TableViewStateType.ts`, `src/app/templates/data/**`, `src/app/templates/chart/**`, `src/app/drawer/BottomDrawerExportRows.ts`, `src/app/data/DataExportButton.tsx`, `src/app/data/SortableHeader.tsx` | Table state, sorting, exports, grouping, chart-to-filter flow, shared data contract behavior. |
| PANEL-1 | `src/app/drawer/BottomPanelLayout.tsx`, `src/app/drawer/PanelHeader.tsx`, `src/app/drawer/PanelUtilityBox.tsx`, `src/app/drawer/BottomTabBar.tsx` | Bottom drawer layout, responsive tabs, panel headers, keyboard/focus behavior, panel utility affordances. |
| FORM-1 | `src/app/panels/DrilldownControlsPanel.tsx`, `src/app/panels/DemoDataPanel.tsx`, `src/app/panels/TuningPanel.tsx`, `src/app/panels/SourceConfirmPanel.tsx`, `src/app/panels/SchemaMappingPanel.tsx`, field/search templates | Form flow, validation copy, source/schema confirmation, tuning dispatches, search/filter controls. |
| SURFACE-LEFT | Left rail upload, source confirm, schema mapping, drilldown entry points | Upload and confirmation flow, phase gate respect, reload continuity. |
| SURFACE-ANALYTICS | Pockets, Rejects, Data Gaps, Anomalies, Experiments, Timeline, Tuning | Panel data correctness, chart/table consistency, timeline playback, warning/toast behavior. |
| SURFACE-MYRM | `src/app/panels/MyrmPanel.tsx`, `src/app/myrm/**`, onboarding and theme hooks | Myrm command routing through FSM events, deterministic fallback, no stale data after reload/clear, theme/config controls. |
| SURFACE-MAP | `src/app/map/**`, `src/app/graph/**`, `src/app/dpad/**`, map/graph legends and controllers | 2D/3D render paths, graph mode, legends, controller continuity, picking, map audit remediation. |
| QA-1 | Browser/perf harnesses and package scripts | Cross-viewport browser acceptance, console cleanliness, local perf budgets, shared e2e coverage without test sprawl. |
| DOCS-1 | `README.md`, `docs/FRONTEND.md`, `docs/DRILLDOWN.md`, `docs/ARCHITECTURE.md`, `docs/MAP-RENDERING-AUDIT.md` | Present-state documentation, current commands, current contracts, no runtime-history preservation. |

### Required validation sequence

Targeted development phases run the focused command that owns the changed
surface first. Broad validation is the release gate, not a substitute for the
targeted browser/perf runner that exposes map behavior.

```bash
npm run test:browser-map
npm run typecheck:app
npm run typecheck
npm run typecheck:tests
npm run test
npm run build
```

The map browser gate accepts the current headless-browser warning classes:
unavailable optional LLM adapters and Chromium WebGL `ReadPixels` GPU-stall
warnings. Console errors fail the gate. Full UI browser acceptance remains
open under `UI-QA-1`; the pure end-to-end suite does not imply browser coverage
for popovers, anchored panels, exports, charts, timeline, toasts, and
non-map exact-control flows outside the current focused gates.

## Deferred

Future front-end phases are summarized in the README. The current app ships the
responsive operator shell, shared panel templates, chart/table surfaces, map overlays,
accessibility primitives, and browser-first static deployment target. The performance
roadmap is split between browser work (worker flamegraphs, transferables, memoized
layers, virtualized tables, cached projections) and server-backed work (streaming
deltas, precomputed tiles, materialized pocket cubes, and query-result caches).

## UI framework & theming

The UI framework pass adopts the shadcn/Radix/Tailwind template language as the
**view layer over the existing FSM**, and drives a **direct seed/color picker via
iridis** so every surface — chrome, charts, deck.gl map, graph, drilldown, and Myrm —
recolors from one engine run.

- [DRILLDOWN](./DRILLDOWN.md) — end-to-end data flow and how drilldown binds to TanStack
  tables, Recharts, and the map.
- [MYRM-DESIGN](./MYRM-DESIGN.md) — Myrm's on-screen appearance + mood FSM.

The panels already exist and are FSM-wired. The active work is shared-template adoption,
responsive hardening, accessibility, browser acceptance, and documentation
reconciliation, not a rebuild. Color is state: the palette is an iridis run dispatched as
an FSM effect — a presentation layer, never a re-ingest ([RT-7]).
