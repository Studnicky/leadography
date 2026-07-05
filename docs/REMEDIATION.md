# Leadography — Plan/Code Reconciliation Remediation

> The plan docs (PRD, TRD, ARCHITECTURE, INGEST-PIPELINE, GRAPH-STORE, FRONTEND)
> were written as the aspirational design and drifted from what was built. This is
> the tracker for closing every gap — both correcting the docs and building the
> infrastructure they describe. Source of truth is the working tree; where doc and
> code disagree, code wins unless a phase below explicitly builds the missing code.

## Decisions (locked)

- **Graph store tiers — DEFERRED.** `TieredGraphStore.threeTier` (N3 hot + Oxigraph
  warm + Fuseki cold) is future work. `oneTier` (N3, in-browser) is the only tier.
  Docs mark threeTier deferred, not present.
- **`@studnicky/*` primitives — IMPORT** (published on GitHub Packages, v3.x / 0.28.x):
  `concurrency`, `resilience`, `timing`, `context`, `sample-buffer`, `types`,
  `dagonizer-patterns-flow`, `dagonizer-store-indexeddb`. Adopt them, replacing the
  less-mature ad-hoc implementations wholesale.
- **`@noocodec/bot-graph` / `bot-sparql` — PORT.** Both are `private`/unpublished and
  will not be consumable soon. The graph store already exists locally (`src/graph/`);
  only `SparqlBuilder` (from `bot-sparql`) needs porting into the repo and adapting.
- **All DAG nodes already extend Dagonizer base classes** (`ScalarNode`/`MonadicNode`,
  `DecisionNode`) — no handrolled nodes. No work needed there. The pipeline work is the
  EventBus lifecycle and decoupling embedding.
- **Front-end is live.** The application has the FSM-driven front end, worker bridge,
  schema mapping, data gaps, experiments, insights, maps, graph, drilldown, Myrm, theme
  controls, charts, and persistence surfaces. Current frontend remediation is not a
  greenfield build; it is the shared-template, responsive, accessibility, browser-smoke,
  and documentation reconciliation pass tracked below.
- **`maplibre-gl`, `@deck.gl/mapbox` — KEEP.** The 2D renderer intentionally uses a
  MapLibre vector-tile basemap with deck.gl `MapboxOverlay`; 3D remains deck.gl
  `_GlobeView`. Older pure-deck basemap work is superseded by the current renderer.

## Data residency (answer to "is all our data in the graph?")

No. The N3 graph holds canonical record quads plus provenance; the fold accumulator,
vector index, keyword index, configuration, LLM settings, onboarding state, and Myrm
context are separate runtime stores. Browser persistence uses IndexedDB-backed worker
snapshots/checkpoints with in-memory fallback where IndexedDB is unavailable. Ingest
checkpoints are session-scoped. All browser-stored app state expires after 24 hours:
localStorage values are stored in expiry envelopes, and worker snapshots store expiry
metadata. Clear-data owns the wipe path for persisted fold, graph, vector, keyword,
checkpoint, and UI session state.
Release confidence still requires the browser acceptance smoke in CUR-4.

---

## Current remediation tracker — July 4, 2026

This section is the active tracker for the current audit pass. The historical phase
record below remains context for substrate work. Current remediation is UI- and
verification-focused: the live code is the source of truth, and every item below needs
code inspection plus browser acceptance before release.

Implementation dispatch for the UI sweep lives in
[UI-REMEDIATION-IMPLEMENTATION.md](./UI-REMEDIATION-IMPLEMENTATION.md). Use this file
as the findings tracker; use the implementation plan for phase order, shared substrate
work, and file ownership boundaries.

### Current open-work classification

| Class | Items |
| --- | --- |
| Open release blockers | CUR-4 browser acceptance smoke, CUR-5 remote/Pages deploy setup. |
| Open runtime checks | Persisted hydrated Drilldown browser re-drive; RUN-4 primitive-wide ref consistency outside the observed overlay path. |
| Open UI remediation | `KIT-*`, `FRAME-*`, `UI-*`, `MAP-*`, `SIDE-*`, and `DOC-*` findings that are assigned in `UI-REMEDIATION-IMPLEMENTATION.md`. |
| Closed in current code | Drilldown source-of-truth data control, Myrm control-plane commands, direct color seed picker, LLM backend initial state, charted drilldown consumers, RDF-star graph hydrate, 24-hour browser persistence expiry, tests TypeScript coverage, Gemini Nano Prompt API adapter coverage, Vite chunk remediation, local verification gate. |
| Superseded docs/plans | Historical audit sections, onboarding cold-run observations, graph-explorer build plan, and stale UI-framework wave claims. Current-state sections and this tracker supersede them. |
| External to this repo | Release remote/Pages owner action. |

### Verification and release blockers

#### CUR-1 — Local verification gate

**Status:** CLOSED for the current working tree.

**Evidence:** July 4, 2026 local gate: `npm run typecheck:app`, `npm run typecheck`,
`npm run typecheck:tests`, `npx litany lint`, focused drilldown/router tests 93/93, focused
Myrm/control-plane tests 166/166, focused Myrm e2e tests 91/91, focused hydrate and
drilldown tests 122/122, focused Myrm/browser smoke tests 29/29, persistence and
memory tests 60/60, Gemini Nano adapter contract tests 2/2, SegmentFoldGather
accumulator/series-cap regression tests 10/10, and `npm run build` pass. The package
test path is serialised and the accumulation count-refresh OOM blocker is closed.

**Remediation:** Keep `STATUS.md`, `AUDIT-FINDINGS.md`, and this tracker aligned when
the gate changes.

**Acceptance criteria:** No document claims a test count that is not from the current
working tree.

#### CUR-2 — `tests/` is outside TypeScript project coverage

**Severity:** S1 fixture drift risk.

**Status:** CLOSED for the current working tree.

**Evidence:** `tsconfig.tests.json` covers `tests/**/*.ts`, and
`npm run typecheck:tests` passes. The gate catches fixture drift for worker protocol,
drilldown payloads, semantic hits, generator options, and app-event memory traces.

**Remediation:** Keep `npm run typecheck:tests` in the local gate with
`npm run typecheck` and `npm run typecheck:app`.

**Acceptance criteria:** Test fixture shape drift fails at compile time.

#### CUR-3 — Production build warning ownership

**Status:** CLOSED.

**Evidence:** `npm run build` succeeds. Browser-externalized `node:fs`/`node:url`
warnings from `src/semantic/SqliteVecStore.ts`, the luma/deck WebGL circular chunk
warning, the mixed static/dynamic import warning for `src/app/lib/StreamDownload.ts`,
the generated CSS optimizer warning, manual RDF circular chunk edge, and oversized
chunk warning are closed.

**Remediation:** Keep the explicit domain chunk split in `vite.config.ts`: startup,
demo generation, map/globe, graph rendering, charts, Myrm, drilldown, schema,
Dagonizer, SQLite/vector, UI kit, and React vendor code each have owned chunks.

**Acceptance criteria:** Production build emits no circular-chunk or oversized-chunk
warning.

#### CUR-4 — Browser acceptance smoke remains required

**Severity:** S1 release confidence.

**Evidence:** Current code inspection covers many closure paths. The focused
non-layout functional smoke `npx tsx --test tests/unit/browser-functional-smoke.test.ts`
passes 1/1 and drives real worker ingest/drilldown, map mode state for 2D/3D/graph,
guarded graph expansion and clear recovery, Ask semantic command flow, Myrm commands
for bottom tabs/table sorting/theme/export, CSV/JSON/NDJSON serializers, theme
localStorage persistence, and timeline query/playback lifecycle. Live browser evidence
still owns persisted hydrated Drilldown recovery, exact-value menu interaction after
the UI layout pass, responsive widths, and console warnings. The package test path no
longer OOMs on the accumulation suite; Target 4 release confidence still uses the
focused smoke plus live browser acceptance.

**Remediation:** Keep the focused functional smoke in the local gate, then run a live
browser smoke on desktop, narrow desktop/tablet, and mobile width breakpoints. Capture
pass/fail notes in `STATUS.md` or `AUDIT-FINDINGS.md`.

**Acceptance criteria:** Browser smoke coverage includes data load, navigation,
controls, async states, responsive layouts, and console warnings; functional command
coverage stays green in `tests/unit/browser-functional-smoke.test.ts`.

#### CUR-5 — Live Pages URL is pending first deployment

**Severity:** S2 release operations.

**Evidence:** Pages assets, SEO assets, workflow files, and
`scripts/setup-github-pages.sh` exist locally. The target remote is
`git@github.com:Studnicky/leadography.git`, and the target live URL is
`https://studnicky.github.io/leadography/`.

**Remediation:** Run `bash scripts/setup-github-pages.sh Studnicky/leadography` to set
or update `origin`, push local `main`, and configure Pages for GitHub Actions.

**Acceptance criteria:** A live URL serves the current production build.

### Runtime correctness and warnings

#### RUN-1 — React ref warning in overlay/control composition

**Status:** CLOSED for the observed overlay path.

**Evidence:** Chrome smoke reproduced React's function-component ref warning through
`CollapsibleTrigger` / `TooltipTrigger` in `MapOverlayControl` / `MapLegend`. The shared
trigger wrappers now use `React.forwardRef`; a fresh Vite restart and clean Chrome tab
loads without that warning.

**Remediation:** Keep the trigger wrappers on the shared forward-ref path.

**Acceptance criteria:** Browser console is free of function-component ref warnings
through map overlays, graph overlays, accordion sections, and tooltips.

#### RUN-2 — Hydrated Drilldown discovery

**Status:** CLOSED in code; browser acceptance re-drive remains in CUR-4.

**Evidence:** Chrome smoke on a clean demo ingest reaches `Index ready`, 966 pockets,
3,403 mapped leads, 3,464 retained records, 47 available fields, 47 recommended groups,
and exact-value filter controls in the left Drilldown panel. The worker trace for the
loaded-data path returns `selectedGrouping: ["campaignId"]` and 3,464 retained rows.
Persisted hydrate now parses the RDF-star writer output emitted by
`TieredGraphStore.serializeHotToNQuads()` and clears expired/malformed snapshots through
worker persistence metadata. Focused graph hydrate, worker persistence, and drilldown
tests pass 122/122.

**Remediation:** Re-drive a persisted browser reload after the UI layout pass and
confirm the left Drilldown panel repopulates from the restored graph.

**Acceptance criteria:** Persisted reload populates Drilldown discovery for the
966-pocket sample dataset, with exact-value filters and group/sort fields available
through the left panel; hydrate either loads the graph successfully or emits a clear
visible degraded-state toast/status explaining that restored graph/drilldown data is
unavailable.

#### RUN-3 — Legend placement records conflict with current code

**Severity:** S2 documentation/product alignment.

**Evidence:** Current status text records top-right legend placement. Current code passes
`position='left'` in `src/app/map/MapLegend.tsx` and `src/app/graph/GraphLegend.tsx`,
and `src/app/map/MapOverlayControl.tsx` maps that to the left overlay column.

**Remediation:** Decide the product position, apply it consistently to map and graph
legends, and reconcile the status/audit text to match the code.

**Acceptance criteria:** Map and graph legends render in the decided position and the
docs name that position once.

#### RUN-4 — Radix primitive wrappers do not consistently forward refs

**Severity:** S2 framework conformance.

**Evidence:** `Button` is `React.forwardRef`, and the observed overlay path is fixed by
forward-ref support in `TooltipTrigger`, `CollapsibleTrigger`, `DropdownMenuTrigger`,
`DialogTrigger`, and `SelectTrigger`. Several other shared wrappers still need the
primitive-wide audit: `TabsTrigger`, `Checkbox`, `Input`, and related field controls.

**Remediation:** Standardize shared UI primitives around `React.forwardRef`, preserving
the underlying Radix/DOM element types and display names.

**Acceptance criteria:** Shared UI wrappers support ref composition consistently, and
browser smoke covers dropdowns, tabs, tooltips, collapsibles, selects, checkboxes, and
inputs without ref/focus warnings.

### Shared UI toolkit remediation

#### KIT-1 — Help and overflow affordances rely on native `title` inconsistently

**Severity:** S2 framework consistency and accessibility.

**Evidence:** The app has a shared Radix tooltip path (`Tooltip`, `TooltipTrigger`,
`TooltipContent`) and uses it in `AccordionSection`, `StageModeControl`, and `Dpad`.
Other controls still use native `title` for actionable help or status: `MultiSelect`
selected summaries, `MyrmPanel` backend status and refresh, `TimelinePanel` transport
buttons, `MapStatRail` stat actions, `DrilldownControlsPanel` reorder/recommend
actions, and several Demo/Tuning controls. Some of these are not overflow labels:
`DemoDataPanel` and `TuningPanel` place long field explanations on wrapper `title`
attributes, `MyrmPanel` uses native `title` for backend-readiness icons and refresh,
and timeline/drilldown transport/reorder actions use both `aria-label` and `title`
instead of the shared tooltip/help contract.

**Remediation:** Define one help/overflow policy. Use shared tooltips for icon-only
controls, status icons, and action explanations. Reserve native `title` only for
non-essential overflow disclosure when the visible text and accessible name already
carry the interaction. Long field explanations should move into the contextual-help
hierarchy or field-frame help slot rather than hover-only native titles.

**Acceptance criteria:** Icon-only/action/status controls expose help through the shared
tooltip system, keyboard focus shows equivalent help, and native `title` is limited to
documented overflow text cases. Field or workflow instructions are visible,
focus-triggered, or expandable through named help templates, not hidden on native
`title` attributes.

#### KIT-2 — Table primitives do not provide a complete responsive density contract

**Severity:** S2 framework consistency and responsive layout.

**Evidence:** `Table` wraps tables in horizontal overflow, but `TableHead` and
`TableCell` default to `whitespace-nowrap`. `SortableHeader` renders a raw `<th>` with
text arrow glyphs, while `ExperimentsPanel`, `DrilldownPanel`, and
`SchemaMappingPanel` use raw table markup instead of the shared table primitive.
`RejectPanel` is the only analytical panel using `@tanstack/react-table` through the
FSM-backed `tableView()` bridge; experiment and drilldown tables keep local sort state,
and schema mapping uses a fixed three-column raw table in the left rail. The result is a
mix of nowrap overflow, ad hoc wrapping, divergent sort indicators, and table state that
is persistent for one analytical surface but local or unavailable for adjacent ones.

**Remediation:** Extend the shared table toolkit with density/wrapping variants,
sortable header primitives, compact sort icons, column metadata for numeric,
identifier, and long-text fields, and a TanStack/table-view adapter for sorting,
filtering, pagination, and row selection where the surface is an analytical data grid.
Route raw analytical tables through that contract or document the explicit exception
with a responsive row/list fallback.

**Acceptance criteria:** Analytical tables share sort affordances, horizontal overflow,
wrapping/truncation behavior, keyboard semantics, view-state ownership, and compact
responsive variants across Insights, Experiments, Drilldown, Rejects, and Schema
Mapping. Surfaces that cannot use TanStack still use the same table/list density,
column, action, and responsive-row contract.

#### KIT-3 — Icon-only and symbolic actions do not share the lucide/action-button pattern

**Severity:** S2 framework consistency and accessibility.

**Evidence:** `lucide-react` is installed and already used for layers, help, export,
refresh, theme, status, and reset icons. Several action controls still render text
glyphs or local close/sort symbols: `SortableHeader` uses `↑`/`↓`, `Dpad` uses `+`,
`−`, arrows, `⊙`, and `⊞`, `TimelinePanel` uses play/pause/stop glyphs,
`DrilldownControlsPanel` uses arrow glyphs for reorder actions, `ToastHost` uses `×`
for dismiss, and `GraphInspector` uses `×` for close. `DialogContent` already provides
a lucide `XIcon` close pattern, but other closable/interactive surfaces do not reuse it.

**Remediation:** Define shared icon-action primitives for close, dismiss, sort,
reorder, transport, navigation, reset, and fit/center actions. Prefer lucide icons
where available, pair every icon action with the shared tooltip/help policy, and keep
text labels in accessible names rather than visible symbolic glyphs.

**Acceptance criteria:** Icon-only controls use one icon/action-button family with
consistent size, focus, tooltip, pressed/disabled state, and accessible labeling across
tables, map controls, drilldown controls, toasts, inspectors, and dialogs.

#### KIT-4 — Installed overlay and alert primitives are bypassed by manual surfaces

**Severity:** S2 framework conformance and consistency.

**Evidence:** The dependency set includes Radix Dialog, AlertDialog, Popover,
RadioGroup, Avatar, ScrollArea, Tooltip, Select, DropdownMenu, Tabs, Switch, Checkbox,
Slider, and related shared wrappers. The app uses several of these, but AlertDialog,
Popover, RadioGroup, and Avatar have no app-local primitive wrappers, and `Alert`,
`Dialog`, `DialogContent`, `Card`, `skeleton`, and `textarea` wrappers are not used by
the current panels. Confirmation and alert-like surfaces are built locally:
`LeftPanel` clear-data confirmation, `SchemaMappingPanel` all-skipped warning,
`ToastHost` alerts, `MyrmPanel` degraded/error cards, `StageErrorBoundary` retry
fallback, and projection failure messages. `TimelinePanel` also renders its floating
chart as a local absolutely positioned panel instead of an installed Popover/template
path (`src/app/panels/TimelinePanel.tsx:83`), while map and graph legends explicitly
work around missing Popover outside-dismiss behavior with document listeners. Some
surfaces are inline by design, but the app lacks a policy for when to use shared
Alert/Dialog/Card/Popover/RadioGroup primitives versus local panel markup.

**Remediation:** Create a UI-kit adoption matrix for alerts, confirmations, dialogs,
cards, popovers, skeleton/loading, radio/segmented choices, avatars/assistant identity,
and inline messages. Add missing app-local wrappers only when a template family needs
them. Route reusable alert, confirmation, choice, popover/anchored-panel, and
assistant-identity surfaces through shared primitives or document the inline exception
with a named template that composes the primitive styling.

**Acceptance criteria:** Alert-like, confirmation, dialog/popover, card, radio/choice,
assistant-identity, and loading surfaces have an explicit shared primitive/template
path; unused wrappers and installed primitives are either adopted in the relevant UI
families or removed from the app-local kit/dependency set.

#### KIT-5 — Installed form validation stack is not represented in shared form templates

**Severity:** S2 framework conformance and consistency.

**Evidence:** `package.json` includes `react-hook-form`, `@hookform/resolvers`, and
`zod`, while current app scans show no `useForm`, `Controller`, or app-local zod form
schema usage under `src/app`. Editable surfaces such as `AskPanel`, `MyrmPanel`,
`DemoDataPanel`, `TuningPanel`, `SourceConfirmPanel`, `SchemaMappingPanel`, and
`UploadPanel` use local state, direct `onChange`/`onBlur` handlers, and local
error/disabled/help text. The shared `Input`, `Textarea`, `Checkbox`, and `Button`
primitives support `aria-invalid` and disabled/focus styling, but panels do not share a
form-field contract for label, help, validation, dirty, pending, submitted, and error
states. Live validation and correction feedback is split across plain projection error
text in `AskPanel` and `ExperimentsPanel`, an all-skipped inline alert plus disabled
Confirm Mapping in `SchemaMappingPanel`, invalid-but-visible filter options in
`DrilldownControlsPanel`, silent value clamping in `DemoDataPanel`, and degraded/error
alerts in `MyrmPanel`.

**Remediation:** Define shared form section and form field templates for text input,
textarea/chat input, select/dropdown, checkbox/toggle, slider, numeric entry, file
input, and submit rows. Use `react-hook-form`/zod for validation-heavy forms where it
adds value, and keep simple local state only behind the same label/help/error/disabled
visual contract. The template should also own correction text, invalid-but-visible
option state, silent clamp disclosure, submit-disabled reason placement, and projection
error escalation when a field or query needs user correction.

**Acceptance criteria:** Chat/search, API-key/config, demo-data, tuning, source
confirmation, schema mapping, and upload forms share one field/frame grammar for labels,
help text, validation, pending states, disabled states, correction actions, and compact
responsive wrapping.

#### KIT-6 — Installed command/search primitives do not back command-like surfaces

**Severity:** S2 framework conformance and keyboard usability.

**Evidence:** `cmdk` is installed, but current app scans show no command primitive usage
under `src/app`. Command-like or searchable surfaces are assembled locally: Ask query
entry and presets, Myrm command/chat entry, experiment analysis launchers, source/schema
selection lists, multi-select filters, and cross-panel navigation prompts. Some of
these are simple inputs or buttons by design, but the app lacks a template policy for
when a surface should behave like a searchable command list versus a select, tab, menu,
or plain action group.

**Remediation:** Define a command/search template family for searchable palettes,
presets, provider/action launchers, filter pickers, and cross-panel navigation choices.
Adopt `cmdk` where the interaction benefits from filtering and keyboard navigation;
document simple-input or simple-button exceptions so dense panels do not fork the same
search/list affordance. Command result rows should consume the picker-option row
contract for label, metadata, icon/swatch, count, unavailable reason, and raw technical
value instead of creating a separate command-only row grammar.

**Acceptance criteria:** Command-like surfaces share keyboard navigation, filtering,
empty states, loading states, active item styling, compact density, and responsive
popover/sheet behavior, with clear exceptions for simple inputs and fixed action
groups. Command/search rows and select/dropdown/multiselect rows share the same
option-content slots where they represent the same kind of choice.

#### KIT-7 — Inline style and measurement contracts bypass shared layout primitives

**Severity:** S2 framework adoption and responsive consistency.

**Evidence:** Layout and positioning logic is distributed through local
`React.CSSProperties` constants, inline `style={{ ... }}` blocks, and ad hoc
measurement hooks instead of shared template primitives. Examples include
`StageModeControl`, `MainStage`, `StageErrorBoundary`, `Dpad`, `GraphExplorer`,
`GraphInspector`, `MapLibreCanvas`, `LeadoMap`, `ColorSeedPicker`, chart tooltip/tick
styles, and swatch rows in legends and demo-data controls. `MapLegend` and
`GraphLegend` also own repeated floating-panel measurement and outside-click logic with
`window.innerHeight`, `getBoundingClientRect()`, `ResizeObserver`, and document-level
mouse listeners.

**Remediation:** Move repeated style, positioning, measurement, and outside-dismiss
contracts into shared layout/template primitives. Use Tailwind classes, CSS custom
properties, `cva` variants, and shared hooks for overlay clamping, stage fallback
frames, control grids, swatch rows, chart tooltip/tick styling, and dynamic geometry.
Reserve inline styles for values that are inherently data-driven, such as computed
swatch colors, canvas dimensions, or tree indentation.

**Acceptance criteria:** Repeated `React.CSSProperties` blocks and local
floating-panel measurement code are replaced by documented template primitives; any
remaining inline style is data-driven, named in the template contract, and responsive
at desktop, narrow desktop, tablet, and mobile widths.

#### KIT-8 — App-action callbacks do not have one shared action-dispatch contract

**Severity:** S2 framework conformance and interaction consistency.

**Evidence:** `docs/UI-FRAMEWORK.md` defines dispatch sinks only and says handlers are
not drilled through props. Current UI code still threads app-level callbacks through
several equivalent surfaces: `AskPanel` passes `onRowSelect` and `onSortChange` through
`InsightResultBody` into `InsightTable`; chart components expose action callbacks such
as `onLabelSelect`, `onSignalSelect`, `onReasonSelect`, and `onProjectionSelect`;
`SourceConfirmPanel` passes `onSelectionChange` into detection rows; and
`DrilldownControlsPanel` chains `onChange` through type selects, sliders, filters,
granularity controls, sort controls, and exclude-property controls. Some low-level
controlled primitives legitimately need `onChange`, but the current code does not
separate primitive callbacks from app-domain actions in one reusable template contract.

**Remediation:** Define an action-dispatch policy for UI templates. Controlled
primitive components may expose value callbacks, while app-domain rows, charts, CTAs,
import tasks, and drilldown property controls dispatch typed `AppEvent` payloads at
the leaf or use one documented adapter. The template inventory should mark each
interactive family as a dispatch sink, controlled primitive, or framework adapter.

**Acceptance criteria:** App-domain actions are no longer threaded through unrelated
layout components as bespoke callbacks; row selection, sorting, chart drill-ins,
source confirmation, and drilldown property edits share a documented action template or
adapter, while allowed controlled-primitive callbacks are explicitly scoped.

#### KIT-9 — Responsive geometry tokens are encoded as local class strings

**Severity:** S2 responsive consistency and template adoption.

**Evidence:** Fixed and arbitrary geometry appears across shell, panels, overlays, and
controls rather than flowing from template size variants. Examples include the app
shell's `grid-cols-[minmax(180px,260px)_1fr_minmax(200px,300px)]` and
`grid-rows-[1fr_35vh]`, `BottomPanelLayout`'s fixed `w-1/5` utility and `w-1/4`
chart columns, chart containers using `h-48` or `h-56`, `ToastHost` using
`min-w-[320px] max-w-sm`, `GraphInspector` using `max-h-[360px]` and
`w-[min(280px,calc(100vw-24px))]`, `DateRangeScrubber` using `min-w-[300px]` and
multiple fixed label widths, form/select controls using `w-24`, experiment table
columns storing `widthClass: 'w-24'`, and compact controls using local `h-6 w-6`
button geometry. These values control equivalent layout concepts, but they are not
named or governed by one responsive sizing contract.

**Remediation:** Define responsive geometry tokens and template size variants for
shell rails, bottom-drawer utility/chart/table areas, overlay widths, toast viewport,
chart heights, compact controls, table columns, form control widths, and timeline/date
scrubber labels. Prefer container-aware variants where panel interiors need to adapt
independently of the global viewport.

**Acceptance criteria:** Arbitrary width/height/min/max class strings are limited to
shared template modules or explicitly data-driven exceptions; panels, overlays,
charts, and controls use named geometry variants that are browser-verified at desktop,
narrow desktop, tablet, and mobile widths.

#### KIT-10 — Motion and animation behavior does not share one reduced-motion contract

**Severity:** S2 accessibility and interaction consistency.

**Evidence:** Motion is implemented in several unrelated ways. `Spinner` uses the
shared `motion-reduce:animate-none` pattern, but `Skeleton` uses `animate-pulse`
without a reduced-motion variant, and `DialogContent`, `DialogOverlay`,
`TooltipContent`, `DropdownMenuContent`, and `SelectContent` use Radix/Tailwind
enter-exit animation classes without an app-level motion policy. `ColorSeedPicker`
uses the global `seed-dot-shake` keyframe and a local timeout. `MyrmSprite` embeds a
large set of local keyframes, infinite animations, transitions, and a
`requestAnimationFrame` pointer-follow loop. `LeadoMap` drives map fly transitions,
trip animation, and anomaly pulse timing with independent timers/RAF state. These are
all motion or attention cues, but they do not share duration tokens, intensity variants,
pause/reduced-motion behavior, or a template rule for when animation is allowed.

