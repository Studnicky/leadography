# Leadography UI Remediation Implementation Plan

This document is the dispatch plan for implementing the UI findings tracked in
[REMEDIATION.md](./REMEDIATION.md). `REMEDIATION.md` remains the source tracker for
findings, severity, evidence, remediation, and acceptance criteria. This document turns
that tracker into an agent-safe implementation plan with explicit phase order, substrate
changes, file ownership, and verification gates.

## Current Document Review

`REMEDIATION.md` is in good shape as a finding tracker. It has current evidence tied to
live source, clear `KIT-*`, `FRAME-*`, `UI-*`, `MAP-*`, `SIDE-*`, and `DOC-*` items, and
a total UI remediation phase that captures the correct substrate-first ordering.

It is not the right artifact for direct multi-agent dispatch. It also contains older
non-UI phases, delivered historical status, and a compact duplicate UI audit section at
the end. Those sections are useful context, but they create too much ambiguity for a
large implementation sweep. Agents should read `REMEDIATION.md` for evidence and
acceptance, then follow this document for execution order and file ownership.

Do not delete or compact `REMEDIATION.md` during implementation unless a docs-owner
agent is explicitly assigned that cleanup. During the sweep, update `REMEDIATION.md`
only to mark implemented findings and record verified exceptions.

## Dispatch Rules

Every worker receives one node from this document. A worker owns only the files listed
for that node, plus tests explicitly named by that node. If a worker needs a file owned
by another node, it stops and reports the dependency instead of editing through it.

Shared substrate lands before surface adoption. No surface agent starts until the
substrate nodes it depends on are merged, reviewed, and type-clean.

No node introduces a compatibility shim, fallback duplicate, `as any`, `@ts-ignore`,
`eslint-disable`, or a wrapper around a local wrapper. Fix the shared source or template.

No node changes runtime behavior except where the finding explicitly requires state
ownership, keyboard/focus behavior, responsive behavior, or accessibility behavior. The
main goal is UI structure, framework adoption, and responsiveness, not business logic.

No node creates a catch-all barrel that forces other agents to edit the same index file.
New template files export one public symbol per file and are imported directly.

Each node reports:

- Owned files changed.
- Findings addressed by id.
- Tests and commands run with exact command names.
- Browser widths checked when the node touches layout.
- Remaining blockers, if any, with the owning downstream node.

## Current Worktree Implementation State

Branch/worktree: `codex/ui-remediation-sweep` at
`/Users/studs/Workspace/leadography-ui-remediation`.

Completed substrate and surface work in this worktree:

- `KIT-1`, `TOKENS-1`, `STATE-1`, `DATA-1`, and `VOCAB-1` have working code and focused
  tests for primitives, theme/layout tokens, UI-state ownership, table-view/data
  templates, and vocabulary templates.
- `SHELL-1` has the app shell on the shared layout classes, responsive rail reflow at
  900px and 640px, and sidebar-theme ownership on both rails.
- `PANEL-1` has `BottomPanelLayout` rendering one combined header/action band instead
  of separate header and export/filter strips, with responsive utility/table/chart
  stacking.
- `SURFACE-INSIGHTS` has the Insights export action inside the Ask control frame instead
  of a standalone action bar.
- `SURFACE-DRILLDOWN` has normalized filter/group rows in the left rail and shared
  data templates for the drilldown result context strip, value cells, and badges.
- `SURFACE-LEFT` has rail-width-safe source confirmation controls and a shared
  horizontal scroll shell around schema-mapping tables.
- `SURFACE-ANALYTICS-A` uses taxonomy badge rendering for pocket tiers, anomaly
  severities, and summary-count badges.
- `SURFACE-MYRM` has right-rail theme colors applied through the shell, a sidebar-themed
  tab strip, horizontally resilient tab triggers, and theme controls on sidebar tokens.

Current verification for this worktree:

- `npm run typecheck:app` passes.
- `npm run typecheck` passes.
- Focused UI substrate tests pass: 23/23.
- `npm test` passes: 1208/1208 across 137 suites.
- `git diff --check` passes.
- `npm run build` passes with the active CUR-3 warnings still present: generated CSS
  `color: var(...) !important`, browser-externalized `node:fs`/`node:url` from
  `SqliteVecStore`, luma/deck circular chunking, mixed static/dynamic
  `StreamDownload`, and large chunk warnings.

Browser visual acceptance remains a `QA-1` item. Chromium automation is blocked in this
environment by macOS sandbox permissions and unavailable shell-local Playwright module
resolution; live browser proof still belongs in the final QA pass.

## Whole-Sweep Gates