**Remediation:** Define a motion template contract with duration/easing tokens,
attention-cue variants, skeleton/loading variants, map/canvas animation rules, and
`prefers-reduced-motion` behavior. The contract should cover CSS keyframes, Tailwind
animation utilities, Radix enter/exit animations, map/canvas timers, and RAF loops.
Keep domain-specific animation logic where needed, but route visible motion through
named variants such as loading, transient feedback, assistant mood, map pulse, overlay
enter/exit, and guided-attention cue.

**Acceptance criteria:** Visible animation has a documented template owner and
reduced-motion behavior; spinners, skeletons, popovers/dialogs/tooltips, color
feedback, Myrm sprite moods, map pulses/trips, RAF-driven pointer following, and
transient message states use shared duration, intensity, and disable/pause semantics.

#### KIT-11 — Overlay stacking and portal layers do not share one z-index contract

**Severity:** S2 overlay reliability and responsive usability.

**Evidence:** Stacking is split across Radix portals, stage overlays, and local fixed
surfaces. Dialog, dropdown, select, tooltip, and toast surfaces use `z-50`; map/stage
controls, `MapBottomBar`, `MapOverlayControl`, timeline popover, graph inspector, map
legend, graph legend, and Myrm sprite internals use local `z-10`, `z-index`, absolute
positioning, or fixed positioning. Pointer-event pass-through is also local:
`MapBottomBar` sets `pointer-events-none` on the row and restores
`pointer-events-auto` per child. The current tracker covers geometry and measurement,
but not a single layer order for modal, toast, command palette, dropdown, tooltip,
stage overlay, map control, inspector, and assistant surfaces.

**Remediation:** Define shared layer tokens and portal/overlay templates for app-modal,
command palette, toast, popover/dropdown/select, tooltip, stage overlay, map control,
inspector, timeline popover, and assistant FX layers. The template should include
z-index values, pointer-event policy, portal container policy, focus/escape ownership,
and collision behavior at narrow viewports.

**Acceptance criteria:** Modal, toast, command/search, dropdown/select/tooltip,
map/stage controls, legends, inspector, timeline popover, and Myrm surfaces stack in a
documented order with no ad hoc `z-*` or pointer-event policy outside the shared layer
templates, except for documented canvas-internal rendering.

#### KIT-12 — Primitive provider and portal root ownership is not explicit

**Severity:** S2 framework conformance and global UI consistency.

**Evidence:** `docs/UI-FRAMEWORK.md` states that provider-backed kit state is removed
and the only provider in the app tree is `MachineProvider`. The live source mostly
matches that at `AppShell`, but `Tooltip` wraps every individual tooltip in its own
`TooltipProvider`, while `TooltipContent`, `DropdownMenuContent`, `SelectContent`, and
`DialogContent` each instantiate their own Radix portal path
(`src/app/ui/TooltipContent.tsx:13`, `src/app/ui/DropdownMenuContent.tsx:12`,
`src/app/ui/SelectContent.tsx:15`, `src/app/ui/DialogContent.tsx:18`). Those local
choices are reasonable as primitives, but the app has no explicit provider/root
contract for which global primitive policies live at the shell versus inside each
component: tooltip delay, portal container, command-palette root, modal root,
theme-variable inheritance, focus/escape ownership, and collision boundaries are decided
per wrapper or per future implementation. This leaves shared primitives close to the
same concept without one app-level framing rule.

**Remediation:** Define a primitive provider/root ownership contract. Keep app-domain
state in `MachineProvider`, but explicitly classify Radix/providers and portals as
global shell providers, primitive-local providers, or forbidden implicit providers.
The contract should name the default portal container, how portal-mounted content reads
runtime theme variables, when a primitive may portal to `document.body`, and how
viewport collision boundaries are measured for rails, drawers, overlays, and modals.
Centralize tooltip defaults, portal container policy, modal/command root ownership,
focus/escape ownership, and shell integration for future command/search, dialogs,
popovers, and toasts.

**Acceptance criteria:** `Tooltip`, dialog/select/dropdown portals, future command
palette, modal surfaces, and toast/overlay roots follow one documented provider/root
policy. The app shell owns global provider boundaries where needed; primitive-local
providers are limited to documented exceptions; docs and source no longer disagree
about provider ownership.

#### KIT-13 — Theme-token lifecycle is split across static CSS, schema roles, and runtime injection

**Severity:** S1 theme responsiveness and framework conformance.

**Evidence:** `docs/UI-FRAMEWORK.md` defines one palette delivery contract: shadcn and
Tailwind chrome read CSS custom properties from the iridis runtime stylesheet, while
deck.gl reads `AppState.palette.rgba`. The live implementation has the pieces, but their
ownership is not explicit. `src/app/styles/index.css` declares fallback role values in
both `@theme` and `:root`, aliases shadcn `--color-*` variables to app roles, and omits
fallback declarations for generated role families such as `sidebar-*`, tier depth
roles, chart roles beyond static aliases, map roles, heat ramps, and geohash labels.
`leadographyRoleSchema.ts` then defines the canonical role taxonomy and comments that
some roles intentionally match the static CSS names. `AppRuntime` injects a generated
`#iridis-vars` `<style>` element for `applyCssVars` (`src/app/runtime/AppRuntime.ts:282`),
while Radix menu, select, tooltip, and dialog content portals outside the triggering
panel by default. These are all parts of one theme system, but no template or adoption
rule states which roles must have static fallbacks, which roles are runtime-only, which
Tailwind aliases must exist, how portal-mounted content inherits runtime variables, how
null-palette startup behaves, or how docs/source drift is detected.

**Remediation:** Define a theme-token lifecycle contract. Classify each role family as
static fallback, Tailwind alias, runtime CSS variable, deck.gl RGBA role, or
runtime-only data role. Add an explicit source-of-truth map that keeps
`styles/index.css`, `leadographyRoleSchema`, `BuildPaletteArtifact`, and
`docs/UI-FRAMEWORK.md` aligned. Include startup/null-palette behavior, sidebar role
fallbacks, shadcn alias coverage, portal-mounted overlay coverage, map/chart role
coverage, forced-colors/wide-gamut behavior, and a verification path for light/dark
seed changes.

**Acceptance criteria:** Every color role consumed by DOM, shadcn/Tailwind utilities,
map/graph canvas, charts, sidebars, overlays, and assistant surfaces is classified with
one lifecycle owner. Static CSS defaults, Tailwind aliases, runtime `#iridis-vars`
output, and docs name the same role families, and browser acceptance verifies that
theme mode/seed changes update sidebars, bottom panels, portal-mounted menus, selects,
tooltips, dialogs, overlays, charts, map, graph, and Myrm without missing-token
fallbacks.

#### KIT-14 — Global semantic-section CSS bypasses component-owned layout templates

**Severity:** S1 template correctness and responsive layout predictability.

**Evidence:** `src/app/styles/index.css` defines a broad `aside section, footer section`
rule after the Tailwind import, forcing every matching semantic section to
`display:flex`, `flex-direction:column`, `gap:8px`, and `padding:12px 14px`.
Many live panels use semantic `<section>` elements inside the left rail, right rail, and
bottom drawer while also supplying explicit layout classes: `UploadPanel`,
`SourceConfirmPanel`, `SchemaMappingPanel`, `DemoDataPanel`, `DrilldownControlsPanel`,
`EvidenceView`, `AskPanel`, `DrilldownPanel`, `ExperimentsPanel`, and `MyrmPanel`.
Because the selector is structural rather than template-owned, a future section added
for accessibility can silently inherit layout, spacing, and padding that the component
did not request, and utility classes on the section have to fight the global cascade
instead of flowing from the owning template.

**Remediation:** Remove layout-bearing global element selectors from the app CSS and
replace them with named rail-section, drawer-section, inspector-section, and
semantic-region template classes. Keep global CSS for reset, font roles, token fallback,
scrollbar treatment, and documented keyframes only. Components that need section
spacing should opt into a template class or shared component instead of relying on
ancestor/tag selectors.

**Acceptance criteria:** Semantic `<section>` elements can be added for landmarks or
headings without changing layout unless they opt into a named template. Rail, drawer,
Myrm, import, evidence, chart, and drilldown sections get spacing/padding from shared
section templates, and `src/app/styles/index.css` contains no layout-bearing
`aside section` or `footer section` selectors.

#### KIT-15 — Type-role specificity forces important overrides in state variants

**Severity:** S2 framework conformance and reusable variant reliability.

**Evidence:** `src/app/styles/index.css` defines global `.type-section`, `.type-label`,
`.type-value`, and `.type-hint` classes with color and typography rules. Components then
need Tailwind important modifiers to make state variants win over those role classes.
`BottomTabBar`, `MyrmPanel`, accordion/disclosure headings, alert text, muted metadata,
compact action links, and anomaly severity labels use important text-color utilities to
override type-role color. These are not isolated stylistic choices: they show that
typography role classes, visual state classes, and component variants have no shared
cascade contract.

**Remediation:** Define a typography/state variant contract that removes the need for
component-local important modifiers. Keep type roles responsible for font family,
size, weight, case, and tracking, and route color/state through template variants,
data attributes, CSS variables, or component-owned classes with predictable cascade
order. Add variants for active tab, hoverable section heading, severity text, muted
metadata, link/action text, disabled text, and selected text.

**Acceptance criteria:** Tab triggers, accordion/disclosure headings, alert/error text,
severity badges, compact links, metadata values, and selected/active rows use named
type/state variants without Tailwind `!` color overrides. Any remaining important
modifier is documented as a primitive-level exception with an owning template.

#### KIT-16 — UI primitive module paths do not share one import contract

**Severity:** S2 framework conformance and primitive-maintenance reliability.

**Evidence:** The app uses an explicit `.js` import style through most application
code, but `src/app/ui/` mixes extensionless local imports with explicit `.js` imports.
Most primitive wrappers import `cn` as `../lib/cn` while `MultiSelect` imports
`../lib/cn.js`; `DialogContent`, `SelectContent`, `ScrollArea`, and `Tooltip` import
sibling primitive wrappers without `.js`, while `MultiSelect` imports sibling wrappers
with `.js`. `tsconfig.app.json` typechecks `src/app` with bundler resolution, so this
does not immediately prove a runtime failure, but it means the UI-kit substrate has a
different module-path convention than the app surfaces that consume it. That weakens
the primitive adoption contract and makes future generated/wrapped primitives harder
to audit consistently.

**Remediation:** Define one module-path/export contract for app UI primitives and apply
it to all files in `src/app/ui/`. The contract should cover sibling primitive imports,
`cn` imports, generated shadcn/Radix wrapper conventions, and whether extensionless
imports are accepted only inside generated primitive files or normalized everywhere.

**Acceptance criteria:** `src/app/ui/` uses one documented import style for local
primitive-to-primitive imports and `cn` imports. Any exception is documented as a
generator-owned convention, and future primitive additions can be checked mechanically.

#### KIT-17 — Shared typography roles encode non-zero letter spacing

**Severity:** S2 design-system conformance and cross-surface readability.

**Evidence:** The shared typography layer is supposed to be the reusable text template
for compact headers, labels, tabs, legends, and table headings, but it currently
normalizes non-zero tracking instead of avoiding it. `src/app/styles/index.css` sets
`letter-spacing: 0.06em` on `h3` and `letter-spacing: 0.08em` on `.type-section`.
Reusable surfaces then inherit or repeat that treatment across bottom tabs, right-rail
tabs, panel headers, accordion headings, chart titles, table headers, and inspector
sections. Additional local instances still appear in `TuningPanel` cluster headings
(`tracking-[0.08em]`), `vocab/Legend` (`tracking-wider`), `DropdownMenuShortcut`
(`tracking-widest`), `AlertTitle` (`tracking-tight`), and `StageModeControl`'s inline
`letterSpacing: '0.08em'`. This means even components that correctly reuse the shared
type roles inherit a text treatment that is not governed by a zero-letter-spacing
contract.

**Remediation:** Add a zero-letter-spacing typography contract to the UI kit. Remove
letter spacing from the shared heading/type roles and replace local `tracking-*` or
inline `letterSpacing` usage with named typography variants that keep `letter-spacing:
0`. If a highly specialized canvas or data-visual mark ever needs tracking, document it
as a visual-asset exception rather than a general UI text template.

**Acceptance criteria:** App UI text templates, including headings, tabs, legends,
table headers, alerts, shortcuts, compact control labels, and stage controls, render
with `letter-spacing: 0`. Searches for `letter-spacing`, `letterSpacing`, and
`tracking-` under `src/app` return no UI text usage except documented visual-asset
exceptions.

#### KIT-18 — Form primitives do not expose one compact density contract

**Severity:** S2 primitive consistency and panel-density reliability.

**Evidence:** The app has shared `Button`, `Input`, `SelectTrigger`, `Switch`,
`Checkbox`, `DualSlider`, and `MultiSelect` primitives, but their density APIs are
uneven. `Button` has `default`/`sm`/`icon`, `SelectTrigger` has `default`/`sm`, while
`Input`, `Textarea`, `Switch`, and `Checkbox` expose no size variant. The installed
variant stack is only partially used: `Button`, `Badge`, and `Alert` use
`class-variance-authority`, while most form/control wrappers still compose static class
strings plus caller overrides. The panels then patch primitive geometry and type
locally: `MyrmPanel` sets API-key/model `Input`
controls to `h-6 type-value` and `SelectTrigger` to `h-6 type-value`; `TuningPanel`
sets number inputs to `h-7` and retained-cap input to `w-24 h-7`; `DemoDataPanel`
sets platform percentage inputs to `w-14 h-8`, row-count inputs to `h-8`, and format
selects to `w-24`; `DrilldownControlsPanel`, `DateRangeScrubber`, `RejectPanel`,
`AccordionSection`, `TimelinePanel`, `TripsToggle`, and map/graph legends each add
local compact button/control dimensions. Range-like controls add another local density
variant: Demo and Tuning native range inputs use `w-full accent-[var(--primary)]`,
Myrm memory uses range `Input` with `h-6 px-0`, Timeline uses a `DualSlider` with
`w-32`, Date Range uses a `DualSlider` inside a fixed-width overlay, and Drilldown
bucket sliders use the shared slider without a shared range-row density. These are not
domain-specific sizes; they are the same compact rail, drawer, overlay, and
table-control densities repeated without a primitive-level contract.

**Remediation:** Add a shared compact-density API to the form/control primitives and
their field-frame templates. Define named density variants for rail controls, bottom
drawer controls, overlay pills, table-row actions, icon-only actions, and full-size
forms, using the existing `cva`/`cn` path where a primitive needs a variant surface.
Route local `h-*`, `w-*`, `text-[Npx]`, and `type-*` overrides through those variants
unless the value is genuinely data-driven.

**Acceptance criteria:** `Input`, `Textarea`, `SelectTrigger`, `Button`, `Switch`,
`Checkbox`, `DualSlider`, `MultiSelect`, and field-frame wrappers expose compatible
density variants. Panels no longer set repeated `h-6`, `h-7`, `h-8`, `w-14`, `w-24`,
`w-32`, `text-[Npx]`, `accent-[var(--primary)]`, or `type-value` overrides directly on
primitives for ordinary compact controls; remaining overrides are documented as
template-owned exceptions.

#### KIT-19 — Field templates do not own accessible label and help wiring

**Severity:** S1 form accessibility and template correctness.

**Evidence:** Shared primitives expose `Label`, `Input`, `SelectTrigger`, `Switch`,
`Checkbox`, `DualSlider`, and `MultiSelect`, but most field rows do not bind those
pieces through one semantic field contract. `DemoDataPanel` renders visible `Label`
nodes for sliders and inputs, then labels the actual native range controls with
separate `aria-label` strings and places explanatory copy in native `title` attributes;
only the gzip checkbox uses `htmlFor`. `TuningPanel` renders visual labels next to
checkbox, numeric, enum, and string controls, but the checkbox labels have no `id` /
`htmlFor` pairing and number/string inputs often rely on `aria-label` or no explicit
programmatic name. `DrilldownControlsPanel` has visual `Label` rows around selects,
dual sliders, switches, and multiselects without a consistent generated id,
`aria-describedby`, or invalid/error slot. `MyrmPanel` mixes `Label htmlFor` for the
no-LLM toggle with raw `<label>` wrappers for API-key/model fields and local hint text.
`MultiSelect` is the exception: it generates option ids and binds option `Label`
instances to `Switch` controls. The repeated pattern shows the visual field-frame work
does not yet guarantee accessible names, helper associations, invalid state, or error
announcements.

**Remediation:** Extend the shared field-frame/form-control templates so every
editable field receives stable generated ids, a real label/control association,
optional helper text through `aria-describedby`, validation/error text through
`aria-invalid` plus an error id, and consistent disabled/loading semantics. Keep
intentional `aria-label` usage for icon-only or visually unlabeled controls, but route
ordinary visible-label fields through the field template instead of local label/control
markup.

**Acceptance criteria:** Demo-data controls, tuning fields, drilldown property
controls, Myrm backend fields, source/schema mapping controls, upload controls, and
shared compound controls use field templates that bind labels, descriptions, and errors
programmatically. Native `title` is not the only helper channel for editable fields;
visible labels are associated with controls by `htmlFor`/`id`, Radix labelling, or a
documented compound-control exception; validation and error states announce through the
same template path.

### Reusable framing remediation

#### FRAME-1 — Bottom panel headers do not share one header/action template

**Severity:** S1 consistency and density.

**Evidence:** `PocketsPanel`, `AnomalyPanel`, and `DataGapPanel` use `PanelHeader`
for title, description, and count. `AskPanel` uses a bare `h3`, `ExperimentsPanel` uses
a bare `h2`, and `DrilldownPanel` renders a custom header/action block outside
`BottomPanelLayout`. Export and reset/run actions are split between `filterBar`,
inline section rows, and custom local flex rows.

**Remediation:** Extend the panel header template to support count, description,
primary actions, secondary actions, and compact status text. Use it for every bottom
panel before adding any panel-specific header chrome.

**Acceptance criteria:** Bottom panels use the same title/count/description/action
framing, and single-purpose export/reset/run rows are expressed as header actions
instead of bespoke bars.

#### FRAME-2 — Result sections repeat similar title/action/body framing

**Severity:** S2 consistency and density.

**Evidence:** `AskPanel` has separate semantic-result and insight-result blocks with
local headings and export placement. `ExperimentsPanel` repeats an `_AnalysisSection`
for each analysis and repeats chart headings in the chart rail. `PocketsPanel`,
`AnomalyPanel`, `AskPanel`, and `DataGapPanel` all render grouped result sections, but
the section chrome and semantics differ: Pockets uses a link-styled group heading that
runs a projection over the group, Anomalies uses a static muted heading, Ask uses a
local `h5` above each grouped insight table, Data Gaps uses pocket/group headings that
also run drilldown projections, and Experiments puts export in a separate row inside
each analysis section. These surfaces all represent the same concept: a named result
slice with optional count, description, scope/drill action, export action, table/list
body, and chart companion.

**Remediation:** Introduce a reusable result-section template for analytical slices:
title/count, optional description, section-scope action, export/file-output action,
body slot, grouped-row list/table slot, empty state, and chart-title metadata. Use it
for semantic hits, insight preset results, experiment analyses, grouped pockets,
grouped anomalies, grouped data gaps, pocket gap sections, and chart rail headings. The
template should compose inline row/cell actions, CTA, file-output, result-context,
chart data-equivalent, and base row anatomy contracts so a result slice does not invent
its own header/action/list frame.

**Acceptance criteria:** Repeated analytical result slices share heading scale, action
placement, count formatting, scope/projection affordance, export placement, spacing,
empty handling, nested row-list rhythm, and chart/title association across bottom
panels.

#### FRAME-3 — Loading, empty, warning, and error states use ad hoc framing

**Severity:** S2 consistency and accessibility.

**Evidence:** The app has shared `Spinner` and `Alert` primitives, but panel states are
mostly hand-written: empty states in Pockets/Rejects/Data Gaps/Anomalies/Experiments,
error text in Ask/Timeline/Evidence/Experiments, custom critical boxes in
`DrilldownPanel`, and custom warning blocks in `SchemaMappingPanel` and `MyrmPanel`.
`Spinner` exposes `role='status'` with an optional visible `label`, but many loading
surfaces render unlabeled `Spinner` instances inside locally framed cards
(`AskPanel`, `AnomalyPanel`, `PocketsPanel`, `RejectPanel`, `DataGapPanel`,
`EvidenceView`, `ExperimentsPanel`, `TuningPanel`, and `DrilldownPanel`). `ToastHost`
has an `aria-live='polite'` status region whose children render as `role='alert'`,
while local warning/error blocks also declare `role='alert'` independently. These
states vary in live-region behavior, role usage, label visibility, severity color,
padding, text size, and action placement.

**Remediation:** Add a shared panel-state template that composes `Spinner`, `Alert`,
and optional actions for loading, empty, warning, and error states. The template should
own visible loading labels, live-region semantics (`status` vs `alert`), `aria-live`
policy, retry/action slots, and whether empty states are announced or kept static. Keep
message text panel-specific while using the same frame.

**Acceptance criteria:** Every bottom/rail panel state uses one consistent state
surface with correct live-region behavior, roles, severity treatment, action placement,
and responsive spacing.

#### FRAME-4 — Left-rail workflow cards repeat local surface framing

**Severity:** S2 consistency and density.

**Evidence:** `UploadPanel`, `SourceConfirmPanel`, `SchemaMappingPanel`, and
`DemoDataPanel` each use local `section` padding, border-bottom treatment, raised
rounded blocks, and action placement inside `AccordionSection`. Source confirmation and
schema mapping are adjacent steps in one upload workflow but use separate local card
markup instead of a shared rail workflow item template.

**Remediation:** Create a compact left-rail workflow template for upload/setup rows:
title or file label, metadata line, control slot, action slot, validation/warning slot,
and optional detail disclosure. Reuse it for source confirmation, schema mapping,
upload status, and demo-data presets.

**Acceptance criteria:** Workflow-like rail items share the same surface shape, spacing,
action alignment, validation styling, and responsive behavior inside the left rail.

#### FRAME-5 — Field controls repeat label/value/input/help rows locally

**Severity:** S1 consistency and responsive layout.

**Evidence:** `DemoDataPanel` repeats slider rows with label/value headers, native
range inputs, and `title` help text. `TuningPanel` repeats boolean, number, enum, and
string field rows with similar label/value/help shapes. `DrilldownControlsPanel`
rebuilds related property rows, filter rows, type controls, sort controls, and exclusion
controls with separate label/value/input/help layouts. These controls are close to the
same concept but use different spacing, help placement, value placement, disabled
treatment, and responsive behavior.

**Remediation:** Introduce shared field-control templates: single-value field row,
range field row, select field row, toggle field row, and multi-select field row. Each
template owns label, current value, help, disabled state, validation/status text, and
responsive stacking.

**Acceptance criteria:** Demo data, Tuning, and Drilldown controls use the same field
row framing for the same control concepts, while keeping each panel's domain labels and
state transitions intact.

#### FRAME-6 — Legend and overlay panels duplicate collapsible tabbed shell logic

**Severity:** S2 consistency and maintainability.

**Evidence:** `MapLegend` and `GraphLegend` both render a `MapOverlayControl`,
collapsible trigger, tooltip-wrapped `Layers` button, viewport-height clamp, Radix
`Tabs`, tab list classes, padded tab content, and a duplicated `PANEL_STYLE` with a
fixed `width: '200px'`. They share the read-only `Legend` item list, but the overlay
shell is duplicated. The mini tab strips also repeat the same `h-7`, `text-[10px]`,
`flex-1`, border, and padding overrides instead of consuming a compact overlay-tab
variant. Adjacent overlay controls also compose their own in-flow/positioned chrome
around `MapOverlayControl` without a higher-level overlay-panel template.

**Remediation:** Extract a reusable overlay-panel/legend-shell template that owns the
floating trigger, tooltip, open persistence hook, responsive width, max-height clamp,
compact overlay tab strip, content padding, and viewport collision behavior. Map and
graph legends provide only tab definitions and content.

**Acceptance criteria:** Map and graph legends share one shell implementation, and
future map-stage overlay panels reuse the same trigger, responsive panel width, tabs,
clamp, spacing, and collision behavior.

#### FRAME-7 — Metric and summary readouts use incompatible compact frames

**Severity:** S2 consistency and density.

**Evidence:** `DrilldownPanel` has `MetricCell`/`SignalMetrics` for CPL/spend/rate/margin,
`MapStatRail` has clickable `StatItem` counters, `RejectPanel` has a custom reason
summary box, `SummaryBadgeList` has badge-count rows, and `EvidenceView` renders metric
facts as a raw definition list. These are all compact label/value or label/count
readouts, but they use different separators, alignment, click affordances, title/action
placement, and empty-value treatment.

**Remediation:** Create shared summary/readout templates for metric cells, clickable
stat rows, badge-count lists, and definition-list facts. The templates should define
label/value order, separators, optional action affordance, empty value rendering, and
compact wrapping.

**Acceptance criteria:** Metric and count readouts across map overlays, utility rails,
drilldown, evidence, rejects, pockets, and anomalies read as one family and preserve
their existing interactions.

#### FRAME-8 — Tab strips repeat compact navigation framing

**Severity:** S2 consistency and responsive layout.

**Evidence:** `BottomTabBar`, `MyrmPanel`, `MapLegend`, and `GraphLegend` all use
Radix `Tabs`, but each surface provides its own `TabsList` and `TabsTrigger` sizing,
border, active-state, padding, and overflow behavior. These are all compact in-app
navigation strips, yet they diverge in height, text scale, active marker, and handling
of narrow widths. `BottomTabBar` renders eight full text tabs in one non-scrolling
`nav`; `MyrmPanel` renders four full text right-rail tabs in a 200-300px column;
`MapLegend` and `GraphLegend` duplicate the same `h-7`, `text-[10px]`, `flex-1`, and
`p-2.5` mini-tab classes locally. The shared `TabsList` and `TabsTrigger` wrappers
provide a default Radix/shadcn shape, but they do not expose named bottom-drawer,
right-rail, or overlay-mini variants, so each consumer keeps overriding the primitive
instead of selecting a reusable tab frame.

**Remediation:** Create shared compact-tab templates for bottom navigation, rail tabs,
and mini overlay tabs. Each template owns height, active indicator, overflow strategy,
icon/label behavior, content padding, density, and responsive collapse/scroll behavior.
Add the variants through the shared `TabsList`/`TabsTrigger` path rather than local
class strings in each consumer.

**Acceptance criteria:** Bottom drawer tabs, Myrm tabs, and map/graph legend tabs use
the same tab-family templates and remain usable at their minimum container widths;
repeated tab classes such as `h-7`, `h-8`, `text-[10px]`, `flex-1`, and
`data-[state=active]` color overrides are template-owned.

#### FRAME-9 — Disclosure rows repeat collapsible section framing

**Severity:** S2 consistency and accessibility.

**Evidence:** `AccordionSection` provides a collapsible heading/help pattern for left
rail and tuning groups. `DemoDataPanel` defines its own `_Advanced` disclosure with a
similar plus/minus heading. `MyrmPanel` provider rows use local `Collapsible` markup
with status icon, trigger, switch, and content. `MapLegend` and `GraphLegend` duplicate
collapsible overlay trigger/content wiring. These are all disclosure rows or disclosure
panels but do not share a frame.

**Remediation:** Add reusable disclosure templates for section disclosures, row
disclosures, and overlay disclosures. The templates should define trigger layout,
indicator icon, help/status/action slots, content padding, and keyboard/focus behavior.

**Acceptance criteria:** Advanced demo controls, tuning/left-rail sections, provider
rows, and overlay panels share disclosure semantics and visual rhythm while preserving
their domain-specific content.

#### FRAME-10 — Analytical record rows use one-off row layouts

**Severity:** S1 consistency and density.

**Evidence:** `PocketRow`, `AnomalyRow`, `DataGapPanel` grouped rows, `RejectEntry`,
`SemanticHitRow`, and experiment pocket/projection cells all represent clickable
analytical records. Each independently arranges primary identity, secondary metadata,
badges, count/score/reason text, and actions such as drilldown, fly-to, projection, or
Myrm explain.

**Remediation:** Create shared analytical-row templates: selectable record row,
record-with-actions row, grouped-record section row, and compact table-cell action.
These templates own primary/secondary text placement, badges, metadata, action slots,
selected/highlight state, and keyboard behavior.

**Acceptance criteria:** Pockets, anomalies, data gaps, rejects, semantic hits, and
experiment rows share the same record framing and interaction affordances without
losing their current actions.

#### FRAME-11 — Action clusters and confirmation blocks are framed locally

**Severity:** S2 consistency and safety.

**Evidence:** `LeftPanel` clear-data confirmation, Myrm onboarding Next/Skip controls,
`DrilldownPanel` reset/run/export actions, `DemoDataPanel` Download/Gen & Ingest,
`TuningPanel` Reset to defaults, and `StageErrorBoundary` Retry all render local
button groups. They vary in spacing, destructive/secondary ordering, sticky-footer
placement, disabled text, and whether explanatory text is included. Safety semantics
also vary: `LeftPanel` requires an inline pending confirmation for Clear data,
`TuningPanel` resets defaults and re-scores immediately, `DrilldownPanel` reset actions
run immediately, `SchemaMappingPanel` removes a file from an alert-local button, and
`MyrmPanel` clears chat from a low-emphasis link. These are all terminal or
state-changing action clusters, but the UI does not share one safety tier, confirmation
copy slot, cancel placement, or post-action status frame.

**Remediation:** Define shared action-cluster templates for sticky panel actions,
inline result actions, two-button confirmations, destructive confirmations, and retry
states. The templates should encode primary/secondary/destructive ordering, wrapping,
disabled affordance, safety tier, confirmation copy, cancel placement, and optional
explanatory copy. Destructive and reset-like actions should use the same confirmation
threshold and recovery/status slot wherever the consequence is comparable.

**Acceptance criteria:** Repeated action groups use consistent spacing, button order,
disabled behavior, safety semantics, and confirmation framing across rails, bottom
panels, onboarding, and stage fallbacks.

#### FRAME-12 — Chart panels duplicate chart shell and Recharts configuration

**Severity:** S2 consistency, density, and responsive layout.

**Evidence:** `InsightChart`, `RejectChart`, `DataGapChart`, `AnomalyChart`,
`ExperimentsChart`, and `TimelineChart` each define local chart shell behavior:
tooltip style, tick style, responsive container height, margins, axis widths,
truncation, title placement, and empty/null handling. The repeated Recharts
configuration is visible in local `TOOLTIP_STYLE` and `TICK_STYLE` constants across
`InsightChart`, `RejectChart`, `DataGapChart`, `AnomalyChart`, and `ExperimentsChart`;
fixed chart heights range from `h-40` to `h-56`; axis widths are hard-coded per chart;
label truncation is implemented separately; cursor styling and click extraction are
assembled locally around `ChartClickPayload`. These are all compact analytical charts
rendered inside panel or transport surfaces, yet the shared Recharts contract is spread
across every chart file.

**Remediation:** Add shared chart templates for compact panel charts, mini timeline
charts, and chart-with-title blocks. The templates should own tooltip tokens, tick
style, margins, responsive height policy, axis-width/truncation rules, grid defaults,
cursor style, no-data handoff, and optional action/selection slots while leaving series
and data shaping domain-specific.

**Acceptance criteria:** Analytical charts use the same chart-frame/config layer, keep
their existing click behaviors, and stay legible at bottom-drawer and rail minimum
widths.

#### FRAME-13 — Map and stage controls do not share a toolbar/control-button template

**Severity:** S1 responsive controls and consistency.

**Evidence:** `MapOverlayControl` provides a shared pill shell, but control families
still define local frames: `StageModeControl` has its own segmented-control container
and segment button styles, `Dpad` defines a fixed 3-by-3 button grid, `TimelinePanel`
builds local loading/error/load/transport/chart states, `TripsToggle` builds a custom
pill button, `DateRangeScrubber` sizes its own embedded control, and `GraphInspector`
uses local close/header framing. These are all stage-adjacent controls but only share
the outer overlay surface in some cases.

**Remediation:** Define stage-control templates for icon buttons, segmented mode
controls, transport groups, embedded status/loading controls, floating chart popovers,
and inspector headers. The templates should encode icon sizing, tooltip behavior,
wrapping/collapse rules, active/disabled states, and viewport-safe placement.

**Acceptance criteria:** Map navigation, mode switching, trips, timeline playback,
date scrubbing, stat rail, and graph inspector controls share the same toolbar/control
language and remain usable inside narrow stage widths without horizontal clipping.

#### FRAME-14 — Status chips, badges, and swatches use local visual templates

**Severity:** S2 consistency and semantic clarity.

**Evidence:** `AnomalyPanel` defines `SEVERITY_TEXT_CLASS` and
`SEVERITY_BADGE_CLASS`, `PocketsPanel` defines `tierBadgeClass`, `DataGapPanel`
defines `LowSampleBadge`, `MyrmPanel` defines `_StatusIcon`, `MapLegend` and
`GraphLegend` define local swatch rows, and `ColorSeedPicker` renders custom swatch
buttons. `SummaryBadgeList` composes `Badge` but accepts caller-provided badge classes,
and `DrilldownControlsPanel`, `RejectPanel`, `PanelHeader`, and `DrilldownPanel` use
generic outline badges for type, coverage, count, and retained-result values. The
installed `Badge` primitive only exposes default, secondary, destructive, and outline
variants, so severity, tier, sample-warning, backend-readiness, count, value,
legend-swatch, and selectable-swatch presentations are still assembled per surface
with local class strings, inline color styles, native `title` status text, and local
responsive sizing.

**Remediation:** Add reusable semantic indicators and semantic `Badge` variants:
severity badge, tier badge, count badge, value/type badge, sample-warning chip,
readiness icon, legend swatch row, and selectable swatch button. These templates should
centralize color-token mapping, accessible labels, tooltip/status behavior, density,
wrapping/truncation, selected/disabled states, and right/left alignment in compact
utility rows.

**Acceptance criteria:** Analytical panels, drilldown controls, utility summaries,
legends, theme controls, map/stat overlays, and Myrm backend rows use common
status/swatch/badge templates with consistent sizing, responsive behavior, and
accessible state labels.

#### FRAME-15 — Message, toast, and guidance surfaces repeat communication framing

**Severity:** S2 consistency and accessibility.

**Evidence:** `ToastHost` renders a custom alert surface with navigation behavior,
close control, `role='alert'` children, and severity accent inside a status live
region. `MyrmPanel` renders active-task HUD cards, onboarding guidance cards,
degraded/error alerts, pending text, and conversation messages with local spacing and
severity treatment. `SchemaMappingPanel` renders a local alert block, `StageErrorBoundary`
renders a local retry fallback, and projection panels render local inline failure
messages. These are all app communication surfaces, but they do not share message
density, severity, action placement, live-region behavior, dismiss/retry controls, or
action framing.

**Remediation:** Define communication templates for toast alerts, inline status
messages, retry fallbacks, active-task stacks, guidance cards, and chat/message rows.
The templates should own severity tone, live-region role, action slots, close/retry
placement, wrapping, icon/dismiss affordances, and mobile-safe width.

**Acceptance criteria:** Notifications, projection failures, Myrm guidance/errors,
active tasks, and stage fallbacks use a common communication-frame family and remain
readable without fixed-width overflow.

#### FRAME-16 — Question and command launchers use separate local frames

**Severity:** S2 consistency and task ergonomics.

**Evidence:** `AskPanel` renders a question input plus Ask button, preset command list,
semantic-result action row, and insight export row. `MyrmPanel` renders a similar
question input plus Send button, pending text, error text, and Clear chat link.
`ExperimentsPanel` renders a vertical analysis command list with loading/error/clear
states, while `EvidenceView` and `DrilldownPanel` render experiment deep-link CTAs in
local button rows. `DemoDataPanel` renders the one-click sample-data command and a
separate generate/download footer, and Myrm command capabilities dispatch the same
insight, experiment, search, theme, navigation, and generation actions from chat. These
are all command launchers tied to asynchronous app actions, but each owns its input
shape, action placement, pending/error feedback, generated-output state, navigation
side effect, and clear/dismiss behavior.

**Remediation:** Create command-launch templates for question bars, command lists,
inline CTA rows, and async command groups. The templates should own input/button
placement, disabled state, pending/error slot, generated-output/file-output slot,
navigation side-effect disclosure, clear/dismiss action placement, and responsive
wrapping. It should compose the guidance/task, action-availability, file-output,
first-run activation, and chat-frame contracts where the command is launched from an
assistant or onboarding context.

**Acceptance criteria:** Ask, Myrm, insight presets, experiment launchers, and
deep-link CTAs, demo generation commands, and assistant-dispatched commands use shared
command-launch frames while preserving their specific dispatch behavior.

#### FRAME-17 — Facet controls and active-filter summaries do not share one template

**Severity:** S1 filtering consistency and discoverability.

**Evidence:** `MultiSelect` provides one dropdown facet control, but filter-like
surfaces still diverge: `DrilldownControlsPanel` has scope filters and exact-value
filters, `SummaryBadgeList` renders badge-count filters in utility rails,
`RejectPanel` defines `ReasonSummary` with local clear-filter and count rows,
`MapStatRail` renders clickable geo/tier count filters, `MapLegend` renders tier
selection rows, and `AskPanel`/`ExperimentsPanel` expose projection scope actions
beside results. `SummaryBadgeList` and `ReasonSummary` already share nearly the same
row anatomy and `Clear filter` behavior, but one goes through `PanelUtilityBox` while
the other rebuilds a raised box locally. `DateRangeScrubber` applies a resettable date
facet through a map overlay, and `DrilldownPanel` shows the active scope only as
`Scope: ...` hint text. These all represent selectable facets or active scope changes,
yet the visual grammar for selected, invalid, disabled, count, reset/clear, and active
scope breadcrumb states changes by surface.

**Remediation:** Define facet templates for dropdown facets, badge-count facets,
switch facets, stat facets, date/window facets, projection links, active-scope chips,
and active-filter summary rows. The templates should own count placement,
selected/pressed state, invalid-but-visible state, clear/reset behavior, source panel
label, projection value display, and how scope-changing actions are named. They should
compose the result-context, display-value/value-cell, quantitative signal, utility-rail,
and action-availability contracts.

**Acceptance criteria:** Drilldown filters, panel utility filters, reason filters,
map-stat filters, legend tier filters, date-window filters, chart/table projection
links, and projection scope actions expose the same selected/count/clear/reset language
and remain compact in sidebars, stage overlays, and bottom utilities.

#### FRAME-18 — Fact and detail inspector layouts repeat label/value framing

**Severity:** S2 consistency and scanability.

**Evidence:** `EvidenceView` renders tier, score, sample, duplicate, signal, and
narrative facts with local `dl` markup. `GraphInspector` renders selected-node
properties and connections as a local overlay inspector with its own header, close
glyph, section dividers, width, and label/value rows after a graph click. Map pocket
clicks select evidence and drilldown without a compact click-detail summary surface,
while `PocketsPanel` rows, `EvidenceView`, `DrilldownPanel`, and `GraphInspector` each
decide their own summary-versus-detail layout. `RejectEntry` renders raw field
summaries in a separate definition-list grid. `DrilldownPanel` renders a metric strip
with private `MetricCell` cards and separators, plus scope text locally, while
`SourceConfirmPanel` and `SchemaMappingPanel` render upload file/vendor/confidence
metadata with their own text rows. Evidence actions such as "Run holdout test" and
"Compare landing pages" attach to the detail block through a local action row rather
than a shared inspector action slot. These are all compact inspection/detail facts, but
summary tier, expanded detail tier, label/value order, metric/fact orientation,
alignment, truncation, section borders, close/header behavior, and action attachment
differ by surface.

**Remediation:** Add shared detail templates: click-detail summary card, progressive
detail section, fact list, inspector shell, inspector section, label/value row, compact
metric fact, metadata header, close/header action slot, and detail-action row. The
templates should define summary-first content, expand/collapse behavior, label width
behavior, value wrapping/truncation, metric orientation, section separators, close
affordance, optional actions, overlay versus in-panel placement, and mobile/narrow-rail
stacking. They should compose CTA, inline row/cell action, display-value/value-cell,
quantitative signal, surface/elevation, focus/keyboard, and contextual-help contracts.

**Acceptance criteria:** Map pocket click detail, graph inspector, Pockets rows,
Evidence, rejects, drilldown metrics, source confirmation, schema mapping facts, and
detail-attached experiment CTAs share one summary-to-detail reading rhythm and avoid
surface-specific `dl`/flex/grid/action-row rewrites.

#### FRAME-19 — Scroll and overflow shells use local responsive contracts

**Severity:** S1 responsive layout and usability.

**Evidence:** `BottomPanelLayout` hard-codes utility/table/chart scroll regions and
fixed width fractions. `LeftPanel` and `TuningPanel` use `ScrollArea`, but bottom
panels and Myrm tab contents use raw `overflow-y-auto`
(`src/app/panels/BottomPanelLayout.tsx:25`, `src/app/panels/MyrmPanel.tsx:1198`).
Tables still add local horizontal wrappers in `ExperimentsPanel` and `DrilldownPanel`.
`MultiSelect` uses a local `max-h-64` dropdown body, `GraphInspector` sets its own max
height and viewport-safe width, map/graph legends compute overlay max height locally,
and `TimelinePanel` uses a fixed-width floating chart. These are all scrollable or
overflow-constrained UI shells with separate viewport contracts.

**Remediation:** Create responsive shell templates for panel scrollers, drawer columns,
dropdown bodies, overlay inspectors, floating popovers, and tab content panes. The
templates should own when to use the shared `ScrollArea`, max-height policy, viewport
gutters, horizontal overflow, scrollbar behavior, and compact-mode breakpoints.

**Acceptance criteria:** Sidebars, bottom panels, dropdowns, inspectors, legends, Myrm
tabs, and timeline popovers use shared overflow shells and remain usable without
clipped actions or hidden content at narrow widths.

#### FRAME-20 — Typography and density roles drift away from the canonical type scale

**Severity:** S2 visual consistency and responsive density.

**Evidence:** `src/app/styles/index.css` defines canonical `type-section`,
`type-label`, `type-value`, and `type-hint` roles and states that components should use
those classes instead of arbitrary `text-[Npx]` utilities. Many compact UI surfaces
still set local text sizes, font family, line height, uppercase, and tracking:
`MapLegend`, `GraphLegend`, `SchemaMappingPanel`, `SourceConfirmPanel`, `UploadPanel`,
`RejectPanel`, `DataGapPanel`, `DrilldownPanel`, `ExperimentsPanel`, `MyrmPanel`,
`ToastHost`, `TimelinePanel`, `TripsToggle`, `MapStatRail`, and `vocab/Legend` all
contain local `text-[10px]`, `text-[11px]`, `text-[12px]`, `text-[13px]`, `font-mono`,
`uppercase`, `tracking-*`, or `leading-*` choices around concepts that are already
covered by the app type roles.

**Remediation:** Create density/typography templates for compact headings, body labels,
metadata values, hints, pills, table cells, legend rows, toasts, and toolbar labels.
Route local text utilities through semantic role classes or named variants so text
scale, casing, letter spacing, and mono usage stay consistent per UI concept.

**Acceptance criteria:** Compact app surfaces use the canonical type roles or documented
role variants; arbitrary per-component text sizes are limited to exceptional cases with
a named template owner.

#### FRAME-21 — Stage and canvas lifecycle states do not share one status frame

**Severity:** S1 user feedback consistency.

**Evidence:** `MainStage` uses a local inline `STAGE_FALLBACK_STYLE` for lazy-loaded
stage loading. `StageErrorBoundary` renders its own retry fallback with a separate
inline `FALLBACK_STYLE`, centered copy, and retry button rather than the app's alert,
status, communication, or panel-state frames (`src/app/stage/StageErrorBoundary.tsx:8`,
`src/app/stage/MainStage.tsx:15`). `GraphExplorer`
tracks `isFullGraphLoading` and renders a local full-graph loading overlay. Map and
graph controllers react to `stage.phase` transitions (`idle`, `loading`, `reifying`,
`embedding`, `ready`) in separate components, while panels such as `AskPanel`,
`EvidenceView`, `DrilldownPanel`, `TimelinePanel`, and `MyrmPanel` each render local
loading, empty, ready, degraded, or narration states. `useActiveTasks` already derives a
cross-app task list with quantified ingest progress (`rows`, `batches`, `vectors`) and
panel query labels, but only Myrm renders that task stack; other panels mostly show
unlabeled `Spinner` instances or local pending text. These states describe the same
canvas/data lifecycle and async work queue, but they do not share one visual frame,
density, placement, progress-count grammar, action slot, or retry/empty-state grammar.

**Remediation:** Create a shared stage/canvas lifecycle frame for lazy-load,
hydration/full-load, quantified ingest progress, active task stacks, projection
loading, retryable errors, empty states, and degraded states. The frame should compose
the shared spinner, alert, communication, CTA, display-value, recovery-action, and compact
typography templates and expose placement variants for full-stage overlays, panel
rows, graph overlays, map overlays, and Myrm active-task summaries.

**Acceptance criteria:** Map, Graph, MainStage, bottom-panel analytical views, and Myrm
active-task surfaces communicate lifecycle state through one status-frame family with
consistent loading copy, progress counts, task-stack ordering, retry/recovery actions,
empty/degraded states, live-region semantics, and responsive placement.

#### FRAME-22 — Cross-panel navigation and projection actions need one CTA template

**Severity:** S1 cross-surface consistency and discoverability.

**Evidence:** Pocket navigation, scoped projection, and tab deep-link actions recur
across `PocketsPanel`, `AnomalyPanel`, `DataGapPanel`, `AskPanel`, `ExperimentsPanel`,
`EvidenceView`, `DrilldownPanel`, `ToastHost`, `GraphExplorer`, `MapStatRail`, and
`MyrmIntentRouter`. Partial behavior helpers exist (`ProjectionDrilldown`,
`ExperimentDeepLink`, and `PocketNav`), but the visible affordances remain local: row
titles with native `title`, "Scope results" buttons, pocket links, stat rail clicks,
toast click-through, "Run holdout test", "Compare landing pages", and plain Myrm text
that instructs users to open another tab. Inline data actions add another local
variant: `AskPanel` semantic hits select a pocket, run a projection, and fly the map
from a link-styled id; `AnomalyPanel` exposes pocket selection and "Explain" as
separate link buttons; `DataGapPanel` links grouped values into drilldown projections;
and `ExperimentsPanel` turns raw table cells into projection or select-and-fly
commands. The user-facing navigation controls do not share label structure,
iconography, tooltip copy, disabled/active states, busy feedback, scope-output
disclosure, or post-dispatch feedback.

**Remediation:** Define CTA templates for select-and-fly-to pocket, scope current
results, open/switch bottom tab, launch experiment from pocket, and apply stat/filter
navigation, plus inline data-cell and row-attached assistant/projection actions. Keep
the dispatch helpers as behavior contracts, and add a shared visual contract for
labels, icons, tooltip/help text, active/disabled/busy state, keyboard/focus behavior,
compact table-row placement, row action placement, active-scope chip or breadcrumb
output, toast placement, and conversational CTA rendering. The CTA template should
compose the base row anatomy, active-scope chip, action-availability, command-launch,
focus/keyboard, and action-dispatch adapter contracts.

**Acceptance criteria:** Cross-panel actions read as one family across rows, stat
rails, toasts, experiment links, table-cell projections, semantic hit scope/fly links,
assistant explanation links, and Myrm prompts, while continuing to dispatch through
the existing navigation/projection helpers.

#### FRAME-23 — Bounded result windows and pagination controls use separate footer frames

**Severity:** S2 density and consistency.

**Evidence:** Result-window controls are implemented independently across analytical
surfaces. `RejectPanel` uses TanStack pagination state with a compact local footer for
retained count, newest/oldest toggle, `Prev`, page count, and `Next`.
`ExperimentsPanel` uses a custom slice window with "Showing N of M rows" and a local
"Show more" button. `InsightChart`, `MapLegend`, `GraphLegend`, `LeadoMap`, and
`DrilldownMetrics` each render local "Showing..." or capped-result copy.
`DrilldownPanel` also renders a local `RetentionCapBanner` with `role='status'`, raised
surface styling, and retention-cap copy when a pocket's drilldown tree only reflects
records that survived the cap. `TuningPanel` exposes the retained-record cap as a
separate field row with `recordCount retained / cap` text, a native range input, number
input, adaptive suggestion copy, and local bounds controls. These controls all
communicate bounded data, but they do not share one count label, retention/window
disclosure language, overflow policy, control-to-warning relationship, button density,
disabled state, or responsive wrapping contract.

**Remediation:** Create a result-window footer template with variants for page-based
pagination, reveal-more pagination, capped chart/table summaries, viewport caps, and
legend visibility counts. Include a retained-cap control/disclosure variant for the
Tuning cap field, Drilldown retention banner, reject retained counts, top-N charts, and
viewport/window limits. The variant should compose with the shared field-frame,
result-context strip, display-value, panel-state/live-region, and action-availability
templates when boundedness changes the meaning of the result. The template should own
count phrasing, compact button placement, disabled state, sort/window actions,
cap-suggestion copy, and narrow-width wrapping.

**Acceptance criteria:** Rejects, Experiments, Insights, map viewport caps, legends,
drilldown summaries, and Tuning retained-cap controls use one result-window family for
"showing N of M", paging, reveal-more, retained/capped-result disclosure, cap tuning,
and chart/table/window cap affordances.

#### FRAME-24 — Selectable rows and interactive list items use incompatible selection frames

**Severity:** S1 accessibility and interaction consistency.

**Evidence:** Selectable analytical rows use different markup and state patterns.
`PocketsPanel` renders listbox options with `aria-selected`, selected left border, and
click-only selection. `AskPanel` makes table rows focusable with `tabIndex`, custom
Enter/Space handling, and no shared selected state. `RejectPanel` reason filters use
buttons with `aria-pressed`, while retained rows are static list entries.
`ExperimentsPanel` places projection actions inside individual table cells, and
`MapStatRail` uses link-variant buttons as compact stat filters. These are all
"select/filter/drill into this item" interactions, but they do not share focus rings,
selected/pressed styling, keyboard behavior, density, or row-action placement.

**Remediation:** Define selectable item templates for table rows, list rows, stat
items, filter chips, and chart-derived result rows. The templates should own selected,
pressed, focused, disabled, hover, keyboard activation, row-action, and compact
metadata slots, while allowing panel-specific content inside the same interaction
frame.

**Acceptance criteria:** Pocket rows, insight rows, reject filters/rows, experiment
rows, map stats, anomaly rows, and data-gap rows expose selection and drill-in behavior
through one accessible selectable-item family.

#### FRAME-25 — Persistent footer action rows repeat local action-bar layouts

**Severity:** S2 responsive density and destructive-action consistency.

**Evidence:** Persistent and terminal action rows appear in several shapes.
`LeftPanel` has a sticky clear-data footer with a local pending-confirmation layout.
`TuningPanel` has a sticky reset footer with its own border and full-width button.
`DemoDataPanel` ends with a two-button download/ingest row. `SchemaMappingPanel` ends
with an alert-local remove action and a full-width confirm button. `ExperimentsPanel`
renders run-analysis and clear-results buttons in the utility column, while `MyrmPanel`
places "Clear chat" as a low-emphasis link above the conversation. These are
submit/reset/clear/destructive terminal actions, but they do not share footer spacing,
confirmation framing, destructive emphasis, disabled copy, completion/status feedback,
or mobile stacking rules. They also mix persistent footers, inline alert actions,
utility-column actions, and right-rail links for conceptually similar "finish, clear,
reset, or remove" workflows.

**Remediation:** Create a persistent action-bar template for rail footers, panel
utility actions, inline terminal form actions, and destructive confirmations. Include
slots for primary, secondary, destructive, pending confirmation copy, busy state, and
compact/narrow stacking. The template should declare whether a terminal action is
immediate, confirm-required, retryable, reversible, or session-only, and it should route
completion/error feedback through the shared status/message frame.

**Acceptance criteria:** Clear data, reset tuning, generate/download, confirm mapping,
remove file, run/clear experiments, and clear chat use one action-bar family with
consistent destructive confirmation, disabled, pending, completion/status, and
responsive layout behavior.

#### FRAME-26 — Interactive charts lack a shared drill-in affordance template

**Severity:** S2 discoverability and interaction consistency.