Run at each wave boundary:

```bash
npm run typecheck:app
npm run typecheck
npm test
npm run build
```

Run focused tests as nodes land:

- `npx tsx --test tests/unit/bottom-tab-bar.test.ts`
- `npx tsx --test tests/unit/graph-legend-render.test.ts`
- `npx tsx --test tests/unit/panel-chart-data.test.ts`
- `npx tsx --test tests/unit/theme-palette.test.ts`
- `npx tsx --test tests/unit/tier-filter-fsm.test.ts`
- `npx tsx --test tests/unit/map-render-e2e.test.ts`
- `npx tsx --test tests/unit/map-lod-e2e.test.ts`
- `npx tsx --test tests/unit/myrm-e2e.test.ts`

Final browser acceptance runs at desktop, narrow desktop, tablet, and mobile widths over
ingest/upload, source confirmation, schema mapping, demo generation, 2D map, 3D map,
graph, legends, bottom tabs, side rails, popover/anchored panels, map/graph canvas
layer readouts, drilldown controls, exports, charts, Myrm chat/config/theme, timeline,
toasts, and theme changes.

## Shared File Locks

These files are shared choke points. Only the named node edits them.

| File or area | Owner node |
|---|---|
| `src/app/App.tsx` | `SHELL-1` |
| `src/app/styles/index.css` | `TOKENS-1` |
| `src/app/machine/AppStateType.ts`, `AppEvent.ts`, `AppMachine.ts` | `STATE-1` |
| `src/app/ui/**` primitives | `KIT-1` |
| `src/app/react/tableView.ts`, `src/app/machine/TableViewStateType.ts` | `DATA-1` |
| `src/app/panels/BottomPanelLayout.tsx`, `PanelHeader.tsx`, `PanelUtilityBox.tsx`, `BottomTabBar.tsx` | `PANEL-1` |
| `src/app/panels/SortableHeader.tsx`, `DataExportButton.tsx` | `DATA-1` |
| `src/app/vocab/**` taxonomy and display vocabulary | `VOCAB-1` |
| `src/app/theme/**`, excluding `src/app/theme/iridis/**` | `TOKENS-1` |
| `docs/REMEDIATION.md`, `docs/UI-FRAMEWORK.md`, `docs/STATUS.md` | `DOCS-1` |

Surface nodes can import shared templates, but they do not edit the substrate files.

## Proposed New Template Areas

Add new files under these directories as needed. Each template file has one public
symbol and no aggregate index.

| Directory | Purpose |
|---|---|
| `src/app/templates/action/` | Icon actions, action bars, destructive confirmations, unavailable-action reason rows. |
| `src/app/templates/canvas/` | Canvas layer metadata, legend/readout rows, capped-data chips, canvas inspector framing. |
| `src/app/templates/chart/` | Recharts shell, chart title/caption, data-equivalent link/list, series adapter contracts. |
| `src/app/templates/data/` | Table/list shells, analytical rows, result windows, result-context strips, cell actions. |
| `src/app/templates/disclosure/` | Technical detail, contextual help, copy/reveal, section divider/rhythm. |
| `src/app/templates/feedback/` | Toast, alert, loading, empty, warning, error, live-region, progress/task status. |
| `src/app/templates/form/` | Field frame, property control row, range/value-control row, commit/apply controls. |
| `src/app/templates/layout/` | Responsive shell helpers, scroll shells, overlay measurement, stacking layer constants. |
| `src/app/templates/panel/` | Bottom-panel slots, rail sections, utility summary, panel headers/actions. |
| `src/app/templates/vocab/` | Taxonomy row/cell renderers, badges, swatches, term labels. |

## Phase 0: Freeze Inventory And Claims

### DOCS-0: Template Inventory Matrix

Dependencies: none.

Owned files:

- `docs/UI-REMEDIATION-MATRIX.md`

Instructions:

- Create a matrix that maps every `KIT-*`, `FRAME-*`, `UI-*`, `MAP-*`, `SIDE-*`, and
  `DOC-*` finding in `REMEDIATION.md` to an owning implementation node in this plan.
- Include target files, browser acceptance requirements, and test expectations.
- Mark duplicate compact findings at the end of `REMEDIATION.md` as covered by detailed
  findings in the matrix, without editing `REMEDIATION.md`.

Acceptance:

- Every active UI finding has one implementation owner and one verification owner.
- No file is claimed by two parallel nodes.

## Phase 1: Shared Substrate

Phase 1 is mostly sequential because shared primitives and tokens define the contract
surface that later agents consume.

### KIT-1: UI Primitive Hardening

Dependencies: `DOCS-0`.