**Evidence:** Multiple chart components are clickable and drive different app actions:
`InsightChart`, `DataGapChart`, `RejectChart`, `AnomalyChart`, and `ExperimentsChart`
use Recharts `onClick` plus `ChartClickPayload` to scope results or select projection
values, while `TimelineChart` uses chart click to seek playback. Each chart defines its
own tooltip style, cursor treatment, axis sizing, title/caption placement, and click
target semantics. The chart areas look like passive summaries unless the user already
knows the chart can filter, project, or seek.

**Remediation:** Create an interactive-chart template with variants for filter charts,
projection charts, and playback seek charts. The template should own title/caption
placement, click/hover affordance, tooltip copy, cursor styling, selected/active mark
state, empty/non-clickable state, and companion footer text when chart clicks affect the
current drilldown scope.

**Acceptance criteria:** Clickable charts visibly read as interactive controls and use
one affordance family for chart-to-filter, chart-to-projection, and chart-to-seek
actions across Insights, Data Gaps, Rejects, Anomalies, Experiments, and Timeline.

#### FRAME-27 — Guided-tour and assistant task cards use local guidance framing

**Severity:** S2 onboarding consistency and right-rail density.

**Evidence:** `MyrmPanel` renders active tasks as a local bordered card of labeled
spinners, guided-tour progress as a separate local bordered card with step count,
waiting text, `Next`, and `Skip tour`, and chat/system guidance as transcript entries.
`OnboardingScript` drives deterministic tour steps that dispatch demo generation and
bottom-tab navigation, while `Onboarding` persists `{ complete, step }` independently
of the UI card. The visible stepper, assistant narration, generated-data waiting state,
and cross-panel navigation are therefore one guided workflow, but the step card owns
its own border, title, progress copy, disabled Next state, and skip/finish actions.
Other guidance surfaces use toasts, alerts, empty states, and panel messages. Myrm also
emits plain text instructions such as opening Upload, Config, Anomalies, Rejects, or
Data Gaps, which overlap with the cross-panel CTA problem but also represent a repeated
guidance card pattern: status, instruction, optional action, and progress.

**Remediation:** Define a guidance/task template for assistant prompts, onboarding
steps, active background tasks, "needs user action" nudges, and panel guidance. The
template should compose the shared status frame, action-bar template, CTA template,
first-run/no-data activation, UI-state ownership, and chat-frame contracts, with
variants for right-rail cards, inline panel callouts, toast summaries, guided-tour
steppers, active-task stacks, and chat turn attachments.

**Acceptance criteria:** Guided tour, active tasks, upload/config nudges, assistant
guidance, and panel guidance share one framing system for progress, instruction text,
actions, busy/waiting state, persisted step state, skip/finish behavior, and compact
right-rail layout.

#### FRAME-28 — Import-resolution steps need one pending-work item template

**Severity:** S1 workflow consistency and rail usability.

**Evidence:** The upload workflow spans several local surfaces. `UploadPanel` has a
custom drag/drop browse zone with format copy, drag state, hidden file input, and
manual keyboard activation. `SourceConfirmPanel` renders pending detections as raised
cards with a single file/model/record-type/confidence sentence, vendor select, and
confirm button. `SchemaMappingPanel` renders pending mapping proposals as raised cards
with file text, best-vendor hint, raw table rows, all-skipped alert, remove-file action,
and confirm button. `MyrmPanel` separately narrates source-confirm and schema-mapping
nudges in chat text. These are all pending import-resolution tasks, but they do not
share one task-row frame for file identity, accepted formats, detected source,
confidence, required action, blocking severity, drag/activation state, and
completion/removal actions.

**Remediation:** Create an import pending-work template for upload, source
confirmation, schema mapping, rejected/removed file states, and assistant nudges. Use
the same file identity slot, status/severity slot, confidence/source metadata, field or
table body slot, activation/drop-zone slot, and action-bar slot across the left rail and
any Myrm guidance about the same task. The template should compose the file/drop-zone
activation, provider/config row, field-frame, action-availability, technical-detail,
destructive confirmation/safety, guidance/task, and file-output contracts so upload,
review, confirm, reject/remove, and generated follow-on actions use one workflow frame.

**Acceptance criteria:** File upload, source confirmation, schema mapping, skip/remove,
and Myrm import nudges read as one workflow family with consistent task identity,
status, accepted-format disclosure, confidence/source metadata, required-action framing,
actions, and responsive rail behavior.

#### FRAME-29 — Myrm chat transcript, composer, and reasoning trace need one chat frame

**Severity:** S1 right-rail consistency and chat usability.

**Evidence:** `docs/UI-FRAMEWORK.md` names `MyrmPanel` as a consumer of `chats/*`
message-list and composer primitives, but the live `MyrmPanel` builds the whole chat
surface locally: sprite placement, form/composer row, degraded/pending/error lines,
clear-chat link, reversed conversation list, user/assistant bubbles, and reasoning
trace rows. `FRAME-27` covers guidance/task cards, but the core chat transcript,
composer, and ReAct reasoning trace are their own repeated UI concept: message stream,
role label, bubble body, pending/error state, transcript step, observation, and action
summary.

**Remediation:** Define chat templates for right-rail message list, composer row,
message bubble, system/narration turn, pending/error line, clear-history action, and
reasoning trace step. These templates should compose the status frame, action bar,
command launcher, and guidance/task card templates without each Myrm tab re-creating
spacing, typography, role labels, and scroll behavior.

**Acceptance criteria:** Myrm chat, system narration, user turns, assistant turns,
pending/error states, clear-history action, and reasoning transcript rows share one
chat-frame family with consistent density, scroll behavior, responsive wrapping, and
accessible role labeling.

#### FRAME-30 — Tab state ownership differs across equivalent tab surfaces

**Severity:** S2 consistency and predictable navigation.

**Evidence:** `BottomTabBar` uses controlled `Tabs` backed by `AppState.ui.bottomTab`
and `SET_BOTTOM_TAB`. `MapLegend` and `GraphLegend` use local `useState` backed by
`PersistedStore` keys for active tab and open state. `MyrmPanel` uses
`<Tabs defaultValue='chat'>` with no controlled value or persistence. These surfaces all
render the same concept, a compact tab strip, but the state contract varies between FSM
state, local persisted state, and uncontrolled local Radix state. `FRAME-8` covers the
visual tab-strip frame; this gap covers the state/persistence contract that decides
whether tab state can be deep-linked, restored, controlled by Myrm, or reset. The live
assistant can command bottom-tab navigation through `SET_BOTTOM_TAB`, but it cannot
address Myrm sub-tabs because the right rail keeps no tab value in app state or a
documented persisted store. Legend tabs persist preferences locally, while their visual
frame duplicates the same mini-tab classes covered by `FRAME-8`.

**Remediation:** Extend the shared tab-strip template with a state-ownership policy:
FSM-controlled for app navigation and assistant-command targets, local persisted for
overlay preferences, and uncontrolled only for explicitly ephemeral tab sets. Encode
that policy in template variants so the visual frame, persistence, keyboard behavior,
and command/deep-link behavior stay aligned.

**Acceptance criteria:** Bottom drawer tabs, Myrm tabs, map legend tabs, graph legend
tabs, and future compact tab strips use one tab template family with an explicit
controlled/persisted/ephemeral state contract; assistant-commandable or deep-linkable
tab groups are not left as uncontrolled `defaultValue` tabs.

#### FRAME-31 — File export and generated-download controls do not share one output template

**Severity:** S2 workflow consistency and user feedback.

**Evidence:** `DataExportButton` provides a shared dropdown for bottom-drawer row
exports, with CSV/JSON/NDJSON choices and a download icon. It is used by Pockets,
Insights, Rejects, Data Gaps, Anomalies, Experiments, and Drilldown, but it is only a
trigger/menu: host panels still decide whether export lives in `filterBar`, a
result-section header, a table-local action row, or a utility cluster, and the trigger
does not show exported row count, current filter/scope, filename, disabled reason, or
completion status. `AskPanel` uses one export in a separate bottom-panel filter row for
insight results and another beside `Scope results` inside the semantic-results header;
`ExperimentsPanel` uses a local right-aligned export row above the table; other panels
hide the action entirely when no rows exist. `DemoDataPanel` uses a local two-button
footer where `Download` dispatches `GENERATE_DOWNLOAD`, while `Gen & Ingest` dispatches
`GENERATE_INGEST`; these actions stream generated vendor exports through the runtime
effect path. `DataExport.download` also routes row exports through `StreamDownload.save`,
so the transfer mechanism is shared; the drift is the UI contract around the transfer.
Myrm can also dispatch `GENERATE_DOWNLOAD` via an export-download capability. These are
all file-output actions, but they do not share one template for placement, format
choice, dataset/scope label, count disclosure, disabled/empty state, streaming busy
state, success/error feedback, filename disclosure, or generated-vs-current-view copy.
They also do not share file-transfer language with the import path: upload accepted
formats, generated export formats, current-view export formats, and import resolution
all expose file movement without one common file identity/status/action frame.

**Remediation:** Define a file-output template family for current-view exports,
generated-data downloads, Myrm-triggered downloads, and combined generate+ingest
actions. The template should own iconography, format selection, scope/filename text,
row-count disclosure, disabled and busy states, completion/error feedback, and placement
variants for panel headers, utility rails, result-section headers, table action rows,
footers, and assistant CTAs. It should compose the import pending-work, result-context,
action-availability, and technical-detail contracts so import and export surfaces use
the same file identity, format, status, and action-slot vocabulary while preserving
their different behavior.

**Acceptance criteria:** Bottom-panel exports, result-section exports, demo-data
downloads, generate-and-ingest, and Myrm export commands use one file-output family
with consistent labels, format choices, row-count/scope disclosure, disabled/busy
behavior, placement rules, and completion/error treatment.

#### FRAME-32 — Surface radius, border, and elevation tokens drift across UI frames

**Severity:** S2 visual consistency and template reuse.

**Evidence:** Similar framed surfaces choose their radius, border, background, and
shadow locally. `Card` uses `rounded-xl`, `shadow-sm`, `bg-card`, and large padding;
`Alert` uses `rounded-lg`; `PanelUtilityBox`, source confirmation, schema mapping,
Drilldown status blocks, and Reject summaries use plain `rounded border
bg-[var(--surface-raised)]`; `MapOverlayControl` uses `rounded-full`, `shadow-lg`, and
backdrop blur; `GraphInspector`, `TimelinePanel`, `ToastHost`, and Myrm chat bubbles
use their own `rounded-lg`/shadow/background combinations. State overlays also pick
alpha locally: `MapOverlayControl` uses `bg-[var(--surface)]/90`, Pockets and
Experiments use `bg-[var(--primary)]/15` for active/highlighted rows, Data Gaps and
Myrm use severity backgrounds such as `bg-[var(--severity-high)]/15`, and Pockets uses
tier backgrounds such as `bg-[var(--tier-scale)]/20`. These are not all the same
component, but they are the same framing vocabulary: inline panel surface, raised
utility surface, floating overlay, selected row, status tint, message bubble, alert
surface, and modal/card surface.

**Remediation:** Define surface/elevation templates with named variants for inline
section, compact raised group, floating overlay, alert, chat bubble, card/modal,
inspector, and toolbar pill. Each variant should own radius, border token, background
role, alpha/tint scale, shadow/elevation, backdrop treatment, padding defaults, and
dark/light contrast requirements.

**Acceptance criteria:** Cards, alerts, utility boxes, import task cards, drilldown
status blocks, selected rows, severity/tier-tinted states, map/stage overlays,
inspectors, timeline popovers, toasts, and chat bubbles use named surface variants;
local radius/shadow/background/alpha combinations are limited to documented exceptions.

#### FRAME-33 — Display formatting and truncation rules are not template-owned

**Severity:** S2 scanability and analytical consistency.

**Evidence:** The app has shared helpers such as `NumericFormat`, `Humanize`,
`Pluralize`, `CountryName`, and `DrilldownMetrics`, but equivalent visible values still
format themselves locally. `EvidenceView` defines a private `Metric.format` for counts,
currency, and percentages; `DrilldownMetrics` formats currency with `toLocaleString`
while `NumericFormat.currency` uses fixed decimal string interpolation; `TimelinePanel`
and `DateRangeScrubber` render dates with local `Date` formatting; `PanelHeader` renders
count badges without thousands separators; `AskPanel` formats insight values and
semantic scores locally; `DrilldownControlsPanel` defines a private `Count.format` and
local coverage/cardinality labels; `MapStatRail` renders compact counter values with
its own `whitespace-nowrap` row; `GraphInspector` renders technical properties with
raw `String(value)` and local `break-words`; chart tooltips and ticks format
percentages and truncated labels locally, including both Unicode ellipsis and `"..."`
truncation across `ExperimentsChart` and `RejectChart`. These all display the same
value families: counts, money, rates, dates, durations, bounded-result labels,
technical IDs/IRIs/URLs, null/empty values, and truncated free text inside dense rows.

**Remediation:** Define display-value and value-cell templates with formatter adapters
for count, currency, percent/rate, score, duration, date/time, country/source/device
labels, bounded result counts, empty/null values, raw technical values, and truncated
long labels. The template should own responsive wrapping, clamp/reveal/copy affordances,
alignment, monospace/technical-value treatment, dash/empty copy, and compact metric-row
placement. Chart, table, badge, metric, tooltip, timeline, graph inspector, map stat
rail, drilldown property row, assistant narration, and detail surfaces should consume
those adapters instead of local `toFixed`, `toLocaleString`, string slicing,
`String(value)`, `whitespace-nowrap`, `break-words`, or ad hoc dash/ellipsis choices.

**Acceptance criteria:** Counts, money, rates, scores, dates, durations, bounded-result
copy, empty values, technical values, and truncated labels render consistently across
headers, badges, tables, charts, tooltips, detail facts, graph inspectors, map stat
rails, timeline controls, drilldown property rows, drilldown metrics, and Myrm
narration; local display formatting and truncation remain only behind named
formatter/template contracts.

#### FRAME-34 — Landmark, heading, and accessible-name contracts are local to panels

**Severity:** S2 accessibility and reusable framing consistency.

**Evidence:** The UI uses Radix tabs and has shared chrome components such as
`BottomPanelLayout`, `PanelHeader`, `AccordionSection`, and `PanelUtilityBox`, but
semantic structure is still authored panel-by-panel. `App.tsx` names the left and
right rails with local `aside` labels while the center stage is an unlabeled `section`.
`BottomPanelLayout` names utility and chart asides generically, then each panel supplies
local headings with inconsistent levels: `AskPanel` passes an `h3` panel header, renders
`h4` result headings, and labels result lists manually; `ExperimentsPanel` passes an
`h2` header and repeats `h3` chart headings; `EvidenceView` nests `h4` and `h5`
sections; `DrilldownControlsPanel` renders repeated unlabelled `section` blocks with
`h3` text; chart components use plain `div aria-label` wrappers and embedded `h4`
titles. These all describe the same UI concepts: panel, utility area, result section,
chart region, tab content, and detail section.

**Remediation:** Define semantic framing templates for app landmarks, rail regions,
bottom-panel regions, tab-panel content, result sections, chart shells, detail sections,
and utility boxes. The templates should own heading level selection, `aria-labelledby`
wiring, visible or screen-reader-only titles, region labels, list/listbox semantics, and
relationship between panel tabs, headers, actions, utility content, tables, and chart
areas.

**Acceptance criteria:** Side rails, bottom tabs, bottom-panel utility/table/chart
areas, chart components, drilldown controls, evidence/details, Myrm tabs, and analytical
result sections use shared semantic frames with consistent heading depth and accessible
names; local `aria-label`, raw heading-level choices, and unnamed content regions are
limited to documented exceptions.

#### FRAME-35 — Domain vocabulary and glossary hints are not template-governed

**Severity:** S2 comprehension and cross-panel copy consistency.

**Evidence:** The app has `Glossary`, `TermHint`, `Humanize`, `TierVocab`,
`VendorVocabulary`, and `ExperimentAnalysisVocab`, but equivalent domain labels are
still assembled locally. `SchemaMappingPanel` imports `Humanize` yet duplicates
predicate-label overrides and a private `_predicateLabel` helper for the same
`urn:leadography:predicate:*` space that `Humanize.predicateLabel` handles. `MyrmPanel`
defines a local `HINTABLE_ACRONYMS` set and local capability-label renderer for `LLM`
and `SPARQL`. `AskPanel`, `EvidenceView`, `PocketsPanel`, `DataGapPanel`, and
`ExperimentsPanel` use `TermHint` in selected places, while nearby chart titles,
analysis launchers, onboarding copy, schema-mapping labels, legend copy, and source
confirmation text render domain terms such as pocket, tier, holdout, predicate,
confidence, vendor, reify, embed, and graph as raw strings. These all present the same
glossary-backed product language, but each surface decides independently whether a term
is explained, humanized, acronymized, or shown as raw technical vocabulary.

**Remediation:** Define a vocabulary/term-label template that combines humanized labels,
glossary-backed `TermHint`, acronym handling, predicate IRI labels, tier/vendor/analysis
labels, and compact/no-tooltip variants. Route panel headers, table/chart labels,
schema-mapping predicates, Myrm capability labels, onboarding/guidance copy, legend
rows, and drilldown field labels through that template instead of local term decisions.

**Acceptance criteria:** Glossary-covered terms and acronyms render consistently across
panels, sidebars, chart shells, legends, onboarding guidance, Myrm, schema mapping, and
drilldown controls; duplicate predicate-label helpers are removed; raw technical labels
remain only where the vocabulary template explicitly chooses a compact or literal
variant.

#### FRAME-36 — UI state ownership is not template-governed beyond tabs

**Severity:** S2 workflow consistency and responsive framing.

**Evidence:** The app has several visible state lifetimes, but their UI ownership is
defined surface-by-surface. `StorageKeys` and `PersistedStore` centralize reload-stable
preferences for theme, LLM backend/model/key choices, onboarding, and map/graph legend
open/tab state. `MyrmMemoryPreference` persists assistant memory enablement, memory
window, and conversation recall, while the right rail exposes `Clear chat` as a local
low-emphasis action that clears memory entries without using the same persistence/reset
frame as theme, backend, onboarding, or clear-data state. `StageViewCache` and
`GraphViewCache` keep remount-stable map and graph view state in module caches.
`BottomTabBar` uses FSM-controlled navigation state, `MyrmPanel` uses uncontrolled Radix
tabs, `AccordionSection` supports controlled and uncontrolled disclosure state,
`DemoDataPanel` keeps a local collapsible open flag, and `ExperimentsPanel` keeps local
dismissed-result state. These visible choices affect the same user expectations:
whether a view reopens after reload, survives shell remounts, responds to
command/deep-link navigation, resets on clear data, clears assistant memory, or stays
local to a single panel interaction. `FRAME-30` covers equivalent tab surfaces; this
gap covers the broader preference/cache/dismiss/disclosure policy that decides how
those controls are framed and reset.

**Remediation:** Define a UI-state ownership template with variants for FSM-controlled
navigation, reload-stable preference, remount-stable view cache, dismissible result,
assistant memory/recall, ephemeral disclosure, and transient local input. The template
should own visible reset affordances, reload/remount expectations, clear-data behavior,
clear-chat/memory behavior, command/deep-link eligibility, disabled/error treatment, and
the framing language that tells users whether a choice is persistent, session-scoped,
memory-scoped, or local.

**Acceptance criteria:** Theme/backend/model preferences, onboarding, side-rail and
bottom-drawer navigation, map/graph legend state, map/graph view caches, Myrm memory and
chat recall, Myrm tabs, accordions, collapsibles, dismissed results, and chart/overlay
toggles are classified under the same UI-state ownership contract. Shared templates
expose persistence, reset, clear-data, clear-chat, and command/navigation behavior
consistently, while local state remains only in explicitly ephemeral variants.

#### FRAME-37 — Section dividers and rhythm are not template-owned

**Severity:** S2 visual consistency and dense responsive layout.

**Evidence:** The app has a shared Radix `Separator` wrapper in `src/app/ui/separator.tsx`,
but app surfaces do not consume it outside menu/select internals. Section rhythm is
encoded locally with raw `border-b`, `border-t`, `border-l`, `divide-y`, `<hr>`, and
manual `w-px` rules: `BottomPanelLayout` owns header/filter/utility/chart borders,
`AccordionSection` owns left-rail section dividers, `LeftPanel` and `TuningPanel` own
sticky footer borders, `MyrmPanel` owns tab, composer, provider, active-task, and
message section borders, `MapLegend` and `GraphLegend` use raw `<hr>` plus local tab
borders, `GraphInspector` uses local section-top borders, `DrilldownPanel` inserts
manual vertical metric separators, and grouped lists across Pockets, Rejects, Data Gaps,
Anomalies, Schema Mapping, Ask, and Experiments use local `divide-y` or row borders.
These all separate the same concepts: rail sections, panel header/filter rows, utility
groups, chart companions, inspector sections, grouped record lists, tab bars, and
footer action zones. The repeated `type-section` usage also mixes text style with
section layout chrome: `BottomTabBar`, `AccordionSection`, `MyrmPanel`, Demo Data,
Tuning, chart headings, and table headers attach borders, padding, hover colors, and
`!` overrides around the same typography role instead of using a section-header/rhythm
template.

**Remediation:** Define a section-divider/rhythm template that wraps the shared
`Separator` primitive and owns horizontal, vertical, inset, list-row, header-row,
footer-row, rail-section, tab-strip, and inspector-section variants. The template
should set border token, spacing, inset behavior, decorative vs semantic separator
choice, density, and responsive collapse rules instead of scattering raw border classes
through panels. Pair it with the semantic section CSS contract so typography roles stay
typographic and section/header/list rhythm is owned by reusable containers.

**Acceptance criteria:** Rails, bottom panels, Myrm tabs, legends, inspectors, grouped
lists, metric rows, footers, chart companions, and import/schema sections use named
divider/rhythm variants. Raw `border-*`, `divide-y`, `<hr>`, and manual `w-px`
separators remain only where a local exception is documented by the owning template;
`type-section` is no longer used as the reason for local border, padding, hover, or
important-color overrides.

#### FRAME-38 — Assistant identity and agent-status surfaces are split across local frames

**Severity:** S2 assistant comprehension and right-rail consistency.

**Evidence:** The total UI phase names assistant identity as a template family, but the
live assistant-facing surfaces still make identity and status decisions locally.
`MyrmSprite` renders a 17-mood visual system with embedded CSS, `useMyrmMood` derives
agent and app-task moods, `MyrmPanel` places the sprite in a local top block, chat
messages label roles as plain "You" and "Myrm", active tasks render as a bordered
spinner list, degraded/error states render as local inline alerts, the Reasoning tab
renders action/observation rows without an identity/status header, `_StatusIcon` uses
local check/circle icons plus native `title` for backend readiness, and onboarding or
configuration nudges present assistant guidance as local cards or chat turns. These are
not just messages: they are the app's assistant identity, presence, capability,
readiness, and task-status surfaces.

**Remediation:** Define an assistant identity/status template with variants for sprite
presence, compact assistant avatar/mark, chat role label, system/narration turn,
reasoning step header, active-task row, degraded/offline assistant state, backend
readiness row, and assistant-authored guidance card. The template should compose the
chat-frame, guidance/task, status-frame, icon-action, tooltip, and motion contracts
instead of leaving identity, mood, readiness, and task status to each local block.

**Acceptance criteria:** Myrm sprite placement, assistant/user chat labels, reasoning
rows, active tasks, degraded/no-backend notices, backend readiness rows, onboarding
cards, and assistant-authored import/config nudges share one assistant identity/status
family. Assistant presence is recognizable across compact and expanded rail states, and
status/mood/readiness affordances use shared icons, tooltips, motion, and spacing.

#### FRAME-39 — Trust, provenance, and confidence disclosures lack one frame

**Severity:** S1 analytical trust and cross-panel consistency.

**Evidence:** The product treats provenance and confidence as first-class analytical
signals, but the UI frames those signals locally. `EvidenceView` renders score,
threshold, sample size, duplicates, signal inputs, and narrative as generic definition
rows. `SourceConfirmPanel` collapses file name, detected vendor, record type, and
confidence into one local sentence before a vendor selector. `SchemaMappingPanel`
renders file, best vendor match, predicate IRI, per-column confidence, skip state, and
raw mapping IRI inside a local table/card hybrid. `DataGapPanel` presents missing
signals and low-sample warnings as local grouped rows and badges. `MapLegend` exposes
heatmap, trips, drilldown, and coarse/fine geohash encodings with local meaning text
and switches, but it does not share a layer-level source, freshness, confidence,
limitations, or aggregate-versus-record disclosure affordance. `PocketGrouping`,
`LeadoMap`, and `LeadoLayerFactory` carry important fidelity semantics in code:
grouped pockets are derived geohash aggregates, geohash LOD cells are flat
non-interactive count badges, and viewport records are separately fetched full record
points. `GraphLegend` labels `derivedFrom` as data lineage while `GraphInspector`
shows edge relationships as generic connections, and Myrm's `provenance` /
`trace-lineage` capabilities return plain text confidence, source, identity, and
provenance lines. These are all trust disclosure surfaces: they tell the operator what
the app believes, why it believes it, how confident it is, whether a layer is
aggregate or granular, and whether values are provided, derived, inferred, missing, or
low-sample.

**Remediation:** Define a trust/provenance disclosure template family with variants
for evidence verdicts, source-detection review, schema-mapping review, field-level
confidence, provided/derived/inferred provenance badges, low-sample/data-gap notices,
map/graph layer disclosure, lineage edge rows, and assistant-authored provenance
summaries. The template should compose the detail-inspector, badge/swatch, vocabulary,
display-value, action-bar, table/list, and assistant identity contracts while owning
confidence scale display, provenance kind labels, source/vendor attribution,
freshness/limitations copy, aggregate-versus-record state, raw-value disclosure,
missing-signal severity, and compact responsive stacking.

**Acceptance criteria:** Evidence, source confirmation, schema mapping, data gaps,
graph lineage/connection rows, map layer info affordances, graph legend layer/type
disclosures, and Myrm provenance or lineage summaries use one trust disclosure
language. Confidence, sample size, inferred/derived/provided state, raw mapping values,
missing signals, layer freshness, aggregate/granular fidelity, limitations, and
source/vendor attribution remain readable in rails, bottom drawers, map legends, graph
inspectors, and assistant chat without each surface inventing its own label order,
badge style, or compact layout.

#### FRAME-40 — Custom interactive surfaces lack one focus and keyboard contract

**Severity:** S1 accessibility, framework adherence, and interaction consistency.