Findings: `RUN-1`, `RUN-4`, `KIT-1` through `KIT-6`, `KIT-16`, `KIT-18`, `KIT-19`,
`FRAME-40`, `FRAME-49`, `FRAME-52`.

Owned files:

- `src/app/ui/**`
- New `src/app/templates/action/**`
- New `src/app/templates/disclosure/**`
- New `src/app/templates/feedback/**`
- New `src/app/templates/form/**`
- Focused primitive tests under `tests/unit/`

Instructions:

- Convert Radix trigger/content wrappers that compose refs to `React.forwardRef`.
- Normalize primitive import paths and portal/provider ownership.
- Add compact density variants for controls that are reused in rails, drawers, tables,
  and overlays.
- Replace native-title-only help patterns with reusable tooltip/help contracts.
- Add action-button primitives for icon-only, close, sort, transport, reorder, reset,
  and unavailable actions.
- Add field-frame and accessible label/help/error wiring templates.
- Add technical-detail copy/reveal and contextual-help templates.

Acceptance:

- No ref warnings in composed Radix trigger paths.
- Primitive files expose direct app-local wrappers for installed Radix/shadcn-style tools
  used by the UI sweep.
- New primitives cover accessible labels, descriptions, disabled reasons, compact
  density, and keyboard/focus states.

### TOKENS-1: Responsive Geometry, Theme, Motion, And Stacking

Dependencies: `DOCS-0`.

Findings: `KIT-7`, `KIT-9` through `KIT-15`, `KIT-17`, `FRAME-19`, `FRAME-20`,
`FRAME-32`, `SHELL-1`, `SIDE-1`, `SIDE-9`.

Owned files:

- `src/app/styles/index.css`
- `src/app/theme/AccessibleMapGraphColor.ts`
- `src/app/theme/BuildPaletteArtifact.ts`
- `src/app/theme/CategoricalColor.ts`
- `src/app/theme/ColorSeed.ts`
- `src/app/theme/ColorSeedPicker.tsx`
- `src/app/theme/HueTemperature.ts`
- `src/app/theme/MapTemperatureRoles.ts`
- `src/app/theme/RoleSchemaRegistry.ts`
- `src/app/theme/iridisEngine.ts`
- `src/app/theme/leadographyRoleSchema.ts`
- `src/app/theme/paletteTypes.ts`
- New `src/app/templates/layout/**`
- Theme and token tests under `tests/unit/`

Instructions:

- Define responsive geometry tokens for rails, bottom drawer, overlays, chart heights,
  table columns, compact controls, and toast viewport.
- Define stacking layer tokens for modal, command/search, popover/dropdown/select,
  tooltip, toast, stage overlay, map control, graph inspector, and Myrm surfaces.
- Normalize theme-token lifecycle between static CSS, `#iridis-vars`, runtime palette
  roles, portal-mounted overlays, charts, map, graph, sidebars, and Myrm.
- Remove non-zero letter spacing from shared type roles unless a documented visual-asset
  exception exists.
- Add reduced-motion tokens for spinners, overlays, tooltip/dialog/dropdown transitions,
  map pulses/trips, and Myrm mood FX.
- Make `ColorSeedPicker` responsive in the right rail and use sidebar theme roles.

Acceptance:

- Sidebars, bottom panels, overlays, charts, map, graph, and Myrm repaint correctly
  after seed changes.
- Generic `background`/`border` roles are not used where sidebar-specific roles exist.
- Geometry and stacking use named tokens or templates, not ad hoc per-surface constants,
  except where a documented renderer constraint applies.

### STATE-1: UI State Ownership And Shell State

Dependencies: `DOCS-0`.

Findings: `FRAME-30`, `FRAME-36`, `FRAME-44`, `SHELL-2`.

Owned files:

- `src/app/machine/AppStateType.ts`
- `src/app/machine/AppEvent.ts`
- `src/app/machine/AppMachine.ts`
- `src/app/machine/BottomTab.ts`
- `src/app/machine/BottomTabType.ts`
- `src/app/react/**`
- State tests under `tests/unit/`

Instructions:

- Classify UI state as FSM navigation, reload-stable preference, remount-stable view
  cache, assistant memory, dismissible result, ephemeral disclosure, or transient local
  input.
- Add live shell state only for UI that is rendered by the shell. Do not preserve stale
  `ui.sidebarOpen` or `ui.commandOpen` claims unless the corresponding UI exists.
- Define the substrate side of analytical view-state ownership; `DATA-1` owns the
  table/list adapter and surface adoption side of `FRAME-44`.
- Add visible reset/clear/remount expectations for template families that persist state.

Acceptance:

- The rendered shell and `AppState.ui` agree.
- Command/search, sidebar visibility, bottom tabs, result dismissals, table views,
  legend open state, and local input buffers have documented ownership variants.

### DATA-1: Table, Row, Result, And View-State Substrate

Dependencies: `KIT-1`, `STATE-1`.

Findings: `KIT-2`, `FRAME-2`, `FRAME-10`, `FRAME-23`, `FRAME-24`, `FRAME-33`,
`FRAME-43`, `FRAME-44`, `FRAME-51`, `FRAME-55`, `FRAME-57`, `FRAME-58`, `FRAME-59`,
`UI-4`.

Owned files:

- `src/app/react/tableView.ts`
- `src/app/machine/TableViewStateType.ts`
- `src/app/panels/SortableHeader.tsx`
- `src/app/panels/DataExportButton.tsx`
- `src/app/lib/DataExport.ts`
- `src/app/lib/DataGroup.ts`
- `src/app/lib/DataSort.ts`
- `src/app/lib/NumericFormat.ts`
- `src/app/lib/Pluralize.ts`
- `src/app/lib/PocketLabel.ts`
- New `src/app/templates/data/**`
- New `src/app/templates/chart/**`
- Data/table/chart tests under `tests/unit/`

Instructions:

- Create table/list density contracts that can use TanStack where useful and a compact
  row/list fallback where a true table is not appropriate.
- Route sorting, pagination/windowing, filters, row selection, and result dismissal
  through shared view-state adapters.
- Add reusable result-section, result-context strip, result-window footer, row/cell
  action, table-cell value formatting, and chart data-equivalent templates.
- Preserve existing export behavior while moving export placement into template slots.

Acceptance:

- Analytical tables share sort affordance, density, wrapping/truncation, column metadata,
  keyboard semantics, and view-state ownership.
- Chart surfaces expose data equivalents and non-pointer action paths.
- Result windows and export scope are visible and consistent.

### VOCAB-1: Taxonomy, Badges, Swatches, And Term Labels

Dependencies: `KIT-1`, `TOKENS-1`.

Findings: `FRAME-14`, `FRAME-35`, `FRAME-39`, `FRAME-61`.

Owned files:

- `src/app/vocab/**`
- `src/app/panels/VendorVocabulary.ts`
- New `src/app/templates/vocab/**`
- Vocabulary and taxonomy tests under `tests/unit/`

Instructions:

- Promote tier, severity, provider status, vendor/source type, experiment analysis type,
  ontology class, and relationship kind into reusable UI taxonomy contracts.
- Each contract owns display order, severity order, serialization order, label, meaning,
  action copy, color/swatch/badge mapping, selected/disabled state, compact table-cell
  rendering, legend row rendering, threshold copy, and Myrm narration vocabulary.
- Keep existing vocabulary helpers as the canonical source when they already exist;
  extend them instead of adding parallel lookup maps.

Acceptance:

- Equivalent taxonomy values render with the same order, color, copy, and state across
  filters, legends, panels, charts, table cells, evidence facts, summaries, graph/map
  layers, and Myrm narration.

## Phase 2: Shared Frames And Shell

### SHELL-1: App Shell, Rails, Drawers, Command/Search

Dependencies: `KIT-1`, `TOKENS-1`, `STATE-1`.

Findings: `SHELL-1`, `SHELL-2`, `FRAME-16`, `FRAME-22`, `FRAME-50`, `MAP-3`.

Owned files:

- `src/app/App.tsx`
- `src/app/main.tsx`
- `src/app/panels/ToastHost.tsx`
- New command/search template files under `src/app/templates/action/` or
  `src/app/templates/panel/`
- Shell/browser tests under `tests/unit/`

Instructions:

- Add responsive shell modes for desktop, narrow desktop, tablet, and mobile.
- Add global shell/header/command affordances only where backed by live state.
- Clamp toast viewport and align to stacking tokens.
- Ensure side rails and bottom drawer have usable internal scroll shells at narrow
  widths.

Acceptance:

- The primary app shell remains usable without clipped rails, inaccessible tabs, or
  drawer content that assumes desktop width.
- Global command/search and shell state match rendered UI.

### PANEL-1: Bottom Panel And Rail Template Shells

Dependencies: `KIT-1`, `TOKENS-1`, `DATA-1`.

Findings: `FRAME-1`, `FRAME-3`, `FRAME-4`, `FRAME-7`, `FRAME-8`, `FRAME-9`,
`FRAME-11`, `FRAME-15`, `FRAME-25`, `FRAME-27`, `FRAME-28`, `FRAME-37`, `FRAME-42`,
`UI-1`, `UI-2`, `UI-3`, `UI-8`.