**Evidence:** The UI uses Radix and shadcn primitives for many controls, but
non-primitive interactive surfaces still decide keyboard and focus behavior locally.
`AskPanel` makes insight table rows keyboard-activatable with `tabIndex={0}` and
Enter/Space handling. `PocketsPanel` renders clickable `role="option"` rows without an
equivalent keyboard activation path. `DrilldownPanel` expands grouped rows from a
clickable `<tr>` plus a tiny glyph button, so row expansion, child-button activation,
and table semantics are split. `DataGapChart`, `RejectChart`, `AnomalyChart`,
`ExperimentsChart`, `InsightChart`, and `TimelineChart` dispatch filtering, projection,
or seek actions from Recharts `onClick`, but the chart containers are plain labelled
`div` elements with no shared keyboard equivalent or focus-visible affordance.
`LeadoMap` handles deck.gl map/country picks from canvas clicks, while the equivalent
non-pointer commands live in nearby panels only by convention. `UploadPanel` uses a
custom `role="button"` drop zone around a hidden file input, `StageModeControl` uses
real `Button` segments with `aria-pressed`, `MapStatRail` uses link-variant buttons as
compact filters, `ColorSeedPicker` uses real `Button` swatches, and map/graph legend
toggles use icon buttons. These are all actionable surfaces, but focus order, keyboard
activation, visible focus state, disabled state, role semantics, and fallback actions
differ by implementation.

**Remediation:** Define a focus/keyboard interaction template for custom actionable
rows, listbox options, chart segments, upload/drop zones, swatch buttons, map/graph
canvas controls, stage/mode segments, stat filters, expandable table rows, and compact
icon actions. The template should prefer installed primitive controls when possible and
otherwise provide a shared adapter for role, `tabIndex`, Enter/Space activation,
arrow-key expectations, focus-visible styling, pressed/selected/expanded state,
disabled state, `aria-controls`/`aria-expanded` wiring where relevant, and non-pointer
fallback actions.

**Acceptance criteria:** Clickable rows, listbox options, chart-to-filter/chart-to-seek
areas, upload/drop-zone activation, swatch selection, stage/mode controls, stat
filters, expandable rows, map/stat controls, and graph/map overlay actions expose
consistent focus rings, keyboard activation, roles, labels, `aria-expanded` where
needed, and selected/disabled states. Pointer-only interactions remain only where a
documented canvas interaction has an adjacent keyboard-accessible command.

#### FRAME-41 — Configuration field rows do not share one field frame

**Severity:** S1 responsive configuration usability and framework consistency.

**Evidence:** Configuration-like controls recur across `DrilldownControlsPanel`,
`DemoDataPanel`, `TuningPanel`, `MyrmPanel`, `MapLegend`, `MultiSelect`, source
confirmation, and schema mapping. The live UI has shared primitives for individual
controls (`Input`, `Label`, `Select`, `Switch`, `DualSlider`, `MultiSelect`), but the
field row around those controls is local: label/value pairs use different flex
structures, help text alternates between visible `type-hint`, native `title`, and no
help slot, units and current values are placed inconsistently, boolean rows sometimes
use checkbox+label and sometimes label+switch, and compact action buttons sit in local
positions. Parameter-heavy surfaces also diverge by domain: `DemoDataPanel` mixes
native range inputs with `DualSlider` for generator probabilities and money ranges,
`TuningPanel` combines introspected fields, `DualSlider`, native retained-cap range,
and number input rows, `MyrmPanel` exposes memory window as a native range input inside
the Config tab, `TimelinePanel` exposes playback as a fixed-width `DualSlider`, and
`DrilldownControlsPanel` uses private `_TypeSelect` and `_CountSlider` rows for
bucket/prefix/CIDR settings. These range-like controls repeat the same layout
ingredients with different frames: label, current value, unit, min/max bounds, one- or
two-thumb slider, optional number entry, help text, disabled state, and immediate,
debounced, or release-time commit. The result is several surfaces that are semantically
the same "configure one property or parameter" concept but do not share responsive
wrapping, disabled/error/help treatment, commit semantics, units, value readouts, or
density.

**Remediation:** Define a reusable field-frame template family for configuration rows,
boolean rows, numeric sliders, dual-range sliders, parameter-control rows, select rows,
multiselect rows, file fields, API-key/password fields, and property-control rows. The
template should own label, optional type badge, current-value and unit readout, min/max
or range disclosure, control slot, helper/error text, tooltip/help trigger, inline
action slot, disabled/loading state, dirty/auto-commit/apply state, and responsive
wrapping. The parameter-control variant should normalize generator, tuning, retained-cap,
bucket, prefix, CIDR, memory-window, timeline-cursor, date-window, probability,
currency-range, rate, threshold, and retained-record settings without forking
slider/number/help/value chrome. Range-control variants should define one-thumb,
two-thumb, and slider-plus-number layouts, unit formatting, bound disclosure, local
preview value placement, disabled reason placement, and commit-mode copy. The
property-control variant should normalize the shared
`[label] [type] [sort] [toggle]` first row plus type-dependent controls below it, so
drilldown-style filter/group/sort/exclude fields and future property-driven controls do
not fork the same row chrome. It should compose the shared primitives instead of
replacing them.

**Acceptance criteria:** Drilldown property controls, drilldown type/bucket controls,
demo generator controls, tuning fields, retained-cap controls, Myrm backend
configuration and memory controls, map legend switch rows, timeline/date-range controls,
source/schema mapping fields, and upload/file controls use the same field-frame family.
Similar fields keep the same label/value/unit/bounds/control/help/action shape,
dirty/commit state, disabled treatment, and responsive range layout in sidebars, bottom
panels, overlays, and narrow rail states.

#### FRAME-42 — Bottom-panel slots do not enforce reusable content frames

**Severity:** S1 full-drawer consistency and responsive density.

**Evidence:** `BottomPanelLayout` gives Pockets, Insights, Drilldown, Rejects, Data
Gaps, Anomalies, and Experiments one outer drawer shell, but the `header`, `filterBar`,
`utility`, `table`, and `chart` slots accept unconstrained local markup. As a result,
Pockets and Anomalies use `PanelHeader` plus `SummaryBadgeList`, Data Gaps uses
`PanelHeader` plus `PanelUtilityBox`, Rejects builds a local header and local
`ReasonSummary`, Experiments renders a bare `h2` header plus local utility buttons,
Insights puts export in a separate full-width filter row, and empty/loading/result
states are framed locally in each panel. Pockets, Insights, Data Gaps, and Anomalies
all route lone `DataExportButton` instances through the full-width `filterBar`, and
`BottomPanelLayout` comments still describe Drilldown as part of the same slot family
even though current `DrilldownPanel` bypasses that layout. The outer layout is shared,
but equivalent slot content still decides its own header/action placement, utility
summary framing, result-section title, export placement, pagination footer, empty
state, and chart caption behavior.

**Remediation:** Define a bottom-panel slot contract that composes the reusable
templates instead of allowing every panel to fill slots with bespoke frames. The
contract should define header/action, utility summary, primary result body,
result-section header, chart pane heading, export/output placement, empty/loading/error
state, pagination/window footer, and responsive slot collapse behavior. Preserve
panel-specific content, but route equivalent concepts through the same slot-level
components. Update the layout documentation comments so they name only live consumers
and the slot contracts they enforce.

**Acceptance criteria:** Every bottom drawer panel uses the same slot contract for
identity, actions, utility summaries, result bodies, chart panes, pagination/window
controls, and empty/loading/error states. `BottomPanelLayout` consumers no longer carry
local chrome for concepts covered by shared panel-slot templates, and browser evidence
shows the same slot order and responsive collapse behavior for Pockets, Insights,
Drilldown, Rejects, Data Gaps, Anomalies, Experiments, Timeline, and Tuning.
`BottomPanelLayout` comments match the live consumer set and no longer claim
unconstrained slots are a reusable content system.

#### FRAME-43 — Chart data equivalents are not template-owned

**Severity:** S1 visualization accessibility and analytical fidelity.

**Evidence:** The app uses Recharts consistently for compact analytical charts, but the
chart components only expose light semantic wrappers and pointer-driven chart actions.
`InsightChart`, `DataGapChart`, `RejectChart`, `AnomalyChart`,
`ExperimentsChart`, and `TimelineChart` render `ResponsiveContainer` plus Recharts
series and `Tooltip` instances inside `div aria-label` wrappers. They do not share a
template-owned chart summary, data-table/list equivalent, `aria-describedby` narrative,
or Recharts accessibility configuration. Several charts also truncate axis labels and
move full values into hover tooltips, while chart clicks drive filtering, projection,
or seek behavior with no shared non-pointer data selection surface. Existing result
tables sometimes sit nearby, but that relationship is local and not guaranteed by the
chart shell, especially for chart-only side panes and the timeline scrubber. `AskPanel`
decides insight-vs-semantic-hit chartability in the host panel, while `InsightChart`
independently derives the series and click label. `ExperimentsPanel` renders one chart
section per analysis in the chart rail, separate analysis tables with local export
buttons, and chart click projections through `runAnalysisProjection`; that relationship
between charted rows, exported rows, visible table rows, and projection actions is not a
shared chart/result contract.

**Remediation:** Extend the chart shell templates with a visualization accessibility
contract. Each chart variant should define an accessible title/description, compact
data summary, optional table/list fallback, relationship to the adjacent result table,
export scope, keyboard/non-pointer selection surface for chart actions, and Recharts
accessibility settings where supported. Axis truncation, tooltip-only values, capped
series, charted-row subsets, and chart-driven filtering should all have a visible or
screen-reader-readable equivalent. The shell should compose the chart data-equivalent,
result-context, file-output, quantitative signal, and analytical view-state contracts.

**Acceptance criteria:** Insights, Data Gaps, Rejects, Anomalies, Experiments, and
Timeline charts expose the same chart data-equivalent pattern. Users can understand the
charted categories, values, capped/top-N status, and chart-driven action without hover
or pointer interaction; chart shells bind titles/descriptions to the rendered chart,
adjacent table rows, export scope, and fallback data; browser acceptance includes
keyboard and screen-reader-oriented checks for chart summaries and chart-to-filter/seek
alternatives.

#### FRAME-44 — Analytical view state does not share one ownership adapter

**Severity:** S1 analytical consistency and cross-panel state reliability.

**Evidence:** Analytical panels expose the same visible concepts — sorting, grouping,
filter/projection scope, pagination/windowing, selection/highlight, and dismissed
result state — but ownership is decided panel-by-panel. `RejectPanel` uses the
FSM-backed `tableViews['rejects']` slice through `tableView()` for TanStack sorting,
filtering, pagination, and row selection. `AskPanel` keeps insight sort state in local
component state and passes `currentSort`/`onSortChange` through custom table helpers.
`ExperimentsPanel` keeps per-analysis `currentSort` and `visibleCount` in each
analysis section, plus local dismissed-result and highlighted-pocket state outside the
FSM result history. It also derives the latest retained run per analysis from
`experimentHistory`, filters those rows through the current drilldown scope, pairs each
analysis table with a chart, scrolls to a deep-linked highlighted pocket, and exposes
"Clear results" as a local dismiss action that hides the rendered latest results
without clearing shared run history. `DrilldownPanel` keeps its table sort in local
state while the drilldown scope and grouping live in the FSM. `PocketsPanel` derives
grouping from the global `groupBy` order and hard-codes score sorting, while
`DataGapPanel` derives its grouping from `groupBy` and leaves rows unsorted. These
choices affect export scope, chart/table equivalence, deep-link highlight behavior,
result-history visibility, reset behavior after `CLEAR`/`RESET_DRILLDOWN`, tab
remounts, and whether Myrm or command surfaces can reproduce a user's current result
view.

**Remediation:** Add an analytical view-state adapter template that classifies
sort/group/filter/projection/page/window/selection/highlight/dismiss/run-history state
for every result surface. Use the FSM `tableViews` model or an equivalent named adapter
where state must survive tab changes, drive exports, retain run history, preserve
deep-link highlights, or be command/Myrm-addressable; keep local state only behind an
explicit ephemeral variant with reset rules. The template should define how result
views reset on `CLEAR`, `RESET_DRILLDOWN`, new query results, tab changes, projection
changes, row/chart actions, result dismissals, and deep-link preselect/highlight
events. It should also name the difference between clearing persisted/shared result
history and hiding the current rendered result view.

**Acceptance criteria:** Pockets, Insights/Ask, Rejects, Data Gaps, Anomalies,
Experiments, Drilldown, and any chart-linked result table declare their view-state
ownership in the same adapter family. Sort/group/filter/page/window, selection,
highlight, dismiss, and run-history state has consistent reset behavior, export scope,
chart/table equivalence, command/deep-link eligibility, and visible status copy; local
state remains only for documented ephemeral interactions.

#### FRAME-45 — Temporal controls do not share one time-control frame

**Severity:** S1 analytical consistency and responsive control density.

**Evidence:** Time-based interactions are spread across several local frames.
`DateRangeScrubber` renders a map-overlay date filter with its own "Date range" label,
fixed-width start/end labels, reset button, disabled logic, and local date formatter.
`TimelinePanel` renders a separate map-overlay lifecycle with load, loading, error,
play/pause, stop, a fixed-width playback slider, current timestamp text, and a floating
timeline chart. `TimelineChart` is another seek surface over the same time domain, while
`usePlaybackController` advances the cursor and dispatches `SEEK`/`FLY_TO` from a local
rAF loop. Myrm also exposes `set-date-window`, `show-timeline`, and `play-timeline`
capabilities. These are all temporal controls, but range filtering, playback position,
chart seek, load/play/stop state, reset behavior, timestamp formatting, and active
scope disclosure do not share one UI frame or vocabulary.

**Remediation:** Define a temporal-control template family with variants for date-range
filters, single-cursor playback scrubbers, mini timeline charts, and assistant-commanded
time actions. The template should own time labels, formatter choice, range/cursor value
placement, reset/stop/play icons, disabled/loading/error states, active-scope copy,
chart-to-scrubber association, keyboard semantics, and compact map-overlay/bottom-panel
placement.

**Acceptance criteria:** Date-range filtering, timeline loading/playback, chart seek,
and Myrm time commands use one temporal-control family with consistent labels,
icons/tooltips, value formatting, source/scope disclosure, reset/stop behavior,
keyboard access, and responsive layout at the map-stage minimum widths.

#### FRAME-46 — Sensitive credential fields do not have a dedicated secure-input frame

**Severity:** S1 credential handling clarity and right-rail trust.

**Evidence:** LLM provider setup treats API keys, backend choice, and preferred models
as ordinary right-rail field rows. `_ConfigTab` stores API keys in `ApiKeyStore`, which
persists the per-provider map to `localStorage` under `leadography-llm-keys`, then
renders each key as a compact `Input type='password'` with a local label, no clear
button, no reveal/copy policy, no persistence disclosure, and no field-level validation
or saved-state feedback. `ActiveBackend` and `PreferredModels` persist adjacent backend
and model preferences in the same localStorage family, while `LlmProvider.resolveConfig`
passes the serialisable key map across the worker boundary for adapter construction.
These are not ordinary text inputs: they are sensitive credential controls whose UI
needs to explain storage, masking, clearing, validation, and runtime availability.

**Remediation:** Define a sensitive-credential field template for API keys and adjacent
provider credentials. The template should compose the shared field-frame/form-control,
status/live-region, action-bar, and help/tooltip contracts while owning masked value
display, optional reveal/copy behavior, clear/remove action, localStorage persistence
disclosure, saved/unsaved/error state, backend recheck affordance, and provider-specific
validation copy. Keep storage behavior explicit in UI text so users know whether a key
is stored locally, sent to a worker, or absent.

**Acceptance criteria:** Myrm backend API-key rows and future credential-like provider
fields use one secure-input family with consistent masking, clear/reveal policy,
persistence disclosure, validation/status feedback, keyboard access, and compact
right-rail layout.

#### FRAME-47 — Raw technical details do not share a progressive-disclosure frame

**Severity:** S2 scanability, operator trust, and compact-panel density.

**Evidence:** Several UI surfaces expose raw or internal values as ordinary text instead
of routing them through one technical-detail disclosure pattern. `SchemaMappingPanel`
shows predicate IRIs inline beneath every select inside a narrow three-column rail
table; its select options use a local `_predicateLabel` helper while the native
`title` carries the raw predicate and the selected raw IRI repeats as inline rail text.
`GraphInspector` renders full node properties and edge neighbors as normal
right-aligned label/value rows, even when the value is an IRI-like identifier or a raw
property value. `DrilldownPanel` falls back to `JSON.stringify(richValue)` when a tree
row value is not already shaped as a simple label. `EvidenceView` stringifies
object-valued signal inputs directly in a definition list. `RejectEntry` exposes
`uploadId` and selected raw row fields as local
definition-list text, `PocketsPanel` prints `pocketId` directly beneath the pocket
label, and `ExperimentsPanel` uses `title={val}` on pocket-id cells while displaying a
humanized pocket label. Myrm's Reasoning tab renders capability names, formatted args,
and observations as indented `type-hint` paragraphs, with unhandled capabilities
falling back to `key=JSON.stringify(value)` text. The `trace-lineage` and `provenance`
capabilities also return raw entity IRIs and multi-line provenance chains. These values
are useful for inspection, debugging, copy/paste, and trust verification, but the app
has no shared reveal/collapse control, clipboard/copy affordance, copied/error
feedback, or policy for when raw values live in primary rows, secondary details,
tooltips, expandable blocks, or chat traces.

**Remediation:** Add a technical-detail disclosure template for raw identifiers, IRIs,
JSON/object values, capability args, observations, lineage chains, and graph/entity
metadata. The template should compose the detail-inspector, vocabulary, display-value,
trust/provenance, chat-frame, and action-bar contracts while owning collapsed summary
labels, monospace value styling, truncation, wrapping, copy action, optional reveal,
copied/error feedback, line-count caps, raw-versus-human label pairing, screen-reader
labels, and compact right/left-rail behavior. Raw identifiers should have a consistent
"display label plus raw value" pairing so the human-readable label, raw id/IRI, and
copy target do not drift across tables, inspectors, rails, and chat traces. The
copy/reveal action should compose the icon-action, tooltip/help, action-availability,
focus/keyboard, and display-value patterns instead of introducing local buttons or
native-title-only discoverability.

**Acceptance criteria:** Schema mapping predicates, graph inspector raw values,
evidence signal objects, reject upload/raw fields, pocket ids, experiment pocket ids,
Myrm reasoning args/observations, provenance lines, and lineage IRIs use one
technical-detail disclosure language. Raw/internal values are available when needed,
copyable where useful with visible copied/error feedback, and compact by default
without forcing rail tables, graph overlays, evidence panels, analytical rows, or chat
traces to carry unbounded debug text in their primary reading path. Native `title`
attributes are used only as overflow hints, not as the only place where a raw value can
be inspected or copied.

#### FRAME-48 — Exclusive choices and mode selectors use mismatched control semantics

**Severity:** S1 framework correctness, accessibility, and cross-panel consistency.

**Evidence:** The app has several "choose exactly one" interactions, but they are
rendered with different primitives and state semantics. `StageModeControl` implements
2D/3D/Graph as a custom segmented button group with `aria-pressed` buttons and inline
active styling, plus a local absolute-positioned container and `letterSpacing: '0.08em'`
despite the zero-letter-spacing typography contract. `BottomTabBar`, `MyrmPanel`,
`MapLegend`, and `GraphLegend` use Radix `Tabs` for compact view selection, with
separate sizing and state ownership covered by `FRAME-8` and `FRAME-30`.
`SourceConfirmPanel` uses a `Select` for the per-upload vendor
override. `_ThemeTab` uses one `Switch` for light/dark mode, which is a binary
exclusive choice. `_ConfigTab` exposes LLM backend selection as multiple `Switch`
controls even though the code comments and handlers state that backend toggles are
mutually exclusive and always reflect one effective backend; turning one backend on
turns others off, while turning the active one off falls back to `none` or `auto`.
These are all mode or exclusive-choice controls, but the UI does not share a rule for
when to use tabs, segmented controls, radio groups, selects, switches, or checkboxes, so
selection semantics, active-state language, keyboard behavior, and compact layout vary
by surface.

**Remediation:** Define an exclusive-choice/mode-selector template family with variants
for tabbed view navigation, segmented stage modes, binary theme mode, compact select
choices, and radio-card/provider choices. Reserve `Switch` for independent boolean
toggles such as layer visibility, trips visibility, and config booleans; use radio or
segmented-choice semantics for mutually exclusive provider/backend choices. The
template should compose the tab, field-frame, focus/keyboard, tooltip/help,
action-dispatch, and state-ownership contracts while owning accessible names, grouped
roles, selected/pressed state, disabled/unavailable options, active summary copy,
command/deep-link eligibility, responsive rail/overlay sizing, and typography/density
rules including the zero-letter-spacing constraint.

**Acceptance criteria:** Stage mode, bottom/Myrm/legend view tabs, source vendor
override, theme mode, LLM backend selection, and future exclusive choices use one
choice/mode selector language. Mutually exclusive choices do not appear as independent
switches, independent boolean toggles do not appear as tabs or radios, and browser
acceptance verifies keyboard selection, active-state announcement, unavailable-option
treatment, and compact behavior in rails, overlays, and the bottom drawer.

#### FRAME-49 — Disabled and unavailable actions lack one reason-disclosure contract

**Severity:** S1 action clarity, accessibility, and operator confidence.

**Evidence:** Many action surfaces encode availability in local `disabled` props or
opacity without a shared explanation pattern. `DataExportButton` disables Export when
`rows.length === 0`, but the trigger has no visible or tooltip reason. `AskPanel`
disables Ask when the question is empty and disables all preset buttons while any preset
is pending, with only the active preset changing to `Running...`. `ExperimentsPanel`
disables every analysis launcher while one analysis is pending and shows a separate
spinner below the button group. `DemoDataPanel` disables Download and Gen & Ingest when
ingesting, when no platform is selected, or when count is zero, but the footer actions
do not disclose which precondition blocks them. `MyrmPanel` dims the entire backend list
with `opacity-50 pointer-events-none` while probing, disables backend switches when a
provider is not runnable, and disables "No LLM" when no runnable model exists; readiness
and needs-action copy exists elsewhere in the row but is not attached as the action's
disabled reason. Other surfaces do better locally: `DrilldownControlsPanel` pairs
disabled exact-value filters with "No exact values discovered yet for this field", and
`MapLegend` changes the Trips meaning to "No click->lead pairs in this dataset" or
loading copy before disabling the trips switch. The UI therefore has no single
availability contract for disabled, pending, blocked, empty, unavailable, and
needs-action controls. Shared primitives also default to `disabled:pointer-events-none`
or disabled opacity, so any tooltip/explanation strategy must explicitly decide when a
disabled-looking control stays focusable or when the reason moves to an adjacent
described element.

**Remediation:** Define an action-availability template that can be composed by
action bars, command launchers, field frames, file-output controls, choice/mode
selectors, and map/legend toggles. The template should own disabled reason text,
pending/busy reason text, blocked preconditions, empty-result preconditions,
needs-action provider copy, `aria-describedby` wiring, tooltip/help fallback for compact
buttons, live-region updates for state changes, and whether disabled controls remain
focusable for explanation. It should also define region-level busy/disabled treatment
so a whole list or form is not dimmed without per-action reasons. Keep native disabled
behavior where appropriate, but do not let a disabled or dimmed control be the only
explanation of why an action is not available.

**Acceptance criteria:** Export, Ask, insight presets, experiment launchers, demo
download/ingest, Myrm backend choices, drilldown filters, schema mapping confirmation,
timeline/trips controls, and future unavailable actions share one availability language.
Every disabled, pending, blocked, or unavailable action has a visible, tooltip, or
screen-reader-associated reason; compact rails and overlays preserve the reason without
wasting space; browser acceptance verifies keyboard/focus behavior and announcements
for representative disabled and busy controls, including primitive-disabled buttons,
switches, selects, and region-level busy states.

#### FRAME-50 — First-run and no-data activation paths do not share one journey frame

**Severity:** S1 onboarding clarity and cross-panel activation consistency.