Owned files:

- `src/app/panels/BottomPanelLayout.tsx`
- `src/app/panels/BottomTabBar.tsx`
- `src/app/panels/PanelHeader.tsx`
- `src/app/panels/PanelUtilityBox.tsx`
- `src/app/panels/AccordionSection.tsx`
- New `src/app/templates/panel/**`
- New shared feedback templates under `src/app/templates/feedback/**` not already owned
  by `KIT-1`
- Bottom-panel tests under `tests/unit/`

Instructions:

- Define bottom-panel slots for header/action, result context, utility summary, state
  surface, chart pane, table/list body, file-output action, and result-window footer.
- Define rail section templates with shared heading, action, status, density, and scroll
  treatment.
- Remove low-value repeated bars by moving actions such as export into the primary
  result/question/header frame.
- Keep card nesting out of page sections; cards are for repeated items, modals, and
  framed tools only.

Acceptance:

- Bottom panels use the same layout anatomy and remain internally responsive.
- Similar rail and drawer sections share heading/action/status/density framing.

### FORM-1: Property, Field, Range, And Commit Controls

Dependencies: `KIT-1`, `DATA-1`, `VOCAB-1`.

Findings: `FRAME-5`, `FRAME-17`, `FRAME-41`, `FRAME-45`, `FRAME-46`, `FRAME-48`,
`FRAME-53`, `SIDE-3`, `SIDE-4`, `SIDE-7`.

Owned files:

- `src/app/panels/DrilldownControlsPanel.tsx`
- `src/app/panels/DemoDataPanel.tsx`
- `src/app/panels/TuningPanel.tsx`
- `src/app/panels/DurationField.ts`
- `src/app/ui/DualSlider.tsx`
- `src/app/ui/MultiSelect.tsx`
- New `src/app/templates/form/**` not already owned by `KIT-1`
- Field/property tests under `tests/unit/`

Instructions:

- Implement the normalized property-control element:
  `[label] [type] [sort] [toggle]` followed by type-dependent controls.
- Apply it to filterable, groupable, and sortable drilldown properties.
- Convert demo and tuning range controls to shared slider/range/value-control frames.
- Add commit/apply semantics where a control needs staged changes; keep immediate
  controls visibly immediate.
- Add secure-input framing for credential fields used by Myrm config.

Acceptance:

- Drilldown controls are organized by property, not scattered by control type.
- Demo, tuning, drilldown, and Myrm config fields share label/help/error/commit density
  and accessible field binding.

## Phase 3: Parallel Surface Adoption

Phase 3 nodes run in parallel after their dependencies are green. They do not edit
shared substrate files.

### SURFACE-LEFT: Left Rail Workflow And Import Flow

Dependencies: `SHELL-1`, `PANEL-1`, `FORM-1`, `DATA-1`.

Findings: `UI-3`, `SIDE-4`, `SIDE-5`, `SIDE-6`, `FRAME-4`, `FRAME-28`, `FRAME-50`.

Owned files:

- `src/app/panels/LeftPanel.tsx`
- `src/app/panels/UploadPanel.tsx`
- `src/app/panels/SourceConfirmPanel.tsx`
- `src/app/panels/SchemaMappingPanel.tsx`
- `src/app/panels/MappingSkipCheck.ts`

Instructions:

- Apply rail section, pending-work item, file/drop-zone activation, source confirmation,
  schema mapping table/list, technical-detail, and first-run/no-data templates.
- Preserve ingest/source/mapping behavior.

Acceptance:

- Left rail content remains usable at the minimum rail width and mobile drawer width.
- Upload and schema mapping use shared Button/label/table/list patterns.

### SURFACE-INSIGHTS: Ask And Insights

Dependencies: `PANEL-1`, `DATA-1`, `VOCAB-1`.

Findings: `UI-2`, `FRAME-2`, `FRAME-12`, `FRAME-16`, `FRAME-26`, `FRAME-43`,
`FRAME-58`.

Owned files:

- `src/app/panels/AskPanel.tsx`
- `src/app/panels/InsightChart.tsx`
- `src/app/panels/InsightChartData.ts`

Instructions:

- Move export and result actions into the primary ask/result frame.
- Use result-section, chart shell, chart data-equivalent, row/cell action, and command
  launcher templates.
- Preserve query and drilldown dispatch behavior.

Acceptance:

- The Insights tab has no repeated low-value header/action bars.
- Chart and table/list equivalents remain aligned and accessible.

### SURFACE-ANALYTICS-A: Pockets, Rejects, Anomalies, Data Gaps

Dependencies: `PANEL-1`, `DATA-1`, `VOCAB-1`.

Findings: `FRAME-2`, `FRAME-7`, `FRAME-10`, `FRAME-12`, `FRAME-14`, `FRAME-24`,
`FRAME-26`, `FRAME-43`, `FRAME-44`, `FRAME-55`, `UI-4`.

Owned files:

- `src/app/panels/PocketsPanel.tsx`
- `src/app/panels/RejectPanel.tsx`
- `src/app/panels/RejectChart.tsx`
- `src/app/panels/RejectChartData.ts`
- `src/app/panels/AnomalyPanel.tsx`
- `src/app/panels/AnomalyChart.tsx`
- `src/app/panels/AnomalyChartData.ts`
- `src/app/panels/DataGapPanel.tsx`
- `src/app/panels/DataGapChart.tsx`
- `src/app/panels/DataGapChartData.ts`

Instructions:

- Adopt shared result sections, utility summaries, chart shells, data-equivalent rows,
  taxonomy cells, row actions, table/list density, and analytical view-state adapters.
- Preserve filtering, drilldown projection, and export scope.

Acceptance:

- These four analytical panels share row/action/chart/table/result framing.
- No local table/list/chrome frame remains for a concept with a shared template.

### SURFACE-ANALYTICS-B: Experiments, Timeline, Tuning

Dependencies: `PANEL-1`, `FORM-1`, `DATA-1`, `VOCAB-1`.

Findings: `UI-5`, `UI-7`, `FRAME-12`, `FRAME-23`, `FRAME-26`, `FRAME-44`, `FRAME-45`,
`FRAME-51`, `FRAME-53`.

Owned files:

- `src/app/panels/ExperimentsPanel.tsx`
- `src/app/panels/ExperimentsChart.tsx`
- `src/app/panels/ExperimentsChartData.ts`
- `src/app/panels/ExperimentsWindow.ts`
- `src/app/panels/ExperimentDeepLink.ts`
- `src/app/panels/TimelinePanel.tsx`
- `src/app/panels/TimelineChart.tsx`
- `src/app/panels/TimelineChartData.ts`
- `src/app/panels/DateRangeScrubber.tsx`
- `src/app/panels/TripsToggle.tsx`
- `src/app/panels/TuningPanel.tsx`

Instructions:

- Remove repeated per-analysis experiment chrome by applying result-section and
  result-window templates.
- Normalize timeline/date/trips controls through temporal-control and map/stage toolbar
  contracts.
- Apply field/range/commit templates to tuning.

Acceptance:

- Experiments, timeline, and tuning share chart, result-window, time-control, field,
  and action framing.

### SURFACE-DRILLDOWN: Drilldown Results

Dependencies: `PANEL-1`, `FORM-1`, `DATA-1`, `VOCAB-1`.

Findings: `UI-6`, `SIDE-3`, `FRAME-18`, `FRAME-23`, `FRAME-33`, `FRAME-47`,
`FRAME-57`, `FRAME-58`, `FRAME-59`.

Owned files:

- `src/app/panels/DrilldownPanel.tsx`
- `src/app/panels/DrilldownMetrics.ts`
- `src/app/drilldown/DrilldownScope.ts`
- `src/app/drilldown/ProjectionDrilldown.ts`

Instructions:

- Apply bottom-panel slot shell, metric/fact rows, quantitative signal frame,
  expandable row keyboard behavior, retained-cap/window disclosure, technical-detail
  disclosure, and active-scope context.
- Keep drilldown query semantics unchanged.

Acceptance:

- Drilldown result rows and metrics use shared row/value/signal/result-context framing.
- Expand/collapse is keyboard reachable and has consistent hit-target behavior.

### SURFACE-MAP: Map, Stage, D-Pad, And Canvas Layers

Dependencies: `SHELL-1`, `TOKENS-1`, `DATA-1`, `VOCAB-1`.

Findings: `FRAME-6`, `FRAME-13`, `FRAME-21`, `FRAME-26`, `FRAME-40`, `FRAME-56`,
`FRAME-62`, `MAP-1`, `MAP-2`, `MAP-4`.

Owned files:

- `src/app/map/**`
- `src/app/stage/**`
- `src/app/dpad/**`
- `tests/unit/map-lod-e2e.test.ts`
- `tests/unit/map-render-e2e.test.ts`
- `tests/unit/pocket-grouping.test.ts`
- `tests/unit/bbox-quantizer.test.ts`
- `tests/unit/majority-fit.test.ts`

Instructions:

- Register visible map layers through the canvas layer/readout contract.
- Align legend, stat rail, record-cap chip, renderer-owned controls, D-pad, mode
  controls, timeline/trips controls, and map bottom controls to shared overlay/control
  templates.
- Replace text glyph controls with lucide/action-button patterns.
- Preserve deck.gl/MapLibre rendering behavior and layer memoization constraints.

Acceptance:

- Map overlays are responsive and do not collide at narrow stage widths.
- Every visible map layer has a legend/readout/descriptive contract entry.
- Canvas pointer actions have non-pointer equivalents.

### SURFACE-GRAPH: Graph Canvas, Legend, And Inspector

Dependencies: `SHELL-1`, `TOKENS-1`, `DATA-1`, `VOCAB-1`.

Findings: `FRAME-6`, `FRAME-13`, `FRAME-18`, `FRAME-33`, `FRAME-40`, `FRAME-47`,
`FRAME-56`, `FRAME-62`.

Owned files:

- `src/app/graph/**`
- `tests/unit/graph-legend-render.test.ts`
- `tests/unit/graph-model.test.ts`
- `tests/unit/graph-view-cache.test.ts`
- `tests/unit/graph-view-cache-rehydration-e2e.test.ts`

Instructions:

- Apply canvas layer/readout and legend shell contracts to graph node/edge/tier rows.
- Apply detail-inspector, technical-detail, display-value, focus/keyboard, and responsive
  overlay templates to `GraphInspector`.
- Preserve graph query, cache, and Cosmos interaction behavior.

Acceptance:

- Graph legend and inspector match map overlay framing where concepts are equivalent.
- Graph details have keyboard/data-equivalent access and responsive placement.

### SURFACE-MYRM: Right Rail, Assistant, Config, Reasoning

Dependencies: `SHELL-1`, `PANEL-1`, `FORM-1`, `VOCAB-1`, `TOKENS-1`.

Findings: `FRAME-15`, `FRAME-16`, `FRAME-29`, `FRAME-38`, `FRAME-39`, `FRAME-46`,
`FRAME-47`, `SIDE-2`, `SIDE-8`, `SIDE-9`.

Owned files:

- `src/app/panels/MyrmPanel.tsx`
- `src/app/myrm/**`
- `src/app/onboarding/**`
- `tests/unit/myrm-*.test.ts`
- `tests/unit/onboarding.test.ts`

Instructions:

- Apply right-rail tab, section, chat-frame, provider/config row, assistant identity,
  reasoning trace, technical-detail, credential, command launcher, and guidance/task
  card templates.
- Preserve Myrm capability behavior and deterministic fallback behavior.

Acceptance:

- Myrm tabs remain usable at minimum rail width.
- Chat, config, memory, reasoning, provider readiness, and assistant status surfaces use
  shared frames and sidebar theme roles.

## Phase 4: Cross-Surface Reconciliation

### RECON-1: Integration Sweep

Dependencies: all Phase 3 nodes.

Owned files:

- Shared substrate files only when the integration owner proves a cross-surface contract
  mismatch.
- Focused tests under `tests/unit/`.

Instructions:

- Search for remaining native `title` on actionable controls, text glyph buttons,
  local raw table markup, local panel headers/actions, local chart shells, local
  technical-detail rendering, local disabled-action opacity without reason, and local
  overlay measurement.
- Fix only contract mismatches that cannot be owned by a completed surface node.
- Do not refactor unrelated code.

Acceptance:

- `rg` checks show only documented exceptions for native titles, raw tables, text glyph
  actions, and one-off chart/table shells.
- Whole-sweep gates pass.

### DOCS-1: Remediation Closure And Framework Docs

Dependencies: `RECON-1`.

Findings: `DOC-1`, `DOC-2`, all implemented UI findings.

Owned files:

- `docs/REMEDIATION.md`
- `docs/UI-FRAMEWORK.md`
- `docs/STATUS.md`
- `docs/AUDIT-FINDINGS.md`
- `docs/UI-REMEDIATION-MATRIX.md`

Instructions:

- Update `REMEDIATION.md` in present tense with implemented findings, verified
  exceptions, and browser evidence references.
- Reconcile `UI-FRAMEWORK.md` to live paths, live state, and live template contracts.
- Keep `STATUS.md` verification commands exact and current.
- Do not preserve superseded "future" claims as current guidance.

Acceptance:

- Docs name live files and current state only.
- No doc claims completed verification without a recorded command or browser evidence.

## Phase 5: Browser Acceptance

### QA-1: Responsive Browser Sweep

Dependencies: `DOCS-1`.