**Evidence:** A fresh workspace presents several entry points that all answer the same
operator question, "how do I get useful data into the app?", but each surface frames it
independently. `LeftPanel` exposes two open accordions, "Bring your own export" and
"Try it now", each with long `helpContext` text. `UploadPanel` renders a custom dashed
drop zone with upload format copy. `DemoDataPanel` opens with a full-width "Try it now
-- load sample data" button and then advanced generator controls. `MyrmPanel` emits a
welcome chat turn telling users to upload a vendor export or pick Demo Data and click
Gen & Ingest, while the guided-tour card separately presents step count, waiting text,
`Next`, and `Skip tour`. Myrm also emits stalled-import nudges such as source
confirmation and schema-mapping instructions as plain chat turns. Bottom drawer panels
show local empty copy in multiple shapes: Pockets, Rejects, Data Gaps, and Anomalies
split utility text ("No ... to group by yet") from centered table copy ("No ...
detected/rows"), Ask says to ask a question or run a preset, Experiments says to run an
analysis from the left, and Drilldown/Drilldown Controls say to load data or wait for
discovered fields. These empty panels do not link back into the same
upload/demo/onboarding/import-resolution activation frame. These surfaces are one
first-run/no-data journey, yet primary action, secondary action, sample-data path,
bring-your-own-data path, assistant guidance, progress/waiting state, stalled-import
state, and empty analytical panels do not share a common frame or handoff language.

**Remediation:** Define a first-run/no-data activation template that composes the
panel-state, guidance/task, import pending-work, CTA, action-availability, and
left-rail workflow templates. The template should own the primary "load sample data"
path, secondary upload path, optional advanced generator path, assistant-authored
guidance attachment, guided-tour progress, waiting/progress state, empty analytical
panel back-links, stalled-import next action, and responsive placement in left rail,
right rail, bottom drawer, and stage overlays. Empty panels should be able to present
compact next steps without duplicating the full onboarding copy, and assistant nudges
should point to the same activation/pending-work frame instead of restating local
instructions.

**Acceptance criteria:** Fresh workspace, upload, demo generation, Myrm welcome/tour,
stalled import resolution, and no-data bottom panels share one activation journey.
Users see consistent primary and secondary actions, progress/waiting language,
assistant guidance, import-resolution next actions, and compact empty-panel next steps
across side rails and bottom drawer; browser acceptance verifies the no-data path from
first load through sample ingest, bring-your-own upload, source confirmation, and schema
mapping without orphaned empty panels or conflicting instructions.

#### FRAME-51 — Picker option rows do not share one option-content template

**Severity:** S2 picker consistency, density, and scanability.

**Evidence:** Option pickers recur across the app, but the row content inside those
pickers is shaped locally. `MultiSelect` supports only `{ label, value, invalid }`,
renders every row as a `DropdownMenuItem` with a `Label` and `Switch`, and puts selected
summary text in a separate local header. `DrilldownControlsPanel` packs exact-value
filter counts into option labels such as `value · count`, renders tier filter options
without tier meaning/action text, and marks currently invalid facet options only with
opacity. `DemoDataPanel` uses the same `MultiSelect` for target countries even though
country options are different from drilldown facets and may need code/name treatment.
`SchemaMappingPanel` uses `SelectItem title={opt}` for raw predicate IRIs while showing
only the humanized predicate label in the menu, then renders the raw IRI below the
trigger. `SourceConfirmPanel` renders source vendors as plain labels even though the
surrounding task card carries detected model, record type, and confidence metadata.
`MyrmPanel` renders provider model options as plain model-name strings with no
provider/readiness metadata. `DataExportButton` renders file format choices as plain
dropdown items. These are all picker option rows, but primary label, secondary metadata,
count badge, invalid/currently-unavailable state, swatch/icon slot, raw identifier
disclosure, selected indicator, and compact wrapping differ by picker. The same missing
row schema also blocks a clean `cmdk` adoption path because command-list rows would need
the same label/metadata/count/unavailable slots rather than another local string shape.

**Remediation:** Define a picker-option template family for select, dropdown,
multiselect, command-list, and menu options. The template should support primary label,
secondary description, count/value badge, swatch or icon slot, raw technical value,
selected/current state, invalid-but-visible state, disabled/unavailable reason,
tooltip/help fallback, search tokens, and compact/narrow wrapping. The template should
compose vocabulary labels, display-value formatting, technical-detail disclosure,
action-availability, exclusive-choice, facet, field-frame, and command/search contracts
while preserving the correct underlying Radix primitive semantics for select, menu, and
multiselect variants.

**Acceptance criteria:** Drilldown facet values, tier filters, target countries,
schema-mapping predicates, source vendors, Myrm provider models, export formats, and
future command/picker options share one option-row language. Counts, metadata, raw
values, selected marks, invalid/unavailable states, and swatches/icons appear in
consistent slots; compact menus remain readable in side rails and overlays without
encoding metadata into ad hoc label strings or native `title` attributes; command/search
rows reuse the same option content contract instead of defining a parallel command item
shape.

#### FRAME-52 — Contextual help content does not share one disclosure hierarchy

**Severity:** S2 comprehension, accessibility, and copy consistency.

**Evidence:** Explanatory content appears in several UI channels without one hierarchy
for what belongs where. `AccordionSection` accepts long `helpContext` strings and shows
them in a small help-icon tooltip. `TermHint` uses dotted-underlined inline glossary
tooltips for domain terms. `PanelHeader` renders visible descriptions under bottom-panel
titles. `SummaryBadgeList` renders optional hint text below badge rows. `TuningPanel`
renders group hints as inline `type-hint` copy and also places detailed field
descriptions in native `title` attributes. `DemoDataPanel` uses native `title` blocks
for generator-control explanations. Recharts chart components use their own tooltip
content style for data values. `MultiSelect` uses native `title` to expose selected
summary overflow, while `SchemaMappingPanel`, `DataGapPanel`, `AskPanel`,
`AnomalyPanel`, `TimelinePanel`, and `MapStatRail` use native `title` for raw IDs,
pocket actions, transport actions, and stat actions. Myrm emits onboarding, import,
degraded-backend, and configuration guidance as chat turns or local cards. These
surfaces all explain concepts, controls, data, or next actions, but the UI does not
have one rule for visible description versus inline hint versus glossary definition
versus action tooltip versus overflow disclosure versus data tooltip versus
assistant-authored guidance.

**Remediation:** Define a contextual-help hierarchy template with variants for panel
description, section help, field help, glossary term hint, action tooltip, data/chart
tooltip, overflow disclosure, utility-row hint, and assistant guidance. The template
should own content length limits, visible-versus-on-demand placement,
icon/underline/affordance choice, `aria-describedby` and tooltip wiring, mobile/touch
access, glossary fallback, relationship to native `title` overflow-only exceptions,
and escalation from compact hint to expanded disclosure when help text is long. It
should compose the vocabulary, field-frame, panel-header, chart, guidance/task,
technical-detail, display-value/value-cell, and action-availability contracts without
duplicating the same explanation in multiple channels.

**Acceptance criteria:** Accordion help, glossary terms, panel descriptions, summary
badge hints, tuning/demo field help, chart tooltips, action tooltips, and Myrm guidance
use one help hierarchy. Users can predict whether an explanation is visible,
hover/focus-triggered, expandable, overflow-only, data-only, or assistant-authored;
keyboard and touch users can reach equivalent help; native `title` is limited to
documented overflow cases; long help does not crowd compact rails or disappear behind
hover-only affordances.

#### FRAME-53 — Control commit semantics do not share one apply/save contract

**Severity:** S1 operator predictability and configuration safety.

**Evidence:** Controls that look similar take effect through different local contracts.
`TuningPanel` debounces number edits and dispatches boolean edits immediately, then uses
group-specific hints to explain which settings apply live and which apply only at next
upload (`src/app/panels/TuningPanel.tsx:105`, `src/app/panels/TuningPanel.tsx:230`).
`DemoDataPanel` changes generator config immediately but requires Download or Gen &
Ingest for the configuration to produce data (`src/app/panels/DemoDataPanel.tsx:98`,
`src/app/panels/DemoDataPanel.tsx:103`). `DrilldownControlsPanel` has both explicit
`RUN_DRILLDOWN` dispatch and auto-run behavior after scope/data changes, while Reset and
Use Recommended are local action patterns (`src/app/panels/DrilldownControlsPanel.tsx:705`).
`SourceConfirmPanel` stages source selection until Confirm, and `SchemaMappingPanel`
keeps mapping edits local until Confirm Mapping (`src/app/panels/SourceConfirmPanel.tsx:41`,
`src/app/panels/SchemaMappingPanel.tsx:88`). `MyrmPanel` saves theme changes
immediately, saves API keys while typing and rechecks availability on blur, and persists
backend/model preferences through separate stores (`src/app/panels/MyrmPanel.tsx:252`,
`src/app/panels/MyrmPanel.tsx:319`). `DateRangeScrubber` previews slider movement
locally and commits on slider release (`src/app/panels/DateRangeScrubber.tsx:135`).
These are all configuration or filter controls, but the UI lacks one visible grammar for
immediate, debounced, commit-on-release, save-on-blur, confirm-required, run-required,
persisted preference, next-upload, and current-session effects.

**Remediation:** Define a commit/apply semantics template for control rows, grouped
settings, filters, and preferences. The template should expose the commit mode, effect
scope, persistence scope, dirty/saved/pending/error state, reset/cancel/undo affordance,
required terminal action, and `aria-live` status copy. Variants should cover immediate
apply, debounced apply, commit-on-release, save-on-blur, explicit Apply/Run, explicit
Confirm, persisted preference, next-upload-only, and current-session-only effects. The
contract should compose the field-frame, persistent action-bar, UI-state ownership,
action-availability, contextual-help, sensitive-credential, and analytical view-state
templates so equivalent controls explain when they take effect in the same slot and
language.

**Acceptance criteria:** Tuning, demo generation, drilldown controls, source
confirmation, schema mapping, Myrm backend/API/model/theme settings, date range filters,
and future configurable panels share one commit/apply language. Users can tell whether a
change is already applied, pending a Run/Confirm action, saved locally, waiting for blur,
limited to the current session, or applied only to the next upload; reset and disabled
states use the same placement, copy, and accessibility behavior.

#### FRAME-54 — Chart series adapters do not share one data-shaping contract

**Severity:** S2 chart consistency, accessibility, and analytical fidelity.

**Evidence:** The app has several pure chart data adapters, but each owns its own
series shape, row cap, label fallback, null-value policy, sorting, truncation, and
chart-click key. `AnomalyChartData` groups severity counts by metric and sorts by total
(`src/app/panels/AnomalyChartData.ts:12`). `DataGapChartData` groups by missing-signal
key and sorts by count (`src/app/panels/DataGapChartData.ts:10`). `RejectChartData`
locally truncates long reject reasons and groups by the prefix before `:`
(`src/app/panels/RejectChartData.ts:10`). `InsightChartData` discovers numeric columns,
chooses the first non-numeric label key, caps rows at 15, and returns a custom
`shownCount`/`totalCount` shape (`src/app/panels/InsightChartData.ts:19`).
`ExperimentsChartData` uses a separate 15-row cap, converts rates to percentages, and
fills missing values as zero for creative, holdout, and landing charts
(`src/app/panels/ExperimentsChartData.ts:17`). `TimelineChartData` sorts buckets by
time and collapses centroid magnitudes into one activity value
(`src/app/panels/TimelineChartData.ts:16`). These adapters all feed equivalent compact
chart panels, but the decisions that affect labels, caps, tooltips, data equivalents,
and non-pointer chart actions are not template-owned.

**Remediation:** Define a chart-series adapter contract that every chart shell consumes.
The contract should include series identity, label key, action key, metric/value keys,
display formatter, row/top-N cap, null/missing-value policy, sort policy,
truncation/full-label disclosure, tooltip payload shape, data-equivalent rows, and
non-pointer selection options. Keep domain-specific reducers where needed, but make
their output conform to one chart-series shape that composes the chart shell,
interactive-chart, chart data-equivalent, display-formatting, technical-detail, and
analytical view-state templates.

**Acceptance criteria:** Insight, semantic-hit, experiments, rejects, anomalies,
data-gaps, drilldown-adjacent, and timeline charts expose series metadata through one
adapter family. Row caps, "showing N of M" copy, label truncation, null handling,
tooltip values, click/keyboard action keys, and data-equivalent rows are predictable
across chart types and can be browser-verified without inspecting per-chart source.

#### FRAME-55 — Utility rail content does not share one compact row taxonomy

**Severity:** S2 density, scanability, and bottom-panel consistency.

**Evidence:** `BottomPanelLayout` gives analytical tabs one utility slot, but the
content inside that slot is still shaped locally. `RejectPanel` renders `ReasonSummary`
as a bordered raised box with a title, Clear filter link, ghost button rows, and count
badges (`src/app/panels/RejectPanel.tsx:190`). Pockets and Anomalies use
`SummaryBadgeList` for tier/severity badge filters (`src/app/panels/PocketsPanel.tsx:303`,
`src/app/panels/AnomalyPanel.tsx:292`). `DataGapPanel` uses `PanelUtilityBox` for
surface-warning rows with a warning glyph and link-styled buttons
(`src/app/panels/DataGapPanel.tsx:398`). `ExperimentsPanel` uses a plain vertical stack
of full-width launcher buttons, a spinner, inline error text, and a Clear results
button (`src/app/panels/ExperimentsPanel.tsx:633`). Empty utility slots render plain
`type-label` spans. These are all compact utility-rail content, but row height, group
title placement, active state, count badge slot, severity/icon slot, clear/reset action,
empty state, and loading/error treatment are not governed by one template.

**Remediation:** Define a utility-rail content template family for summary badge rows,
reason/category filters, warning rows, command launchers, status/error rows, and empty
utility text. The template should own group title placement, row density, icon/severity
slot, count badge slot, active/pressed state, clear/reset action placement, loading and
error placement, keyboard semantics, wrapping/truncation, and when a bordered utility
box is allowed. It should compose facet/filter summary, action-bar, status-frame,
badge/swatch, communication, and bottom-panel slot contracts without forcing every
utility rail into the same behavior.

**Acceptance criteria:** Pockets, Rejects, Data Gaps, Anomalies, Experiments, and future
bottom-panel utilities use one compact rail language for filter summaries, warning
lists, launch buttons, status/error messages, empty utility states, and clear actions.
The utility rail fits more analytical context at the same drawer height without losing
counts, active states, or keyboard-accessible actions.

#### FRAME-56 — Third-party canvas controls sit outside the overlay template system

**Severity:** S2 responsive control placement, theming, and compliance.

**Evidence:** App-owned map controls use `MapOverlayControl`, but MapLibre's injected
attribution control is handled by local DOM manipulation. `MapLibreCanvas` queries
`.maplibregl-ctrl-attrib.maplibregl-compact-show` to force the attribution control back
to compact mode, then queries `.maplibregl-ctrl-attrib` again and writes
`style.marginBottom = "56px"` so it clears `TripsToggle`
(`src/app/map/MapLibreCanvas.tsx:108`, `src/app/map/MapLibreCanvas.tsx:125`). The
placement math copies `MapOverlayControl` stacking comments, but the control itself is
not represented in the overlay inventory, responsive geometry tokens, theme-role
contract, focus/keyboard checks, or browser acceptance. Legal attribution, third-party
map controls, and app-owned overlay pills therefore compete for the same corners through
separate systems.

**Remediation:** Define a third-party canvas-control adapter template for MapLibre,
deck.gl, Cosmos, and future renderer-owned controls. The adapter should own reserved
overlay slots, collision/clearance rules, responsive collapse behavior, theme overrides,
z-index/layer placement, legal-attribution accessibility, focus behavior, and browser
acceptance hooks. Renderer-owned DOM should be registered as an overlay participant
instead of patched with one-off selectors and pixel offsets.

**Acceptance criteria:** MapLibre attribution, map/stage overlay pills, graph overlays,
D-pad/mode controls, and future renderer-owned controls share one placement and
responsive collision policy. Browser evidence verifies attribution remains visible,
keyboard-reachable where interactive, legally intact, theme-compatible, and non-overlapping
with app controls at desktop, narrow desktop, tablet, and mobile widths.

#### FRAME-57 — Reusable row anatomy is split across close row concepts

**Severity:** S1 template consistency, density, and keyboard behavior.

**Evidence:** The app has several row-oriented template findings, but the shared base
row anatomy is still implicit. `PocketRow` renders a selectable analytical record with
primary label, secondary id, badge, count, score, and selected border. `SemanticHitRow`
renders a semantic result as a plain list item with an inline link action, score text,
and optional clamped excerpt. `ExperimentsPanel` renders highlighted raw table rows and
pocket actions inside individual table cells. `GraphInspector` renders properties and
connections as local label/value flex rows. `DataGapPanel` renders utility warnings as
list rows with a warning glyph and link-styled button. `MyrmPanel` renders reasoning
trace rows as plain text blocks with indented metadata and observations, while
`SourceConfirmPanel` renders import detections as raised list cards with metadata,
select, and confirm action. Inline row commands also differ: semantic hit ids,
anomaly pocket labels, anomaly explain actions, grouped data-gap projection labels, and
experiment table cells all trigger scope, projection, assistant, or map actions from
different row slots. These are all compact rows that combine identity, metadata,
status, counts, and optional actions, but each chooses its own primary slot, secondary
slot, badge/icon slot, inline action slot, trailing action slot, selected/focus state,
truncation, wrapping, border, and row height.

**Remediation:** Define a base row-anatomy contract consumed by the specialized row
templates: analytical record row, selectable item row, picker-option row, utility-rail
row, fact/detail row, trace-step row, pending-work row, and table-cell action row. The
contract should own primary/secondary text slots, metadata/count slots, badge/swatch or
icon slot, inline action slot, trailing action slot, selection/pressed/focus states,
unavailable state, wrapping and truncation behavior, compact density, and keyboard
activation expectations. Specialized
templates can vary semantics and content, but they should compose the same row anatomy
instead of rebuilding row chrome locally.

**Acceptance criteria:** Pockets, semantic hits, experiment rows, graph inspector rows,
data-gap warning rows, Myrm reasoning steps, source-confirmation detections, picker
options, table-cell action rows, inline assistant/projection actions, and utility rows
share one row anatomy with consistent density, slot ordering, focus/selection behavior,
action placement, and responsive wrapping across side rails, bottom panels, overlays,
and tables.

#### FRAME-58 — Result scope and window context is disclosed through local hint text

**Severity:** S1 analytical clarity, export trust, and responsive density.

**Evidence:** Panels repeatedly need to explain what slice of data the operator is
viewing, but the context frame is local each time. `DrilldownPanel` renders `Scope:
{scopeLabel}` as a truncated header hint beside reset/projection actions.
`ExperimentsPanel` renders `Showing N of M rows` as a footer-like row with a Show more
button. `InsightChart` renders `Showing top N of M` inside the chart shell. `RejectPanel`
uses header badges, cap warnings, retained-count text, filter-retained text, and export
placement as separate local rows. `DateRangeScrubber` shows date-range endpoints and
reset as a map-overlay control without the same active-scope grammar. `MapStatRail`
renders clickable aggregate counts as title-backed links, and `DataExportButton`
exports host-supplied rows without displaying row count, active scope, or filename in
the shared trigger. These surfaces all describe current scope, visible window, active
filter/projection, count, and export target, but they use different label wording,
placement, truncation, count formatting, action attachment, and responsive behavior.

**Remediation:** Define a result-context strip template for analytical panels, chart
shells, export triggers, utility rails, and map/stage overlays. The template should own
scope label, active filter/projection label, visible-window count, retained/total count,
cap/window warnings, source dataset label, filename/export target disclosure, reset/show
more/action slots, active-scope chip/breadcrumb placement, and compact
wrapping/truncation rules. It should compose the display-value/value-cell, analytical
view-state, file-output, facet/filter summary, trust/provenance, result-window footer,
and CTA contracts.

**Acceptance criteria:** Drilldown, Insights, Experiments, Rejects, Data Gaps,
Anomalies, Pockets, Timeline, map stat rail, date range scrubber, and export controls
share one compact context strip for scope, filter/projection, visible window, counts,
cap warnings, active-scope breadcrumbs, reset/show-more actions, and export target
disclosure at desktop, narrow desktop, tablet, and mobile widths.

#### FRAME-59 — Quantitative signal displays lack one score and confidence frame

**Severity:** S1 analytical readability and template consistency.

**Evidence:** The UI repeatedly exposes normalized analytical signals, but each surface
chooses a local visual frame. `DrilldownControlsPanel` shows property coverage as
inline hint text in grouping rows and as an outline badge in filter rows, while the same
rows also show cardinality/value counts. `PocketsPanel` renders tier, lead count, and
score as a badge plus a right-aligned text stack. `EvidenceView` renders score,
threshold floor, sample size, duplicates, and signal values as definition-list text.
`SourceConfirmPanel` folds detection confidence into a file/vendor sentence, and
`SchemaMappingPanel` renders per-column confidence as a bare monospace table cell.
`ExperimentsPanel` formats score, confidence, lift, information gain, and rate deltas as
plain percent table cells, while `ExperimentsChart` uses a separate chart encoding for
confidence and information gain. `AskPanel` renders semantic hit scores as inline text
and a chart title. These are all score-like signal displays, but they do not share a
compact frame for value, scale, quality label, threshold/baseline, sample support,
confidence/provenance, trend/delta, and table-row/chart-row/narrow-rail variants.

**Remediation:** Define a quantitative signal frame with variants for compact text,
badge, meter, table cell, definition row, chart companion, and assistant narration. The
frame should own percent/score formatting, confidence scale labels, threshold or floor
comparison, coverage/cardinality pairing, sample-size disclosure, low-sample state,
delta/trend treatment, null/unknown state, color semantics, tooltip/help text, and
responsive stacking. It should compose the display-value/value-cell, trust/provenance,
metric/fact row, badge/swatch, chart data-equivalent, result-context, and vocabulary
contracts so score-like values read consistently across analytical surfaces without
forcing every value into a chart.

**Acceptance criteria:** Scores, confidence values, coverage percentages, thresholds,
information gain, lift/rate deltas, sample support, and low-sample states share one
quantitative signal family across drilldown controls, pockets, evidence, source
confirmation, schema mapping, experiments, semantic search, charts, tables, and Myrm
narration. Compact rows, badges, meters, chart companions, and table cells keep the same
scale vocabulary, threshold/support disclosure, color semantics, and responsive shape.

#### FRAME-60 — Shared components expose wrapper APIs instead of full template contracts

**Severity:** S1 template reuse, responsive consistency, and remediation efficiency.

**Evidence:** Several shared components exist, but their contracts stop at wrapper or
single-slot behavior, so callers still invent the surrounding frame. `PanelHeader`
only supports title, description, and count; panels that need export, run, reset,
status, or scope text create separate bars or local header rows. `BottomPanelLayout`
shares an outer shell, but its unconstrained `header`, `filterBar`, `utility`, `table`,
and `chart` slots let every consumer decide action placement, result context, chart
heading, and empty state. `PanelUtilityBox` always renders a bordered raised card with
a title/action/body shape, so utility summaries that need dense rows, grouped metrics,
or non-card rail content either nest another frame or bypass the component.
`SummaryBadgeList` is tied to `PanelUtilityBox`, filters zero-count items, owns a local
"Clear filter" link, and cannot express the same count-row frame in chart legends,
map rails, result context strips, or compact sidebars. `DataExportButton` owns only the
trigger/menu interaction and has no template-level row count, target label, placement,
busy state, or integration with the panel header/action contract. `Spinner` provides a
good primitive, but loading surfaces still own state copy, frame, spacing, and
live-region placement locally. These shared pieces reduce duplication at the atom
level, but they do not yet make close concepts share the same UI framing.

**Remediation:** Harden shared components into template contracts before broad panel
adoption. Each reusable frame should declare supported variants, required semantic
slots, responsive collapse behavior, action placement, status/error/empty states,
keyboard/focus semantics, density roles, and permitted composition points. Keep small
primitives such as `Badge`, `Button`, `Spinner`, and menu items as atoms, but route
surface concepts through higher-level contracts: panel header/action, bottom slot,
utility summary, count-row/list summary, file-output action, state surface, and result
context. When a panel needs a new shape, extend the shared contract rather than
wrapping it in local bars, nested cards, or one-off flex rows.

**Acceptance criteria:** Shared UI components enforce reusable framing rather than
acting as unconstrained containers. Bottom panels, rails, overlays, charts, maps,
Myrm, and workflow cards consume template-level components for headers/actions,
utility summaries, count rows, export/file output, state surfaces, and result context.
No surface adds local chrome around a shared wrapper to recover missing action,
status, count, scope, responsive, or empty-state behavior.

#### FRAME-61 — Domain taxonomies do not own ordering and interaction semantics

**Severity:** S1 semantic consistency and cross-surface predictability.

**Evidence:** Tier terminology is partially centralized in `TierVocab`, but the UI
still splits taxonomy behavior across local orders and local interaction frames.
`TierVocab` declares a display order of `scale`, `watchlist`, `uncertain`, `poison`,
and `MapLegend`, `GraphLegend`, `DrilldownControlsPanel`, and `PocketsPanel` consume
`TierVocab.all()` for visible tier rows or summaries. `DrilldownScope` defines a
separate `TIER_ORDER` of `poison`, `scale`, `uncertain`, `watchlist` for default tier
selection, filter-state construction, and drilldown scope serialization.
`PocketGrouping` defines another `TIER_SEVERITY` order for dominant-tier aggregation,
while `LeadoLayerFactory` keeps a local layer ordering array. `PocketsPanel` maps tier
keys to local badge classes, `EvidenceView` owns tier floor/threshold phrasing, and
`ExperimentsPanel` validates `currentTier` values through `TierVocab.all()` but renders
them as generic enum table cells. The same taxonomy appears as filters, legends,
badges, summaries, evidence facts, experiment rows, graph colors, map layers, and Myrm
copy, but the reusable contract only covers label/action/meaning/color lookup. Order,
severity precedence, selected/disabled filter state, threshold copy, table-cell
presentation, and map/graph draw semantics remain local decisions.

**Remediation:** Promote product taxonomies such as lead tier, severity, provider
status, experiment analysis type, and source/vendor type into reusable UI taxonomy
contracts. Each contract should own display order, severity/priority order, filter
serialization order, label/code/meaning/action copy, color/swatch/badge mapping,
selected/disabled state, compact table-cell rendering, chart/legend row rendering,
threshold/support copy, and assistant narration vocabulary. UI surfaces should choose
named variants from the taxonomy contract rather than recreating order arrays,
membership checks, badge classes, threshold sentences, or enum-cell fallbacks locally.

**Acceptance criteria:** Tier, severity, provider, vendor, and experiment-analysis
taxonomies render with one contract across filters, legends, panels, charts, map/graph
layers, table cells, evidence facts, summaries, and Myrm narration. Equivalent
taxonomy values keep the same order, color semantics, selected/disabled treatment,
copy, compact/expanded variant behavior, and serialization expectations unless the
contract names a distinct purpose such as display order versus severity precedence.

#### FRAME-62 — Map and graph canvas layers lack one layer/readout contract

**Severity:** S1 canvas parity, accessibility, and analytical consistency.

**Evidence:** The map and graph canvases share conceptual layer families, but layer
inventory, readouts, data equivalents, and click-to-detail behavior remain local to
each renderer. `LeadoMap` assembles country hit areas, basemap layers, country
selection highlights, pocket highlights, drilldown-scope overlays, animated trips,
timeline centroids, record-level LOD points, density nodes, geohash LOD cells, and
pulse rings into one local deck.gl layer array. `MapLegend` exposes switches for arcs,
trips, heatmap, drilldown overlay, coarse cells, and fine cells, while some rendered
layers are represented only by descriptive rows or not at all. The record-level cap
readout is a separate `MapOverlayControl` chip rendered beside the legend and stat
rail, and map clicks locally route pocket picks to selection/drilldown while country
picks mutate the shared country filter. `GraphLegend` shares a similar collapsible
overlay shell and tier vocabulary, but graph tiers are read-only there, graph type rows
are separate from map encoding rows, and `GraphInspector` owns its own bottom-left
detail panel for clicked nodes and incident edges. `PocketLayerSelection` gives map
and graph a shared drilldown-scoped pocket set, but the UI contract does not also own
which layers expose toggles, which layers expose only readouts, which layers need a
keyboard/list equivalent, how capped or hidden canvas data is disclosed, or how a
picked canvas object maps to an equivalent detail inspector, table row, breadcrumb, or
drilldown action.

**Remediation:** Add a canvas layer/readout contract for map and graph renderers. The
contract should define layer inventory metadata, draw order, legend row variant
(`toggle`, `readout`, `descriptive`, or `disabled`), swatch/icon source, count/cap
disclosure, data-equivalent table/list access, keyboard selection fallback, detail
inspector placement, click/pick action mapping, shared drilldown-scope behavior, and
responsive overlay stacking. Map and graph can keep renderer-specific layer factories,
but each visible analytical layer should register through the same contract so legend
rows, overlay chips, inspector details, and non-pointer equivalents stay synchronized.

**Acceptance criteria:** Map and graph canvases expose one audited layer inventory with
consistent legend/readout framing, capped-data disclosure, keyboard/data-equivalent
access, detail-inspector behavior, and responsive overlay placement. Any visible map or
graph layer without a toggle has an explicit readout or descriptive contract entry, and
every pointer-only canvas action has an equivalent accessible path through a list,
table, inspector, or command surface.

### App shell remediation

#### SHELL-1 — App shell has no responsive layout mode

**Severity:** S1 responsive layout.

**Evidence:** `src/app/App.tsx` renders a fixed desktop grid with
`grid-cols-[minmax(180px,260px)_1fr_minmax(200px,300px)]` and
`grid-rows-[1fr_35vh]`. The left rail, main stage, right rail, and bottom drawer keep
the same shape across viewport widths, so narrow windows only compress the interior
panels instead of switching to a drawer, stacked, or tabbed shell.

**Remediation:** Define shell breakpoints for rails and the bottom drawer. Collapse or
overlay side panels below the rail-safe width, and let the bottom drawer height and tab
navigation adapt to tablet/mobile widths.

**Acceptance criteria:** The primary shell remains usable at desktop, narrow desktop,
tablet, and mobile widths without clipped sidebars, inaccessible tabs, or bottom drawer
content that depends on desktop-only column space.

#### SHELL-2 — Global header and command chrome are absent from the live shell

**Severity:** S1 app-wide navigation and command consistency.

**Evidence:** `docs/UI-FRAMEWORK.md` describes a shell with controlled sidebar state,
`layout/header`, a theme picker, and a `cmdk` command palette driven by
`SET_COMMAND_OPEN`. The live `AppShell` renders only a fixed `main` grid with left
aside, stage, right aside, and bottom footer; it does not render a header, global
command trigger, command palette, or controlled sidebar collapse. Current app state
only exposes `ui.bottomTab`, while the documented `ui.sidebarOpen` and
`ui.commandOpen` fields/events are not present in the live state/reducer. As a result,
global actions remain distributed across local panels, tabs, map overlays, and Myrm
text prompts instead of sharing one shell-level command/navigation frame.

**Remediation:** Add a global shell-header/command template that owns app identity,
global command trigger, theme access, rail collapse controls, stage status, and
high-level navigation/search affordances. Keep the existing reducer-driven model, but
align live `ui.*` shell state with the rendered shell surfaces and the command/search
template family.

**Acceptance criteria:** The app has one responsive global shell chrome for command
search, theme access, rail visibility, stage status, and top-level navigation; command
palette state and sidebar state are live in `AppState` only when the corresponding UI is
rendered and browser-verified.

### Bottom drawer UI remediation

#### UI-1 — Bottom drawer layout spends vertical space on low-value bars

**Severity:** S1 information architecture.

**Evidence:** `src/app/panels/BottomPanelLayout.tsx` exposes separate full-width
`header` and `filterBar` rows. `AskPanel`, `PocketsPanel`, `DataGapPanel`, and
`AnomalyPanel` use `filterBar` for a lone export action.

**Remediation:** Replace `filterBar` with compact action slots that live in the panel
header, utility column, result-section header, or file-output template. Keep
single-action rows out of the common layout, and preserve export scope/count disclosure
inside the action's own frame instead of giving it a dedicated bar.

**Acceptance criteria:** No bottom panel renders a full-width row whose only interactive
content is Export; export-only actions use the shared file-output/action slot in the
nearest meaningful header or result section.

#### UI-2 — Insights repeats headers and splits related actions

**Severity:** S1 information architecture.

**Evidence:** The bottom tab says Insights, `AskPanel` renders a full-width "Insights"
header, a separate export-only row for insight results, a utility ask/preset area, and
a second local header/action row for semantic results.

**Remediation:** Consolidate the ask form, preset controls, result title, and export
actions into one compact Insights control/result layout.

**Acceptance criteria:** Insights has one clear top-level identity and no repeated
single-purpose header bars; ask/search and preset result actions are reachable without
consuming extra drawer rows.

#### UI-3 — Bottom panels are not internally responsive

**Severity:** S1 responsive layout.

**Evidence:** `BottomPanelLayout` always renders a horizontal utility/table/chart row
with `w-1/5` utility and `w-1/4` chart columns inside a fixed `35vh` drawer. The
bottom tab list has eight text tabs in one row without horizontal overflow handling.

**Remediation:** Add breakpoint behavior inside the drawer: stack or collapse utility
and chart columns, make tab navigation overflow-safe, and define stable dense layouts
for narrow widths.

**Acceptance criteria:** Bottom panels remain usable at narrow desktop/tablet widths and
do not rely on only the app shell to be responsive.

#### UI-4 — Analytical table/list surfaces do not share the installed table tooling

**Severity:** S2 consistency and density.

**Evidence:** `RejectPanel` uses TanStack Table and shared table-view state.
`AskPanel` uses a custom table state, `ExperimentsPanel` and `DrilldownPanel` use raw
tables, and Pockets/Data Gaps/Anomalies use vertical lists for dense analytical rows.

**Remediation:** Establish one shared table/list adapter for sortable analytical
surfaces. Use TanStack Table where pagination/sorting/filter state matters and shared
Table primitives for simple read-only tables.

**Acceptance criteria:** Panels with sortable row data share consistent sort affordances,
density, export scope, keyboard behavior, and responsive overflow handling.

#### UI-5 — Experiments repeats per-analysis chrome and raw tables

**Severity:** S2 density.

**Evidence:** Each experiment analysis section renders its own heading, description,
standalone export row, and raw table. The chart column repeats analysis headings again.

**Remediation:** Use the same compact header/action/table pattern as other result
panels; keep export next to the analysis title and collapse explanatory text.

**Acceptance criteria:** Experiment result sections fit multiple analyses without
stacking repeated bars and remain readable in the bottom drawer.

#### UI-6 — Drilldown bottom tab does not use the shared bottom panel layout

**Severity:** S2 consistency.

**Evidence:** `src/app/panels/DrilldownPanel.tsx` renders its own stacked layout instead
of `BottomPanelLayout`. Pockets, Ask/Insights, Rejects, Data Gaps, Anomalies, and
Experiments route header/table/utility/chart slots through `BottomPanelLayout`,
while Drilldown still builds a local header, action cluster, utility metrics block, and
raw table stack. Its action placement is better than export-only filter bars, but its
shape diverges from the bottom-panel family.

**Remediation:** Bring Drilldown into the normalized bottom panel layout or extract its
better action/header pattern into the shared layout.

**Acceptance criteria:** Drilldown reads as part of the same bottom drawer system while
preserving its grouped metrics table and action affordances.

#### UI-7 — Chart surfaces are only partially responsive

**Severity:** S2 responsive layout.

**Evidence:** The chart components use Recharts `ResponsiveContainer`, but their
surrounding layout still fixes chart-column width and chart dimensions. `BottomPanelLayout`
uses `w-1/4` for the chart rail, while `InsightChart`, `RejectChart`, `DataGapChart`,
`AnomalyChart`, and `ExperimentsChart` use fixed heights and fixed axis widths such as
`width={96}`, `width={112}`, and `width={88}`. The chart container can resize while the
labels and axes keep desktop assumptions.

**Remediation:** Add a shared chart-panel contract with compact variants for narrow
rails: clamp or hide axes when needed, move long labels to tooltips, and use
container-aware chart heights.

**Acceptance criteria:** Chart panels remain legible in the bottom drawer at narrow
widths, with no clipped axis labels, unusable hover/click targets, or chart columns that
starve the primary table/list.

#### UI-8 — Utility summaries add nested chrome inside an already framed rail

**Severity:** S2 density.

**Evidence:** `PanelUtilityBox` always adds a bordered raised surface, title row, and
padding inside the bottom drawer utility rail. `SummaryBadgeList`, Pockets, Anomalies,
and Data Gaps use this wrapper for compact summary/filter content, which creates a
card-within-rail pattern and repeats title chrome in a space-constrained area.

**Remediation:** Normalize utility summaries into a denser rail pattern: reserve
bordered boxes for multiple independent groups, render simple summary/filter groups as
section rows, and keep actions inline with their group titles.

**Acceptance criteria:** Utility rails preserve the same information and actions while
using fewer nested borders/title rows and fitting more analytical context at the same
drawer height.

### Map and stage overlay remediation

#### MAP-1 — Map bottom control row assumes desktop horizontal space

**Severity:** S1 responsive layout.

**Evidence:** `MapBottomBar` renders date range, timeline, and trips controls in one
absolute `left-3 right-3` horizontal row. `DateRangeScrubber` has `min-w-[300px]`, the
timeline slider has a fixed `w-32`, and the timeline chart popup has `w-80`. These
controls can collide or clip before the app shell itself reaches a narrow breakpoint.

**Remediation:** Add responsive overlay behavior: stack or collapse the bottom controls,
let the date scrubber become compact, and clamp timeline chart width to the map stage
instead of a fixed desktop width.

**Acceptance criteria:** Date, timeline, and trips controls stay usable without overlap
at narrow desktop/tablet widths and do not obscure each other or the bottom drawer.

#### MAP-2 — Transport and navigation icon buttons use text glyphs

**Severity:** S2 framework consistency.

**Evidence:** `TimelinePanel` uses text glyphs for play/pause/stop, and `Dpad` uses text
symbols for pan/zoom/fit controls. The project already uses `lucide-react`, and adjacent
buttons use lucide icons.

**Remediation:** Replace symbolic button text with lucide icons where a matching icon
exists, keeping accessible labels and tooltips.

**Acceptance criteria:** Icon-only map controls use a consistent icon system, and text
labels remain available through `aria-label`/tooltip content.

#### MAP-3 — Floating notification width is not mobile-safe

**Severity:** S2 responsive layout.

**Evidence:** `ToastHost` uses `min-w-[320px] max-w-sm` at `fixed top-4 left-1/2`.
This can overflow very narrow viewports and does not reserve side gutters the way other
overlay panels do with `calc(100vw - ...)` sizing.

**Remediation:** Clamp toast width to the viewport with a responsive width expression
and preserve readable wrapping.

**Acceptance criteria:** Toasts stay within viewport gutters at mobile and narrow
desktop widths.

#### MAP-4 — Map stat rail assumes wide top-center space

**Severity:** S2 responsive layout.

**Evidence:** `MapStatRail` renders four clickable stats in a single top-center
`MapOverlayControl` row. Each `StatItem` uses `whitespace-nowrap`, and the row uses
fixed separators and `gap-3`, so the overlay can compete with top-left and top-right
map controls before the app shell itself changes shape.

**Remediation:** Add a compact stat-rail mode: wrap or horizontally scroll the stat row,
collapse labels behind tooltips, or move the rail into the same responsive overlay
system as the legend and map mode controls.

**Acceptance criteria:** The stat rail remains readable and clickable without colliding
with legends, mode controls, or viewport gutters at narrow map-stage widths.

### Sidebar UI remediation

#### SIDE-1 — Right-bar theme picker uses fixed pixel geometry

**Severity:** S1 responsive layout.

**Evidence:** `src/app/theme/ColorSeedPicker.tsx` uses fixed dot diameter, fixed
spacing, computed pixel grid size, and inline `height`/`width`. The right rail can be
as narrow as 200px, so the theme grid cannot shrink or wrap cleanly.

**Remediation:** Make the theme picker container-responsive: use CSS variables,
`min()`, a scale transform with reserved dimensions, or a wrapped swatch grid below the
rail breakpoint.

**Acceptance criteria:** The Theme tab works at the right rail minimum width without
horizontal clipping or inaccessible swatches.

#### SIDE-2 — Right-bar tab list is brittle at the rail minimum width

**Severity:** S2 responsive layout.

**Evidence:** `MyrmPanel` renders Chat, Reasoning, Config, and Theme as full text
triggers in a 200-300px rail with no overflow or alternate compact mode.

**Remediation:** Add an overflow-safe tab treatment: compact labels, icons with
tooltips, wrapping, or horizontal scroll that preserves Radix tab semantics.

**Acceptance criteria:** The right rail tab strip remains usable at the minimum shell
width.

#### SIDE-3 — Drilldown controls are fragmented by control type instead of property

**Severity:** S1 information architecture.

**Evidence:** The left-rail Drilldown panel separates the same property across
available fields, exact filters, type controls, sort order, exclusions, and grouping
fields. `_PropertyRow` shows only enable/type/coverage/cardinality/order; `_FilterRow`,
`_TypeControls`, `_SortControl`, and `_ExcludePropertiesControl` hold related controls
elsewhere. The live panel builds `filterableProperties` separately from
`orderedProperties`, renders exact-value filters from `property.valueOptions`, renders
type buckets globally from `PropertyCounts`, and exposes sort as one global target list
plus direction toggle instead of a per-property sort slot. The same discovered property
therefore appears as a group toggle/order row, a filter row, a sort option, and an
implicit participant in type-wide bucket toggles. The current row shapes also duplicate
generic field-frame concerns: `_TypeSelect`, `_CountSlider`, `_PropertyRow`,
`_FilterRow`, and `_SortControl` each define their own label/value/help/control/action
layout, compact button dimensions, disabled treatment, and native `title` affordances.

**Remediation:** Build one normalized property element:

```text
[label] [type]                         [sort] [toggle]
[other actions dependent on type]
```

The second row carries exact-value filters, numeric/date buckets, string prefix/IP CIDR
controls, exclusion state, coverage/cardinality/null count, value-option counts, order
controls, and type-specific helper text as applicable. The element should compose the
shared field-frame, display-value/value-cell, badge/swatch, action-availability,
commit/apply, quantitative signal, and icon-action templates while keeping behavior on
the existing drilldown state and config model.

**Acceptance criteria:** Each filterable/groupable/sortable property is managed from
one predictable control surface with a consistent label/type/sort/toggle first row and
type-dependent controls below it; users do not need to reconcile the same field across
multiple sections, and no drilldown property row keeps local label/help/action/density
chrome outside the shared property-control template.

#### SIDE-4 — Demo-data controls mix native and shared primitives

**Severity:** S2 framework consistency.

**Evidence:** `DemoDataPanel` uses native `<input type='range'>` for several sliders
while adjacent range controls use `DualSlider`. It also embeds title attributes for
help text instead of the shared tooltip pattern.

**Remediation:** Use the shared slider/tooltip primitives consistently across demo
controls and align row density with the drilldown/tuning control pattern.

**Acceptance criteria:** Similar numeric controls share the same visual treatment,
focus behavior, screen-reader labeling, and responsive sizing.

#### SIDE-5 — Schema mapping table is too rigid for the left rail

**Severity:** S2 responsive layout.

**Evidence:** `SchemaMappingPanel` renders a raw full-width table with three columns,
`min-w-32` selects, and predicate IRIs shown inline below the select. The left rail can
be 180px wide.

**Remediation:** Convert schema mapping rows to stacked responsive field cards or a
table wrapper with deliberate horizontal scroll and compact IRI disclosure.

**Acceptance criteria:** Source mapping is usable at the left rail minimum width without
cramped columns or hidden controls.

#### SIDE-6 — Upload uses a custom role button instead of the shared Button/label path

**Severity:** S3 framework consistency.

**Evidence:** `UploadPanel` implements a clickable drop zone as `div role='button'`
with manual keyboard handling and a hidden file input.

**Remediation:** Keep the drop-zone behavior, but route click/keyboard activation
through a semantic label/button composition that matches the design system focus and
disabled patterns.

**Acceptance criteria:** Upload keeps drag/drop support and has native or shared-button
activation semantics with visible focus behavior.

#### SIDE-7 — Tuning repeats native range/title patterns and rigid grids

**Severity:** S2 framework consistency and responsive layout.

**Evidence:** `TuningPanel` uses native `<input type='range'>` for rate/cap controls,
native `title` attributes for help text, and a fixed `grid-cols-2 lg:grid-cols-3`
cluster layout inside the bottom drawer. Adjacent controls already use `DualSlider`,
Radix Select, AccordionSection, and shared Button/Input primitives.

**Remediation:** Convert rate/cap controls to shared slider primitives, replace native
titles with the shared tooltip/help pattern, and make the tuning cluster grid use
responsive `minmax()` tracks or one-column collapse at narrow widths.

**Acceptance criteria:** Tuning controls match the design-system primitives, expose help
text consistently, and remain readable inside the bottom drawer at narrow widths.

#### SIDE-8 — Myrm right-rail tabs do not share narrow-panel section templates

**Severity:** S2 consistency and right-rail density.

**Evidence:** `MyrmPanel` renders the Theme tab with a local title/toggle header and
seed-picker body. The Config tab renders a different local LLM backend header, refresh
button, no-LLM toggle, summary line, backend collapsible rows, API-key fields, and
model selectors. The Reasoning tab renders raw transcript rows with local indentation.
Backend rows combine `_StatusIcon` with native `title`, a `CollapsibleTrigger`, an
exclusive backend `Switch`, API-key/password fields, model `Select` rows, Ollama text
entry, provider hint copy, and a region-level `opacity-50 pointer-events-none` probing
state. All of these are narrow right-rail sections with header, status/action, body,
and field rows, but each tab defines its own framing and the provider/config rows do
not normalize readiness, needs-action, exclusive choice, secure input, hint, disabled
reason, and persistence slots.

**Remediation:** Add right-rail section templates for tab headers, status/action rows,
provider/config rows, trace-step rows, and compact field groups. The provider/config row
variant should compose assistant identity/status, sensitive credential, exclusive
choice/mode selector, action-availability, field-frame, picker-option, and
technical-detail contracts while owning readiness icon placement, backend summary,
trigger/expand affordance, active-provider control, credential/model fields, provider
hint text, saved/persisted state, and probing/disabled treatment. Reuse the same header
height, action placement, divider rhythm, field spacing, and empty-state treatment
across Chat, Reasoning, Config, and Theme.

**Acceptance criteria:** Myrm right-rail tabs share section/header/field/trace framing
and remain readable at the rail minimum width without each tab inventing local chrome.
Backend/provider rows use one normalized frame for readiness, needs-action, active
choice, secure input, model selection, persistence disclosure, hint text, and disabled
or probing states.

#### SIDE-9 — Side rails do not consume the sidebar theme role contract

**Severity:** S2 theming consistency and right-rail contrast.

**Evidence:** `docs/UI-FRAMEWORK.md` states that chrome roles include `sidebar*`, and
`leadographyRoleSchema.ts` defines contrast-checked roles such as
`sidebar-background`, `sidebar-foreground`, `sidebar-primary`, `sidebar-accent`,
`sidebar-border`, and `sidebar-ring`. Current source usage only references those names
inside the role schema; the live shell rails in `App.tsx` use generic
`var(--background)` and `var(--border)` treatment, while `MyrmPanel` tab chrome uses
generic `var(--surface)`, `var(--border)`, and `var(--primary)` roles. As a result, the
left rail and right rail do not have a dedicated, theme-responsive sidebar color
template despite the palette contract already producing sidebar-specific roles.

**Remediation:** Add rail/sidebar templates that consume the sidebar role family for
rail background, foreground, border, active tab, muted text, focus ring, and assistant
section surfaces. Keep main-stage, bottom-drawer, popover, and card roles separate so
theme changes can tune sidebars without unintentionally recoloring the whole app.

**Acceptance criteria:** Left rail and Myrm/right rail chrome use sidebar-specific CSS
roles with verified contrast in light and dark modes; generic `background`/`surface`
roles remain reserved for the main shell, drawer, cards, and popovers unless an
exception is documented.

### Documentation reconciliation

#### DOC-1 — Current-state docs contain stale closure claims

**Severity:** S1 agent coordination.

**Evidence:** Status/audit text claims several closure states that current code or this
audit pass does not verify: legend placement, browser acceptance coverage, test counts,
and some bottom-panel UI quality claims.

**Remediation:** Treat `STATUS.md` as the active release ticket board and keep
`AUDIT-FINDINGS.md` as the evidence log. Move superseded claims into historical context
or rewrite them in current-state language.

**Acceptance criteria:** A new agent can read PRD → TRD → ARCHITECTURE → specs →
AUDIT-FINDINGS → STATUS → REMEDIATION and derive the same open-work list as the code
inspection.

#### DOC-2 — UI framework adoption doc does not match the live template inventory

**Severity:** S1 agent coordination and UI-framework adherence.

**Evidence:** `docs/UI-FRAMEWORK.md` still describes an earlier adoption wave and mixes
planned kit targets with current-state claims. It says `src/app/ui/` holds 19 vendored
shadcn primitives, but the live folder contains many more wrappers. It names
`src/app/lib/utils.ts` and `src/app/react/controlled.ts`, while the current source uses
`src/app/lib/cn.ts` and `src/app/react/tableView.ts`. It describes
`ui.sidebarOpen`/`ui.commandOpen`, `SET_SIDEBAR`, `SET_COMMAND_OPEN`, a controlled kit
sidebar, a header, a command palette, `StageStatus`, `DataControlsPanel`,
`LlmSettingsPanel`, and `chats/*` Myrm primitives that are not present in the live app.
It also says all panels remain bare semantic HTML while current code already uses many
Radix/shadcn wrappers and several bespoke shared templates such as `BottomPanelLayout`,
`PanelHeader`, `PanelUtilityBox`, `SummaryBadgeList`, and `MapOverlayControl`.

**Remediation:** Reconcile `docs/UI-FRAMEWORK.md` into a present-state UI framework
contract. Separate live primitives/templates from planned or rejected kit concepts,
replace stale file paths and state fields, and align its surface-by-surface matrix with
the active `KIT-*`, `FRAME-*`, `UI-*`, `MAP-*`, and `SIDE-*` remediation items. The doc
should identify the real shared template inventory, installed-but-unadopted primitives,
required adoption policies, and explicit exceptions.

**Acceptance criteria:** `docs/UI-FRAMEWORK.md` no longer names nonexistent component
paths, stale state fields, or completed waves as current guidance. Its component map
matches the live app and this remediation tracker, and agents can use it to choose the
same template families named in the total UI remediation phase.

### Total UI remediation phase

The UI remediation phase is a single coordinated phase with substrate-first waves. The
phase is complete only when all current UI findings above have code changes, responsive
browser evidence, and doc reconciliation.

#### UI-P0 — Template inventory and acceptance matrix

Map every current UI surface to a reusable template family: app shell, rail section,
sidebar theme role, bottom panel, overlay, popover/anchored-panel, third-party canvas-control adapter, state/message/live-region, progress/task status, stage recovery frame, field-frame/form control, parameter control, property control,
commit/apply semantics,
action bar, destructive confirmation/safety, surface/elevation, base row anatomy, utility-rail row, picker-option row, selectable item, result window, retained-cap/window disclosure, chart, CTA,
inline row/cell action, range/value-control row, chart data-equivalent, chart-series adapter, canvas layer/readout, temporal-control, sensitive-credential field, first-run/no-data activation, guidance/task card, guided-tour stepper, file-transfer frame, import pending-work item, file-output action, chat frame,
table/list, analytical view-state, result run-history/dismiss state, result-context strip, active-scope chip/breadcrumb, provider/config row, quantitative signal frame, metric/fact row, display-value/value-cell formatter, contextual-help hierarchy, badge/swatch, tab strip/state
contract, bottom-panel slot contract, template contract hardening, UI-state ownership contract, semantic section CSS contract, semantic region/heading contract,
vocabulary/term-label contract, domain taxonomy/order contract, click-detail progressive disclosure, technical-detail disclosure, technical-detail copy/reveal action, action availability/reason disclosure,
section-divider/rhythm contract, disclosure, scroll shell, layout measurement,
responsive geometry, outside-dismiss,
motion/reduced-motion, stacking layer, theme-token lifecycle, exclusive choice/mode selector, assistant identity/status,
trust/provenance disclosure, type/state cascade contract, focus/keyboard interaction, primitive provider/root
ownership, portal theme-inheritance contract, primitive module-path contract, zero-letter-spacing typography contract, compact-density primitive contract,
accessible field-binding contract, and action-dispatch adapter.

**Acceptance criteria:** Every `KIT-*`, `FRAME-*`, `UI-*`, `MAP-*`, and `SIDE-*`
finding has an owning template family, target component files, and browser acceptance
coverage.

#### UI-P1 — Responsive shell and overflow substrate

Build the responsive app shell, drawer/rail breakpoints, scroll shells, overlay
placement and measurement contracts, responsive geometry tokens, outside-dismiss
behavior, motion tokens, stacking layer tokens, theme-token lifecycle, semantic section CSS ownership, tab overflow
behavior, provider/root ownership boundaries, zero-letter-spacing type roles, compact-density primitive variants,
and density/typography role variants
before panel-specific work.

**Acceptance criteria:** The app shell, side rails, bottom drawer, map/graph overlays,
legends, tabs, and panel scrollers remain usable at desktop, narrow desktop, tablet,
and mobile widths.

#### UI-P2 — Shared primitive alignment

Normalize the shared UI kit around ref-forwarding primitives, tooltips/help,
icon-action buttons, alerts/dialogs/cards/loading/live-region primitives, popover/anchored-panel primitives, progress/task-status primitives, recovery-action primitives, third-party canvas-control adapter primitives, field-frame/form-control wrappers, parameter-control primitives,
command/search surfaces, base row-anatomy primitives, utility-rail row primitives, picker-option row primitives, contextual-help primitives, table primitives, analytical view-state adapters, result run-history/dismiss adapters, active-scope chip primitives, result-window/retained-cap primitives, quantitative signal primitives, range/value-control primitives, chart primitives, chart data-equivalent primitives, chart-series adapter primitives, temporal-control primitives, sensitive-credential primitives, technical-detail disclosure primitives, technical-detail copy/reveal primitives, action availability/reason primitives, destructive confirmation/safety primitives, commit/apply primitives, slider/select/switch
controls, TanStack/table-view adapters, inline row/cell action primitives, radio/segmented choices, exclusive choice/mode selector primitives, provider/config row primitives, first-run/no-data activation primitives, assistant identity/status primitives,
file/drop-zone activation, file-transfer primitives, guided-tour stepper primitives, canvas layer/readout primitives, result-context strip primitives, sidebar theme roles, surface/elevation variants, layout
measurement hooks, display-value/value-cell formatters, semantic region/heading primitives,
vocabulary/term-label primitives, domain taxonomy/order primitives, UI-state ownership primitives,
semantic section CSS primitives, section-divider/rhythm primitives, trust/provenance disclosure primitives,
type/state cascade primitives, focus/keyboard interaction primitives, responsive geometry variants,
motion/reduced-motion variants, theme-token lifecycle variants, layer/portal variants,
provider/root ownership variants, portal theme-inheritance variants, primitive module-path hygiene, zero-letter-spacing type variants,
compact-density form/control variants, accessible field-binding variants, template contract hardening variants, and action-dispatch adapters.

**Acceptance criteria:** Installed UI frameworks and app-local primitives are used
through documented template paths; native `title`, raw glyph buttons, local alerts,
raw form rows, raw file activation, and one-off table/chart primitives are limited to
documented exceptions.

#### UI-P3 — Reusable framing templates

Implement the cross-surface templates: panel header/action, result section, panel state/live-region, popover/anchored-panel frame, progress/task-status frame, stage recovery frame,
bottom-panel slot shell, workflow item, rail theme shell, surface/elevation shell, field-frame row, parameter-control row, range/value-control row, legend/overlay
shell, third-party canvas-control adapter, metric summary, quantitative signal frame, tab strip, disclosure, base row anatomy, picker-option row, analytical row, analytical view-state contract, action cluster, destructive confirmation/safety contract, chart
shell, chart data-equivalent contract, chart-series adapter contract, canvas layer/readout contract, temporal-control contract, sensitive-credential contract, provider/config row contract, technical-detail disclosure contract, technical-detail copy/reveal action contract, action availability/reason contract, first-run/no-data activation contract, result run-history/dismiss contract, map/stage toolbar, status badge/swatch, message/guidance, command launcher,
facet/filter summary, TanStack/table-view adapter contract, inline row/cell action contract, utility-rail content contract, detail inspector, display-value/value-cell formatter, contextual-help hierarchy, result-window footer, retained-cap/window disclosure,
selectable item, persistent action bar, interactive chart, guidance/task card, guided-tour stepper, import
pending-work item, file-output action, file-transfer frame, chat frame, and tab state contract, layout
measurement contract, result-context strip contract, active-scope chip/breadcrumb contract, semantic section CSS contract, semantic region/heading contract, vocabulary/term-label contract,
domain taxonomy/order contract, click-detail progressive-disclosure contract, UI-state ownership contract,
section-divider/rhythm contract, responsive geometry contract, outside-dismiss
contract, motion contract, stacking-layer contract, theme-token lifecycle contract,
exclusive choice/mode selector contract, assistant identity/status contract, trust/provenance disclosure
contract, type/state cascade contract, focus/keyboard interaction contract, primitive provider/root ownership
contract, portal theme-inheritance contract, primitive module-path contract, zero-letter-spacing typography contract, compact-density primitive contract,
accessible field-binding contract, bottom-panel slot contract, template contract hardening contract, commit/apply semantics contract, and action-dispatch adapter.

**Acceptance criteria:** Similar concepts share the same visual frame, spacing, action
placement, disabled/busy/error state, keyboard behavior, and responsive shape across
the full UI.

#### UI-P4 — Surface adoption

Apply the templates across the left rail, right rail/Myrm, bottom drawer panels,
map/stage overlays, graph overlays, map/graph canvas layer readouts, popover/anchored panels, renderer-owned canvas controls, stage recovery states, progress/task-status surfaces, toasts, dialogs, legends, charts, chart-series adapters, taxonomy-driven filters/badges/table cells, credential/config fields, parameter controls, drilldown
tooling, base row anatomy, utility-rail rows, picker/option rows, quantitative signal displays, contextual help surfaces, technical-detail copy/reveal surfaces, exclusive mode/source/backend choices, disabled/pending action availability, destructive confirmation/safety, first-run/no-data activation, guided-tour stepper, data import flow, experiments, insights, rejects, anomalies, data gaps,
file-transfer surfaces, inline row/cell actions, range/value-control rows, result run-history/dismiss states, result-context strips, active-scope chips/breadcrumbs, result-window/retained-cap controls, provider/config rows, commit/apply controls, hardened template-contract consumers, pockets, timeline, and tuning.

**Acceptance criteria:** No panel keeps a local frame for a concept that has a shared
template unless the exception is documented in this file with a current-state rationale.

#### UI-P5 — Browser acceptance and documentation reconciliation

Run browser acceptance across the main workflows and responsive widths: ingest/upload,
source confirmation, schema mapping, demo generation, 2D map, 3D map, graph, legends,
bottom tabs, side rails, popover/anchored panels, map/graph canvas layer readouts, renderer-owned attribution/controls, first-run/no-data activation, stage lazy-load/retry recovery, drilldown controls, exports, charts, Myrm chat/config/theme,
timeline, toasts, and theme changes.

**Acceptance criteria:** Browser evidence verifies layout, interactivity, keyboard/focus
behavior, responsive behavior inside drawers/rails, console cleanliness, and visual
consistency, including first-run activation path continuity, stalled import-resolution continuity, renderer-control attribution clearance, stage recovery action placement, picker-option metadata/selection behavior, utility-rail row density/action behavior, contextual-help reachability, progress/task-count disclosure, analytical view-state reset/export behavior, live-region/status announcements, sensitive-credential masking/persistence disclosure, display-value wrapping/null/truncation/copy behavior, technical-detail truncation/copy/reveal behavior, exclusive-choice keyboard/active-state semantics, disabled-action reason disclosure, commit/apply state disclosure, expandable-row keyboard behavior, chart-series cap/label/null behavior, chart data-equivalent, temporal-control scope/playback behavior, canvas-adjacent keyboard command coverage, and non-pointer chart-action coverage.
Theme evidence verifies static fallback, runtime `#iridis-vars`, portal-mounted overlay inheritance, sidebars,
bottom panels, overlays, charts, map, graph, and Myrm after light/dark seed changes.
`STATUS.md`, `AUDIT-FINDINGS.md`, and this remediation tracker name the same remaining
work. `UI-FRAMEWORK.md` matches the live template inventory and no longer names stale
component paths, state fields, or kit adoption claims as current guidance.

---

## Phases

Ordering is substrate-first. **P0 runs first** (naming alignment) so no future agent
inherits a false claim. P1 (dependencies) gates the import phases.

### P0 — Source-of-truth naming alignment *(docs only — FIRST)*
Apply the enumerated 38-edit change list across the 8 docs: test count 694→651;
`InferType`→`FromSchema`; pocket `geoType` is `derived`/`inferred` only (drop
`provided`); LLM backend chain = the 9-provider `BackendMatrix` order; Myrm/Wave E
marked delivered; H3HexagonLayer/TripsLayer marked future; and every false
"already a dependency / already used" package claim reworded to honest current state
(porting/adding planned, cross-referencing this file). **AC:** `grep` finds no `694`,
no `InferType`, no pocket-level `provided` geoType, no "already a dependency" for an
absent package.

### P1 — Dependency hygiene *(package.json)*
Keep the renderer dependencies that are active in code (`maplibre-gl`,
`@deck.gl/mapbox`, `@deck.gl/react`, and the deck.gl layer packages). Add only
`@studnicky/*` packages with a real adoption site. `npm install`; both typechecks +
`vite build` stay green. **AC:** install clean, build green, package list matches the
imports in `src/app/map/**`, orchestration, and LLM/provider code.

### P2 — Adopt `@studnicky/*` primitives *(src/, blocked by P1)*
Inventory every ad-hoc concurrency / resilience / timing / trace-context /
rolling-window-sample implementation and replace it with the imported package
(`Semaphore`/`Channel`, `CircuitBreaker`/`TokenBucket`/`DeadLetterQueue`, `Timing`,
`Context`, `SampleBuffer`). Minimalism: replace real equivalents only; do not introduce
speculative usage. **AC:** ad-hoc equivalents removed, tests green, no behavior change.

### P3 — Port `SparqlBuilder` *(src/graph, blocked by P1)*
Copy `@noocodec/bot-sparql`'s `SparqlBuilder` into `src/graph/` and adapt to standards;
replace the raw template-literal SPARQL in `worker.ts` drilldown and the `src/insights`
presets with parameterized builder calls. **AC:** no string-concatenated SPARQL remains;
drilldown + insight tests green.

### P4 — Adopt `dagonizer-patterns-flow` base nodes *(src/nodes, blocked by P1)*
Where existing nodes reimplement gate/reduce/dedupe/group-by behavior, subclass
`PredicateGateNode` / `ReduceNode` / `DedupeByKeyNode` / `GroupByFieldNode` instead.
Apply only where it genuinely simplifies. **AC:** adopted where it benefits, DAG tests
green, topology unchanged in behavior.

### P5 — EventBus lifecycle + decouple embedding *(src/orchestration + app, blocked by P1)*
Introduce a pipeline-level bus topic (`entity:settled`), pass a bus into `DagServices`,
wire it into the worker lifecycle so it actually fires, and make embedding/vector-sink a
proper bus-driven subscriber off the ingest critical path. Myrm `semantic-search` reads
the vector store, so embedding must complete reliably and signal readiness. **AC:** an
`entity:settled` signal fires per settled entity; embedding runs off the scatter's
critical path; Myrm semantic-search returns hits once embedding completes; bus is wired
into lifecycle (not logging-only).

### P6 — Format-detection model *(src/nodes/detection, blocked by P1)*
Separate compression wrapper from content-type: `gz`/`zip` are wrappers around
`csv|json|ndjson`, not peer outputs. `IdentifyFormatNode` reports `{compression,
contentType}`; `DecompressOrSkipNode` unwraps and resolves the inner content-type
cleanly; unknown inner type rejects with a clear reason. **AC:** gz resolves to inner
type without a silent reject path; zip is detected and handled or explicitly rejected
with a clear message; docs match.

### P7 — Browser durability *(src/orchestration + services, blocked by P1)*
Two concerns: (a) wire session-scoped `MemoryCheckpointStore` for DAG
resume-after-abort via the `CheckpointStoreInterface` save/load/delete +
`Checkpoint.capture/recall` pattern; (b) durably persist the non-graph entities — fold
accumulator, graph N-Quads snapshot (`serializeHotToNQuads`), and the vector index — so a
reload hydrates without re-ingest, subject to the 24-hour browser-storage expiry.
**AC:** abort→resume restores DAG state during the current session; reload rehydrates
pockets/graph/vectors from IndexedDB without re-upload; headless degrades
gracefully (no IndexedDB → in-memory).

### P8 — Build `TrafficJoinRecord` *(src/schemas/analysis, isolated)*
Build the missing derived analysis type representing the joined spend↔click↔lead↔postback
record (the join keys are already resolved by `ResolveJoinKeysNode`). Annotate fully;
add a regression. **AC:** `TrafficJoinRecord` schema + `FromSchema` type exist,
description-annotated, with a behavioral test.

### P9 — INGEST-PIPELINE node completeness *(docs, after P5/P6)*
Rewrite §9.2 with the authoritative topology (all chains, all nodes, ordered): remove the
invented `route-record-kind`; include `seed-row`, `model-detect-classify`, `project-quads`,
`project-enrichment`, `currency-normalize`, `score-record`, the graphio chain, and
`SegmentFoldGather`. **AC:** every registered node in `IngestDag.ts` appears in the doc;
no node named in the doc is absent from code.

### P10 — Front-end + graph-store doc reframe *(docs, after P7)*
Reframe `FRONTEND.md` as future-tense build descriptor; mark `threeTier` graph store
deferred in TRD/ARCHITECTURE/GRAPH-STORE; mark H3 hex / heat / trips as the chosen future
layers. Reconcile PRD/PITCH feature claims (data-gap warnings, evidence "why",
schema-mapping) to future. **AC:** no doc states an unbuilt UI feature in present tense;
threeTier is clearly deferred.

---

## Dispatch waves

- **Wave 1 (parallel, disjoint):** P0 (docs) ‖ P1 (package.json). Review both, confirm
  install + build green, before Wave 2.
- **Wave 2 (after P1):** the `src/` import/refactor phases. P2, P3, P4, P5, P6 partitioned
  by file ownership; phases sharing the orchestration core (`worker.ts`, `IngestDag.ts`,
  `DagServices`) sequence through one agent.
- **Wave 3:** P7 (durability), P8 (schema — parallel, isolated).
- **Wave 4 (docs, after code lands):** P9, P10.

Review at every wave boundary: full two-tier `tsc` + `vite build` + unit tests.

---

## Status — delivered

All remediation phases in this plan are complete. The current verified gate lives in
[STATUS.md](./STATUS.md): typecheck, focused remediation tests, the last full lint
gate, and production build pass without circular-chunk or oversized-chunk warnings.

- **P0** — 38 source-of-truth doc edits applied.
- **P1** — renderer dependencies match the live MapLibre/deck.gl implementation.
- **P2** — adopted where a genuine site exists: **`@studnicky/resilience`** →
  `ResilientLlmClient` (CircuitBreaker + TokenBucket + backoff retry at the
  `LlmDispatchNode` chokepoint, graceful degradation — this is REQ-LLM-11);
  **`@studnicky/timing`** → `PipelineObserver` + `EmbedStage` + `ReifyStage`
  observability spans. No clean site: `@studnicky/cache` (LruCache is access-order,
  cannot express the PULL-eviction `RecordRegistry` / array-semantics sample ring),
  `@studnicky/context` (explicit DI, no prop-drill to remove), `@studnicky/concurrency`
  (no unbounded parallelism; scatter is Dagonizer-bounded). `concurrency`, `context`,
  `sample-buffer`, `types` removed as unused (re-add at a real adoption site).
- **P3** — `SparqlBuilder` ported to `src/graph/sparql/`; drilldown uses typed binding.
- **P4** — `@studnicky/dagonizer-patterns-flow`: no clean fit (fixed `pass/fail` ports
  conflict with domain ports; nodes carry side-effects/async/DI beyond a pure predicate;
  one-row scatter has no in-state list to reduce). Dep removed.
- **P5** — pipeline EventBus wired into the worker lifecycle; `entity:settled` →
  `BusEmbedRunner` (deterministic completion barrier, not `drain()` ordering); embedding
  is decoupled from the scatter critical path; Myrm semantic-search dependency proven.
- **P6** — compression × content-type split; gz re-sniffs inner type; zip rejected clearly.
- **P7** — durable `PersistenceStore` (fold + graph N-Quads + vector index + keyword
  index) with IndexedDB / in-memory degradation, hydrate-on-boot, clear-wipes-store,
  and 24-hour expiry. **P7-D2 delivered:** DAG checkpoint-resume via session-scoped
  `MemoryCheckpointStore` — `runIngest` recalls a checkpoint by `runId`, resumes from
  the cursor via `Dagonizer.resume`, captures on interrupt, deletes on completion.
  `IngestUploadState` snapshots its serializable fields (Blob excluded).
- **F1** — declared the genuinely-used `@deck.gl/react` + `@types/topojson-specification`;
  removed unused `@deck.gl/geo-layers`; adopted `@deck.gl/aggregation-layers` as a dual
  `HeatmapLayer` (scale-density / poison-density) in the live renderer per the plan.
- **P8** — `TrafficJoinRecord` schema + tests.
- **P9** — INGEST-PIPELINE §9.2 rewritten to the authoritative topology (all 21 nodes;
  invented `route-record-kind` + outer scatter removed).
- **P10** — FRONTEND/PRD/PITCH/README reframed: unbuilt UI is future-tense.

- **T4.4 delivered:** the ingest DAG resolves a real LLM client — `LlmProvider.resolveConfig`
  passes the chosen provider + keys + model across the worker boundary; the worker
  instantiates the adapter via `ProviderInstantiator`, wraps it in `ResilientLlmClient`, and
  injects it into `ModelDetectClassifyNode` (all three sites). Degrades to `NoopLlmClient`
  when no backend is configured or the adapter can't run in the worker (e.g. gemini-nano).

---

## Fan-out integration — delivered (feat/fanout-integration)

All fan-out capabilities and their FE wiring are built and green on this branch:

- **ZIP decompression** — `fflate` in `DecompressOrSkipNode` (single/multi-entry,
  clear rejects on unknown inner type).
- **Comunica richer SPARQL** — `SparqlBuilder` supports UNION + property paths; consumed
  by `lineageQuery.ts` (`owl:sameAs+` identity cluster, `prov:wasDerivedFrom+` provenance
  lineage, via Myrm `trace-lineage`) and the `cross-surface-activity` UNION insight
  preset (`src/insights/presets.ts`). Insight presets + drilldown use OPTIONAL/FILTER/
  GROUP BY/HAVING.
- **64-bit structural hash** — `Hash64` (`src/graph/Hash64.ts`, BigInt FNV-1a) swapped
  into `IriMint` + semantic hashers.
- **Vector store options** — `InMemoryVecStore` (cosine, default browser) + 24-hour
  worker snapshot persistence; `SqliteVecStore` (`wa-sqlite`) as a session-scoped
  optional backend. Native vec0 KNN remains future.
- **Anomaly detection → toast** — `AnomalyDetector` (z-score) → `ANOMALIES_DETECTED` FSM
  event → `ToastHost` popup + `AnomalyPanel`. No Slack/Discord.
- **NarrativeComposer** — evidence-gated, deterministic fallback; fires on evidence load
  (output in `EvidenceView`) and via Myrm `explain-pocket`.
- **Experiments** — `HoldoutSuggester`, `CreativeAngleCorrelator`, `LandingPageDiff`
  → `ExperimentsPanel` + Myrm `run-experiment`.
- **DAG checkpoint-resume** — session-scoped checkpoint store + `Dagonizer.resume`
  fully wired (P7-D2).
- **S1-COLUMNS schema mapping** — `ShapeObservationAccumulator` + `SchemaInducer` +
  `SchemaMappingPanel` + `InducedAdapter`.
- **Myrm** expanded to 11 query + 12 command capabilities (added: list-anomalies,
  explain-pocket, trace-lineage, run-experiment).

---

## UI-wide template remediation — active audit

The live app has an interactive React UI under `src/app/`. This section tracks the
current UI-wide remediation target: concepts that are close to the same thing use the
same framework primitives, responsive shape, semantic labels, action placement, and
compact density. The phase is complete only when every finding below has code changes,
responsive browser evidence, and doc reconciliation.

### UI-AUDIT-1 — Shared components expose wrapper APIs instead of full templates

**Evidence:** `PanelHeader` only supports title, description, and count; panels that
need export, run, reset, status, or scope text create separate bars or local header
rows. `BottomPanelLayout` shares an outer shell, but `header`, `filterBar`, `utility`,
`table`, and `chart` accept unconstrained markup, so each consumer decides action
placement, result context, chart headings, empty states, and export placement.
`PanelUtilityBox`, `SummaryBadgeList`, `DataExportButton`, and `Spinner` reduce atom
duplication but do not enforce the complete reusable frame.

**Remediation:** Harden shared components into template contracts with named variants,
required semantic slots, action placement, responsive collapse behavior, state slots,
keyboard/focus semantics, density roles, and permitted composition points.

### UI-AUDIT-2 — Bottom drawer panels share a shell but not slot framing

**Evidence:** Pockets, Anomalies, and Data Gaps use `PanelHeader`; Ask, Drilldown, and
Experiments use local headers/actions. Export appears in `filterBar`, section rows, and
custom utility rows. Utility summaries, chart headings, table/list bodies, empty/loading
states, and pagination/window footers use local chrome.

**Remediation:** Define bottom-panel slot templates for header/action, result-context
strip, utility summary, result section, chart pane, table/list body, file-output action,
state surface, and result-window footer. The Insights export button belongs in the
primary question/result header frame rather than a separate low-value bar.

### UI-AUDIT-3 — Side rails and drawers are not internally responsive

**Evidence:** The app shell fixes left/right rails and the bottom drawer into a desktop
grid. Side-rail internals use fixed or brittle geometry: right-rail theme controls,
Myrm tabs, schema mapping tables, demo/tuning grids, and drilldown controls compress
inside the rail instead of switching to dense row, stacked, or overlay variants.

**Remediation:** Add responsive shell/rail/drawer breakpoints and internal template
variants for narrow rails, mobile drawers, compact tabs, scroll shells, table-to-row
transforms, and action wrapping.

### UI-AUDIT-4 — Drilldown controls are fragmented by control type instead of property

**Evidence:** `DrilldownControlsPanel` separates field selection, type controls,
bucket/granularity controls, scope filters, sort/order controls, and run/reset actions.
The user-facing property concept is one object, but the UI spreads label, type,
sort/reorder, enable toggle, range, buckets, and type-dependent actions across separate
local frames.

**Remediation:** Introduce one property-control row:
`[label] [type] [sort] [toggle]`, followed by type-dependent actions such as range,
bucket, unit, granularity, preview, and disabled reason. Reuse it for filterable,
groupable, and sortable properties.

### UI-AUDIT-5 — Analytical result slices do not share one section template

**Evidence:** Ask semantic hits, insight preset results, experiment analyses, grouped
pockets, grouped anomalies, grouped data gaps, and drilldown tree sections all represent
a named result slice with count, scope action, export action, body, chart companion, and
empty state. Their headings, row actions, chart captions, export placement, and compact
state differ by panel.

**Remediation:** Add a result-section template that composes row/cell actions,
file-output, result context, chart data-equivalent, base row anatomy, and state surfaces.

### UI-AUDIT-6 — Raw technical details lack one copy/reveal frame

**Evidence:** `SchemaMappingPanel` repeats raw predicate IRIs below selects and uses a
local `_predicateLabel` helper. `GraphInspector` renders raw node properties and edge
neighbors as normal value rows. `DrilldownPanel` can fall back to
`JSON.stringify(richValue)`. `EvidenceView`, rejects, pockets, experiments, and Myrm
reasoning/provenance expose raw ids, args, observations, IRIs, and lineage chains
through local text.

**Remediation:** Add a technical-detail disclosure template for raw ids, IRIs, JSON,
capability args, lineage, provenance, graph metadata, and copied/error feedback. Native
`title` remains an overflow hint, not the only inspection or copy path.

### UI-AUDIT-7 — Domain taxonomies own labels but not UI behavior

**Evidence:** `TierVocab` centralizes tier label/action/meaning/color and display order,
but `DrilldownScope` has a separate tier order, `PocketGrouping` has a severity order,
`LeadoLayerFactory` keeps a local draw order, `PocketsPanel` maps tier badge classes
locally, `EvidenceView` owns threshold phrasing, and `ExperimentsPanel` renders
`currentTier` as a generic enum cell.

**Remediation:** Promote lead tier, severity, provider status, vendor/source type, and
experiment analysis type into UI taxonomy contracts covering display order,
severity/priority order, filter serialization, color/swatch/badge mapping, selected and
disabled state, table-cell rendering, chart/legend rendering, threshold copy, and Myrm
narration.

### UI-AUDIT-8 — Dense actionable elements lack one hit-target and keyboard contract

**Evidence:** `SummaryBadgeList` renders "Clear filter" as `h-auto p-0 text-[10px]`;
`ToastHost` dismisses with an auto-sized `×`; `DrilldownPanel` has a `w-3` table-row
expander; chart segments, map/canvas picks, stat rail filters, upload drop zones,
swatch buttons, and selectable rows implement focus, pointer, keyboard, and fallback
behavior locally.

**Remediation:** Extend the focus/keyboard contract to include minimum hit-target
geometry, visual-compact versus interactive-box sizing, Enter/Space activation,
arrow-key expectations, focus-visible styling, pressed/selected/expanded state, and
non-pointer fallback commands.

### UI-AUDIT-9 — Installed UI framework coverage remains partial

**Evidence:** `package.json` includes Radix primitives, `cmdk`, `@tanstack/react-table`,
Recharts, `react-hook-form`, zod, `class-variance-authority`, Tailwind, and
`lucide-react`. The live UI uses many Radix wrappers and Recharts, uses TanStack table
in selected panels, but still has local tables, local alerts, native `title` help,
symbolic glyph actions, custom file activation, local form validation, and no command
palette surface.

**Remediation:** Keep an installed-tooling adoption matrix. Use app-local wrappers over
Radix/shadcn-style primitives for alerts, dialogs, popovers, tabs, selects, switches,
checkboxes, sliders, tooltips, tables, command/search rows, file/drop zones, and
icon-actions. Document explicit exceptions.

### UI-AUDIT-10 — UI state ownership and persistence are not framed consistently

**Evidence:** `StorageKeys`/`PersistedStore` centralize theme, LLM backend/model/key,
onboarding, and map legend state. `MyrmMemoryPreference` persists assistant memory and
conversation recall. `StageViewCache` and `GraphViewCache` preserve remount state.
Tabs, accordions, dismissed results, map toggles, chart controls, clear-chat, and
clear-data each expose reset/persistence expectations differently.

**Remediation:** Define UI-state ownership variants for FSM navigation, reload-stable
preference, remount-stable view cache, assistant memory, dismissible result,
ephemeral disclosure, and transient local input. Shared templates own visible reset,
clear-data, clear-chat, reload/remount expectations, command/deep-link eligibility, and
copy that tells users what persists.

### Total UI remediation phase

1. **UI-P0 — Template inventory and acceptance matrix.** Map every live surface to an
   owning template family: app shell, rail section, bottom panel, overlay, popover,
   state surface, progress/task status, field/control row, property-control row,
   result section, result-context strip, active-scope chip, chart shell, data-equivalent,
   taxonomy contract, technical-detail disclosure, file-output action, row/cell action,
   focus/keyboard/hit-target, sidebar theme role, and action-dispatch adapter.
2. **UI-P1 — Responsive shell and overflow substrate.** Build shell breakpoints,
   rail/drawer modes, scroll shells, overlay measurement, responsive geometry tokens,
   layer/portal policy, theme-token lifecycle, compact density variants, and semantic
   section ownership before panel-specific work.
3. **UI-P2 — Shared primitive alignment.** Normalize Radix/shadcn-style wrappers,
   `cmdk`, TanStack table, Recharts shell primitives, form validation, icon actions,
   tooltip/help, alerts/dialogs, file/drop-zone activation, technical-detail copy/reveal,
   domain taxonomy/order primitives, and hit-target primitives.
4. **UI-P3 — Reusable framing templates.** Implement panel header/action, bottom-panel
   slot shell, result-section, property-control row, utility summary, chart shell,
   chart data-equivalent, state/live-region, taxonomy row/cell, technical-detail
   copy/reveal, contextual help, commit/apply, destructive confirmation, and UI-state
   ownership contracts.
5. **UI-P4 — Surface adoption.** Apply templates across left rail, right rail/Myrm,
   bottom drawer panels, drilldown tooling, map/stage overlays, graph overlays, legends,
   charts, experiments, insights, rejects, anomalies, data gaps, pockets, timeline,
   tuning, schema mapping, upload/source confirmation, toasts, dialogs, and theme
   controls.
6. **UI-P5 — Browser acceptance and docs reconciliation.** Verify desktop, narrow
   desktop, tablet, and mobile behavior for ingest/upload, source confirmation, schema
   mapping, demo generation, 2D/3D map, graph, legends, bottom tabs, side rails,
   drilldown controls, exports, charts, Myrm chat/config/theme, timeline, toasts, and
   theme changes. Reconcile UI docs so the framework guidance names live templates and
   active exceptions only.