Owned files:

- `docs/STATUS.md`
- Browser evidence artifacts if the team stores them in the repo.

Instructions:

- Run the app through the workflows named in the whole-sweep gates.
- Verify desktop, narrow desktop, tablet, and mobile widths.
- Inspect console warnings and runtime errors.
- Capture failures as new findings in `REMEDIATION.md` only if they are real current
  issues after the implementation sweep.

Acceptance:

- Browser evidence covers layout, interactivity, keyboard/focus behavior, responsive
  behavior inside drawers/rails, console cleanliness, theme changes, chart/table
  equivalence, canvas layer/readout parity, and non-pointer fallbacks.

## Parallel Dispatch Waves

### Wave 0

- `DOCS-0`

### Wave 1

- `KIT-1`
- `TOKENS-1`

These two can run in parallel only if `KIT-1` does not edit `src/app/styles/index.css`
or `src/app/theme/**`, and `TOKENS-1` does not edit `src/app/ui/**`.

### Wave 2

- `STATE-1`
- `DATA-1`
- `VOCAB-1`

`DATA-1` can begin only after the `tableView` and AppState ownership decisions in
`STATE-1` are stable. If that dependency is uncertain, run `STATE-1` first.

### Wave 3

- `SHELL-1`
- `PANEL-1`
- `FORM-1`

`FORM-1` can run in parallel with `SHELL-1` and `PANEL-1` after `KIT-1`, `TOKENS-1`,
`DATA-1`, and `VOCAB-1` are available.

### Wave 4

- `SURFACE-LEFT`
- `SURFACE-INSIGHTS`
- `SURFACE-ANALYTICS-A`
- `SURFACE-ANALYTICS-B`
- `SURFACE-DRILLDOWN`
- `SURFACE-MAP`
- `SURFACE-GRAPH`
- `SURFACE-MYRM`

These are the main wall-clock reducers. They are file-disjoint by design. If a surface
agent finds a missing shared contract, it reports the gap to `RECON-1` or the owning
substrate node instead of editing shared files.

### Wave 5

- `RECON-1`
- `DOCS-1`
- `QA-1`

Run sequentially. `RECON-1` fixes code integration issues, `DOCS-1` reconciles docs, and
`QA-1` records browser acceptance.

## Finding-To-Node Summary

Use `docs/UI-REMEDIATION-MATRIX.md` for the complete generated matrix. This summary
lists the primary owner for the largest finding groups:

- `CUR-*`: `QA-1` and `DOCS-1`, with build-warning work outside this UI sweep.
- `RUN-*`: `KIT-1`, with browser verification in `QA-1`.
- `KIT-*`: `KIT-1`, `TOKENS-1`, `DATA-1`, `STATE-1`.
- `FRAME-1` through `FRAME-11`: `PANEL-1`, `DATA-1`, `FORM-1`.
- `FRAME-12`, `FRAME-26`, `FRAME-43`, `FRAME-54`: `DATA-1`, then chart-owning surface nodes.
- `FRAME-13`, `FRAME-21`, `FRAME-56`, `FRAME-62`: `SURFACE-MAP`, `SURFACE-GRAPH`.
- `FRAME-14`, `FRAME-35`, `FRAME-39`, `FRAME-61`: `VOCAB-1`.
- `FRAME-15`, `FRAME-29`, `FRAME-38`: `SURFACE-MYRM`, with feedback primitives from `KIT-1`.
- `FRAME-16`, `FRAME-22`, `FRAME-50`: `SHELL-1` and relevant surface nodes.
- `FRAME-17`, `FRAME-41`, `FRAME-45`, `FRAME-46`, `FRAME-48`, `FRAME-53`: `FORM-1`.
- `FRAME-18`, `FRAME-33`, `FRAME-47`, `FRAME-57`, `FRAME-58`, `FRAME-59`: `DATA-1`,
  `VOCAB-1`, `SURFACE-DRILLDOWN`, `SURFACE-GRAPH`.
- `FRAME-19`, `FRAME-20`, `FRAME-32`, `FRAME-34`, `FRAME-37`: `TOKENS-1`, `PANEL-1`.
- `FRAME-23`, `FRAME-24`, `FRAME-30`, `FRAME-36`, `FRAME-44`: `STATE-1`, `DATA-1`.
- `UI-*`: `PANEL-1`, `SURFACE-*`.
- `MAP-*`: `SURFACE-MAP`.
- `SIDE-*`: `SHELL-1`, `FORM-1`, `SURFACE-LEFT`, `SURFACE-MYRM`, `TOKENS-1`.
- `DOC-*`: `DOCS-1`.
