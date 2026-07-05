# Leadography — UI Framework Adoption & Theming

> Part of the Leadography doc set ([PRD](./PRD.md) · [TRD](./TRD.md) ·
> [ARCHITECTURE](./ARCHITECTURE.md) · [FRONTEND](./FRONTEND.md)). This document is the
> build descriptor for adopting a full component framework across the entire UI and
> driving every surface — chrome, map, charts, drilldown, Myrm — from one
> user-selectable seed palette.
>
> **Build standard:** the UI is fully built on the kit's framework (React + Vite +
> Tailwind v4 + shadcn/ui primitives, the `shadcn-admin` kit as the template base). The
> presentational layer is the *view of an existing reducer* — every component is a pure
> projection of `AppState`, every interaction is one `dispatch(event)`. The FSM dispatch
> contract is preserved exactly; nothing here changes `AppState`/`AppEvent`/`AppMachine`
> semantics, it only swaps and extends the view layer. Color is a derived artifact of
> state: one iridis engine run produces the palette every surface reads.

> **Current document status.** This file is under DOC-2 reconciliation in
> [REMEDIATION](./REMEDIATION.md). The current live app already uses Tailwind v4,
> Radix/shadcn-style wrappers, lucide-react, `cmdk`, TanStack Table, Recharts,
> react-hook-form, and zod. `src/app/ui/` contains the live primitive inventory;
> `src/app/lib/cn.ts` provides `cn`; `src/app/react/tableView.ts` provides the table
> adapter. Shared app templates include `BottomPanelLayout`, `PanelHeader`,
> `PanelUtilityBox`, `SummaryBadgeList`, `MapOverlayControl`, shared chart components,
> and the drilldown-driven drawer/rail surfaces. The live state contract is
> `src/app/machine/AppStateType.ts`, `AppEvent.ts`, `AppMachine.ts`,
> `BottomTabType.ts`, `MapLayerVisibilityType.ts`, `GeohashLodVisibilityType.ts`, and
> `TableViewStateType.ts`. This document must not be used as authority for stale
> fields such as `ui.sidebarOpen`/`ui.commandOpen` or events such as `SET_SIDEBAR` /
> `SET_COMMAND_OPEN`. The theme contract is direct seed/color selection through
> `ColorSeedPicker` and iridis-derived roles; preset scheme labels are not part of the
> current product contract.

## 1. Stance

React maps cleanly onto a reducer: render is a pure function of state, an interaction is
an event, a consequence is an effect. Leadography already runs this loop —
`@studnicky/fsm` `AppMachine` (`src/app/machine/`), the `AppRuntime` singleton, and the
three hooks `useAppState()` / `useDispatch()` / `useQueryClient()`
(`src/app/react/`). Adopting the kit means slotting shadcn/Tailwind components in as the
view of that loop. It does **not** mean adopting the kit's state machinery.

Three binding rules govern the whole effort:

- **[UI-1] One source of truth — the `AppMachine`.** Every kit construct that owns state
  internally (its `ThemeProvider`, `FontProvider`, `SearchProvider`, `layout-provider`,
  the `SidebarProvider` open-state, and TanStack Table's internal state) is **removed,
  not adopted**. Its responsibility moves into `AppState` reducers. The only React
  provider in the tree is the existing `MachineProvider`.
- **[UI-2] No callbacks as control flow.** A component prop named `onX` may contain
  exactly one statement: a `dispatch(event)` (a "dispatch sink") or a `queryClient` read
  whose result is dispatched. It never branches, sequences, or mutates. Control flow
  lives in reducers and effects, never in handlers. Leaves obtain `dispatch` from context
  via `useDispatch()` — handlers are **never** drilled through props. This is what
  structurally prevents callback-hell: there are no handler prop chains to tangle.
- **[UI-3] Color is state.** No component hard-codes a color. Chrome reads CSS custom
  properties; deck.gl reads numeric tuples from `AppState.palette`. Both come from a
  single iridis `engine.run()`. Changing the theme is a single event; every surface
  responds because either the CSS variables on `:root` changed (DOM) or `AppState.palette`
  changed (deck.gl re-render).

## 2. FSM preservation — exact contract

The existing contract is unchanged:

```
AppState  (src/app/machine/AppState.ts)   — single immutable state object
AppEvent  (src/app/machine/AppEvent.ts)   — discriminated union on `type`
AppMachine(src/app/machine/AppMachine.ts) — REDUCERS dispatch map: (state, event) => { state, effects }
AppEffect (src/app/machine/AppEffect.ts)  — effect descriptors: sendWorker | composeNarrative | …
```

Components read with `useAppState()` (a `useSyncExternalStore` subscription), emit with
`useDispatch()` (fire-and-forget `void runtime.dispatch(event)`), and read-only-query the
worker with `useQueryClient()`. The framework swap touches **only** the JSX a panel
returns. The hooks, the reducer map, the effect interpreter, and the worker protocol are
untouched.

### 2.1 State/event guidance

The table below is framework guidance and needs DOC-2 reconciliation against the live
types before implementation. Current code owns the contract in `src/app/machine/*`; the
active event set includes direct color seed/theme selection, bottom-tab navigation,
drilldown reset/run, timeline seek, layer visibility, geohash LOD, table-view changes,
and Myrm explanation actions.

Current implementation policy:

- Theme state is direct seed/color state plus an iridis-derived palette artifact. Product
  UI uses `ColorSeedPicker`; preset scheme labels are not part of the contract.
- Bottom drawer navigation uses the live bottom-tab state and event types in
  `BottomTabType.ts` and `AppEvent.ts`.
- Table state is controlled through `TableViewStateType.ts`,
  `src/app/react/tableView.ts`, and `TABLE_VIEW_CHANGED`.
- Drilldown is the single filter/group/sort control plane. Reset, run, shared filter,
  date-window, tier, country, map, graph, chart, table, and Myrm interactions drive the
  drilldown FSM instead of local surface filters.
- Timeline playback uses FSM events such as `SEEK`; map/globe projection toggles use
  `SET_LAYER_VISIBILITY` and `SET_GEOHASH_LOD`.
- Myrm-visible explainability uses `MYRM_EXPLAIN` and the reasoning panel rather than a
  separate command-palette state contract.

Reducers stay pure and effects stay descriptor-driven, consistent with existing
`sendWorker`, palette, persistence, and narration effects.

## 3. Anti-callback-hell & anti-mess rules

These are the concrete patterns that keep the swap from degrading into custom-declaration
sprawl or handler tangles. They are enforced in review.

- **[UI-4] Dispatch sinks only.** Every `onClick`/`onValueChange`/`onSelect`/`onOpenChange`
  is a single dispatch. Example, unchanged from today's `PocketsPanel`:
  ```tsx
  <li onClick={() => dispatch({ type: 'SELECT_POCKET', pocketId, queryId: nextId() })}>
  ```
- **[UI-5] No handler prop-drilling.** A leaf needing to act calls `useDispatch()` itself.
  We never pass `onSelect`/`onChange` down through intermediate components. (The kit's
  `users-table` threads dialog state via a feature context + `setOpen('edit')` string
  state — we do not copy that; row actions dispatch directly.)
- **[UI-6] One controlled-table adapter.** TanStack Table's `onXChange` callbacks pass an
  *updater* (value or `prev => next`). A single helper resolves it against current state
  and dispatches one event — reused by every table, written once:
  ```ts
  // src/app/react/tableView.ts
  export const tableView = (id: string, slice: TableViewState, dispatch: Dispatch) => ({
    state: slice,
    onSortingChange:       (u: Updater<SortingState>)      => dispatch({ type: 'TABLE_VIEW_CHANGED', id, patch: { sorting:       resolve(u, slice.sorting) } }),
    onColumnFiltersChange: (u: Updater<ColumnFiltersState>)=> dispatch({ type: 'TABLE_VIEW_CHANGED', id, patch: { columnFilters: resolve(u, slice.columnFilters) } }),
    onPaginationChange:    (u: Updater<PaginationState>)    => dispatch({ type: 'TABLE_VIEW_CHANGED', id, patch: { pagination:    resolve(u, slice.pagination) } }),
    onRowSelectionChange:  (u: Updater<RowSelectionState>)  => dispatch({ type: 'TABLE_VIEW_CHANGED', id, patch: { rowSelection:  resolve(u, slice.rowSelection) } }),
  })
  ```
  `resolve(updater, current)` is the only place the updater protocol is handled. No
  per-table closures.
- **[UI-7] Column defs are module-level pure data.** `ColumnDef[]` arrays live at module
  scope; cell renderers read `row.original` only; action cells call `useDispatch()`. No
  inline closures capturing component state in column defs.
- **[UI-8] Commands are data, not functions.** The ⌘K command list is
  `Array<{ id; label; event: AppEvent }>`; firing is `dispatch(item.event)`. No bespoke
  per-command callbacks. This also makes Myrm's command capabilities and the palette share
  one list.
- **[UI-9] Forms validate locally, commit once.** `react-hook-form` + `zod` own only
  transient field state and validation. On valid submit, one `dispatch(domainEvent)`. Live
  controls (tuning sliders) use `onValueChange` → one dispatch; debounce, if needed, is an
  effect descriptor, not a handler timer.
- **[UI-10] Transient input buffers may use local `useState`.** An uncommitted text box
  (Myrm composer, semantic-search box) holds its own value as a controlled input; the
  commit (Enter/submit) dispatches. This is a controlled input, not control flow, and is
  the only sanctioned local state.

## 4. Component-by-component map

Each panel keeps its file under `src/app/panels/` (or `map/`), keeps its `useAppState` /
`useDispatch` / `useQueryClient` wiring, and renders through shared primitives and
templates. "Reads" means live `AppState` fields consumed; "Emits" means live
`AppEvent`s dispatched; "RPC" means `queryClient` calls. The component map is reconciled
incrementally through DOC-2; live source wins when this table lags.

### 4.1 App shell

| Surface | Shared primitives/templates | Reads | Emits |
|---|---|---|---|
| **App shell / rails / bottom drawer** | Responsive shell, scroll shell, tabs, rail section, bottom-panel templates | stage, bottom tab, map mode, palette, projection state | bottom-tab, drilldown, stage, map/graph, theme, and table events from live `AppEvent.ts` |
| **Theme controls** | `ColorSeedPicker`, Button, Tooltip, popover/select primitives where used | direct seed/color state, palette artifact | theme/color seed events through the FSM |
| **Command/search surfaces** | `cmdk`/command primitives only where backed by live state | command data from app state or worker queries | dispatchable app events; no separate hidden command-open contract |

The shell is a three-column work surface plus bottom drawer. Shared primitives are used
where they fit, but app shell state remains in the live FSM types and not in an imported
dashboard provider.

### 4.2 Left rail (ingest)

| Panel | Kit primitives | Reads | Emits | RPC |
|---|---|---|---|---|
| `StageStatus` | `Card`, progress bar | `stage` | — | — |
| `UploadPanel` | `Card`, `Button`, file drop on `Input` | `ingestProgress` | `UPLOAD_FILES` | — |
| `SourceConfirmPanel` | `Card`, `Select`/`RadioGroup`, `Button` | `pendingSourceConfirm` | `CONFIRM_SOURCE` | — |
| `SchemaMappingPanel` | `Table`, `Select` per column, `Button` | `pendingSchemaMapping` | `CONFIRM_MAPPING` | — |
| `DemoDataPanel` | `Card`, `Form`, `Switch`, `Input`/`Slider`, `Checkbox` | `selections`, `gzip` | `GEN_CONFIG_CHANGE`, `GENERATE_DOWNLOAD`, `GENERATE_INGEST` | — |
| `TuningPanel` | `Form`, `Switch` (signal enabled), `Slider` (weight) | `config` | `SET_CONFIG`, `RETUNE` | — |
| `DataControlsPanel` | `Select`, `Input`, `Button` | `config`, `cap` | `SET_CAP`, `SET_CONFIG` | — |
| `LlmSettingsPanel` | `Card`, `Select` | `config.llm` | `SET_CONFIG` | — |

`TuningPanel` stays schema-driven (generated from `ConfigEntity`): a generic field→event
map renders each config leaf as the right shadcn control and dispatches `SET_CONFIG` with
a patch — no per-field handler ([UI-9]).

### 4.3 Center (map)

| Surface | Kit primitives | Reads | Emits |
|---|---|---|---|
| `LeadoMap` (deck.gl) | none — stays imperative deck.gl | `palette.rgba` (NEW), `pockets`, `selectedDaypart`, `cameraTarget`, `trips`, `tripsVisible`, `mapMode` | `MAP_READY`, `SET_MAP_MODE`, `SET_TRIPS_VISIBLE`, `SET_DAYPART`, `FLY_TO` |
| Map toolbar | `Button`, `ToggleGroup` | `mapMode`, `tripsVisible` | `SET_MAP_MODE`, `SET_TRIPS_VISIBLE` |
| `DaypartScrubber` | `Slider` | `selectedDaypart` | `SET_DAYPART` |
| `TimelinePanel` | `Button`, `Slider` | `playState`, `playCursorMs`, `timeline` | `PLAY`, `PAUSE`, `SEEK`, `STOP_PLAYBACK`, `REQUEST_TIMELINE` |

`LeadoMap` is the only surface deck.gl owns; it is **not** shadcn. It responds to themes
by reading numeric tuples from `palette.rgba` instead of hard-coded constants (§5.4).

### 4.4 Right rail, left rail, and bottom tabs

| Panel | Kit primitives | Reads | Emits | RPC |
|---|---|---|---|---|
| `MyrmPanel` | `chats/*` (message list, composer), `ScrollArea` | agent context (`anomalies`, `config`, `pockets`); local input buffer ([UI-10]) | agent-emitted `AppEvent[]` | `queryClient.query/semantic/insight` |
| `PocketsPanel` | `Card`, `Badge` (tiers), `ScrollArea`, selectable rows | `pockets`, `drilldownScope` | `SELECT_POCKET`, `RUN_DRILLDOWN` | — |
| `EvidenceView` | `Card`, `Badge` (provenance), `Tooltip` | `evidence`, `narrative` | — | — |
| `AskPanel` | `Input`+`Button`, `Select` (presets), `Table`, `InsightChart` | `askHits`, `insightCatalog`, `insightResult`, `drilldownScope` | `ASK_SEMANTIC`, `RUN_INSIGHT`, `RUN_DRILLDOWN` | — |
| `DrilldownControlsPanel` / `DrilldownPanel` | `Button`, `Select`, `MultiSelect`, `Switch`, bespoke recursive tree | `drilldownConfig`, `drilldownTree`, `drilldownDiscovery`, `drilldownScope` | `RUN_DRILLDOWN`, `SET_GROUP_BY`, `SET_DRILLDOWN_DATE_RANGE`, `RESET_DRILLDOWN` | `query:drilldown` |
| `RejectPanel` | `data-table` (controlled), `RejectChart` | `rejects`, `tableViews.rejects`, `drilldownScope` | `TABLE_VIEW_CHANGED`, `RUN_DRILLDOWN` | — |
| `DataGapPanel` | `Alert`, `Card` list, `DataGapChart` | `dataGaps`, `dataGlobalWarnings`, `lowSamplePocketIds`, `drilldownScope` | `RUN_DRILLDOWN` | — |
| `AnomalyPanel` | `data-table` (controlled), `AnomalyChart` | `anomalies`, `tableViews.anomalies`, `drilldownScope` | `TABLE_VIEW_CHANGED`, `RUN_DRILLDOWN` | — |
| `ExperimentsPanel` | `Card`, `data-table`, `ExperimentsChart` | `experimentResult`, `experimentPending`, `drilldownScope` | `RUN_EXPERIMENT`, `RUN_DRILLDOWN`, `TABLE_VIEW_CHANGED` | — |

Table panels consume the §3 controlled adapter and the shared `TABLE_VIEW_CHANGED`
event; their view state lives in `tableViews[id]` and applies only to presentation
over rows already narrowed by drilldown. Drilldown controls live in the
left rail and apply scope, grouping, filtering, date ranges, and sorting immediately. The
bottom Drilldown readout renders the derived metrics, retention status, export,
and grouped result tree; it is not a second drilldown control surface. Consumer
chart and row selections dispatch `RUN_DRILLDOWN` with pocket, pocket-set, or
projection metadata so map, graph, and drawer rows share one scope. Myrm reuses the kit's chat layout but its data is the agent
transcript (the agent returns `{ events, answer, transcript }`; events are dispatched
directly, as today).

### 4.5 Theme picker (new panel)

A new `ThemePanel` (settings-style, built from the kit's `appearance` form): a seed-color
input and a mode toggle (dark/light). It dispatches a single `SET_THEME`.
This replaces the kit's `appearance-form` + `theme-provider` + `font-provider`.

## 5. Theming — one engine, every surface

The palette is derived by **iridis** (`@studnicky/iridis`), an OKLCH-native,
contrast-enforced palette engine that runs in-browser (its own docs site runs the
engine client-side). One canonical Leadography role schema expresses the UI taxonomy;
one `engine.run()` per direct hex-seed change produces everything.

### 5.1 The taxonomy (depth-of-palette via canonical roles)

iridis role definitions express depth the way json-tology's configs do: a small set
of user-selected hex seed colors expands into a *taxonomy of semantic roles*, each
role constrained in OKLCH space and contrast-enforced, with deeper roles `derivedFrom`
a parent. Leadography exposes direct seed selection only; the canonical schema has four
families:

1. **Chrome** — named **exactly** as shadcn token names so the emitted block drops
   straight into `:root` with no alias layer: `background`, `foreground`, `card`,
   `card-foreground`, `popover`, `popover-foreground`, `primary`, `primary-foreground`,
   `secondary`, `secondary-foreground`, `muted`, `muted-foreground`, `accent`,
   `accent-foreground`, `destructive`, `border`, `input`, `ring`, `sidebar*`.
2. **Tier depth** — the operator taxonomy, each tier a derived ladder (this is the
   "depth-of-palette"): for `poison`, `scale`, `uncertain`, `watchlist` ×
   `{ strong, base, muted, faint }`. `faint` replaces the current inferred-geo alpha hack
   (`alpha 110 vs 235` in `LeadoLayerFactory`) with a real role.
3. **Chart categorical** — `chart-1 … chart-5` (aliased to shadcn's `--chart-*`),
   contrast-checked against `background`, for Recharts.
4. **Map** — `map-ocean`, `map-land`, `map-land-line`, plus heat ramps
   `heat-scale-{0,1,2}` and `heat-poison-{0,1,2}` derived from the tier seeds for the
   deck.gl `HeatmapLayer` color ranges.

Schema sketch (the depth ladder pattern — one tier shown, repeated for all four):

```ts
// src/app/theme/leadographyRoleSchema.ts
export const leadographyRoleSchema: RoleSchemaInterface = {
  name: 'leadography',
  roles: [
    // chrome (named as shadcn tokens, prefix '--')
    { name: 'background', intent: 'background', required: true, lightnessRange: [0.04, 0.10], chromaRange: [0, 0.02] },
    { name: 'foreground', intent: 'text',       required: true, lightnessRange: [0.92, 0.99], chromaRange: [0, 0.02] },
    { name: 'primary',    intent: 'accent',     required: true },
    { name: 'primary-foreground', intent: 'onAccent', derivedFrom: 'primary', lightnessRange: [0.04, 0.16] },
    // … remaining chrome roles …

    // tier depth ladder (repeat for scale / uncertain / watchlist)
    { name: 'tier-poison-strong', intent: 'critical', required: true,                       chromaRange: [0.18, 0.30] },
    { name: 'tier-poison-base',   intent: 'critical', derivedFrom: 'tier-poison-strong', lightnessRange: [0.50, 0.62] },
    { name: 'tier-poison-muted',  intent: 'critical', derivedFrom: 'tier-poison-strong', lightnessRange: [0.40, 0.50], chromaRange: [0.08, 0.14] },
    { name: 'tier-poison-faint',  intent: 'critical', derivedFrom: 'tier-poison-strong', lightnessRange: [0.30, 0.40], chromaRange: [0.02, 0.06] },

    // chart categorical
    { name: 'chart-1', intent: 'accent', required: true },
    // … chart-2..5, each derivedFrom prior with hueOffset for separation …

    // map + heat ramps
    { name: 'map-ocean', intent: 'background', derivedFrom: 'background', lightnessRange: [0.06, 0.12] },
    { name: 'map-land',  intent: 'background', derivedFrom: 'background', lightnessRange: [0.10, 0.16] },
    { name: 'heat-scale-2', intent: 'positive', derivedFrom: 'tier-scale-strong', lightnessRange: [0.70, 0.85] },
    // … heat-scale-{0,1}, heat-poison-{0,1,2} …
  ],
  contrastPairs: [
    { foreground: 'foreground', background: 'background', minRatio: 7.0, algorithm: 'wcag21' },
    { foreground: 'primary-foreground', background: 'primary', minRatio: 4.5, algorithm: 'wcag21' },
    { foreground: 'chart-1', background: 'background', minRatio: 3.0, algorithm: 'wcag21' },
    // … one pair per readable role …
  ],
}
```

Contrast is guaranteed by the engine: declared `contrastPairs` are nudged in OKLCH
lightness until each meets its `minRatio`, so a user-picked seed can never produce an
unreadable chart series or illegible body text.

### 5.2 The engine, as an FSM effect

A single engine instance is built once (a service module, not a React provider), with the
stylesheet + contrast plugins and a fixed pipeline:

```ts
// src/app/theme/iridisEngine.ts  (singleton; pure; bundles to browser)
import { Engine }          from './iridis/core/src/engine/Engine.ts';
import { intakeAny }       from './iridis/core/src/tasks/intake/IntakeAny.ts';
import { resolveRoles }    from './iridis/core/src/tasks/resolve/ResolveRoles.ts';
import { expandFamily }    from './iridis/core/src/tasks/expand/ExpandFamily.ts';
import { enforceContrast } from './iridis/core/src/tasks/enforce/EnforceContrast.ts';
import { contrastPlugin }  from './iridis/contrast/src/index.ts';
import { stylesheetPlugin } from './iridis/stylesheet/src/index.ts';

const engine = new Engine()
engine.tasks.register(intakeAny)
engine.tasks.register(resolveRoles)
engine.tasks.register(expandFamily)
engine.tasks.register(enforceContrast)
engine.adopt(contrastPlugin)
engine.adopt(stylesheetPlugin)
engine.pipeline(['intake:any', 'resolve:roles', 'expand:family', 'enforce:contrast', 'emit:cssVars'])
```

`SET_THEME` → reducer emits the `derivePalette` effect → the effect handler calls
`engine.run({ colors: [seed], roles: leadographyRoleSchema, contrast: { level: mode === 'dark' ? 'AAA' : 'AA' }, metadata: { cssVarPrefix: '--' } })` → builds the `PaletteArtifact`
→ `dispatch(PALETTE_DERIVED)`. Node ≥24 is an iridis dev/CLI requirement only; the engine
itself is dependency-light and runs in the Vite browser bundle.

### 5.3 The palette artifact

`engine.run()` returns `state.roles` (a `Record<role, ColorRecord>`) and
`state.outputs['stylesheet:cssVars']` (with `.full`, `.map`, `.darkScheme`,
`.forcedColors`). The effect handler packs both representations the UI needs:

```ts
interface PaletteArtifact {
  cssVars: string                            // outputs['stylesheet:cssVars'].full → written to :root
  map:     Record<string, string>            // role → css var name (e.g. 'tier-poison-base' → '--tier-poison-base')
  rgba:    Record<string, [number, number, number, number]>  // role → numeric tuple for deck.gl
}
```

`rgba` is built by reading each map/tier/heat `ColorRecord`'s RGB and appending alpha
(`255`, or a per-role alpha for heat ramps). *(Confirm the exact `ColorRecord` RGB
accessor against the core `ColorRecordInterface` when implementing.)*

### 5.4 How each surface responds

- **shadcn + Tailwind chrome:** `applyCssVars` writes `palette.cssVars` to `:root`. Because
  chrome roles are named as shadcn tokens and Tailwind v4's `@theme inline` already maps
  `--color-* → var(--token)`, every utility class re-resolves with zero component changes.
- **Recharts:** series use `fill="var(--chart-1)"` etc. — pure CSS-var consumption, no
  re-render needed beyond the var swap.
- **deck.gl (`LeadoMap` / `LeadoLayerFactory`):** the factory takes the palette as a
  parameter and reads `palette.rgba['tier-poison-base']`, `palette.rgba['heat-scale-2']`,
  `palette.rgba['map-ocean']`, etc. The hard-coded `TIER_COLORS`, `OCEAN_COLOR`,
  `HEAT_SCALE_COLORS` constants are **deleted**. `inferred` geo uses the `*-faint` role
  instead of the alpha hack. Because `AppState.palette` changed, `LeadoMap` re-renders and
  layers rebuild with the new tuples — the map tracks the theme.
- **Myrm:** DOM/shadcn; reads CSS vars automatically.

The result satisfies the requirement directly: **the palette is user-selectable
(direct hex seeds + mode), and every element — chrome, map, consumer charts, Myrm —
responds to the change**, because there is exactly one palette and two delivery channels
(CSS vars for DOM, numeric tuples for deck.gl), both fed by one engine run dispatched as
an FSM event.

## 6. Dependencies

Add: `tailwindcss` + `@tailwindcss/vite`, `@radix-ui/*` (per the kit's `package.json`),
`class-variance-authority`, `clsx`, `tailwind-merge`, `lucide-react`, `cmdk`,
`@tanstack/react-table`, `recharts`, `react-hook-form`, `@hookform/resolvers`, `zod`;
and `@studnicky/iridis`, `@studnicky/iridis-stylesheet`, `@studnicky/iridis-contrast`.
`@tanstack/react-router` and `zustand` from the kit are **not** adopted. The FSM is the
router-less SPA state, and navigation remains explicit app state/events.

## 7. Build order (sprout-and-swap)

Per the implementation plan, shared substrate lands before surface adoption:

- **Wave 0 — inventory.** Build the UI remediation matrix and assign every active
  finding to one implementation owner.
- **Wave 1 — primitives/tokens.** Harden `src/app/ui/**`, responsive geometry,
  palette roles, motion, stacking, and portal/theme inheritance.
- **Wave 2 — state/data/vocabulary.** Align table-view ownership, drilldown data
  projections, taxonomy labels, and dispatch adapters.
- **Wave 3 — shell/forms/panels.** Normalize the responsive shell, rails, bottom drawer,
  panel templates, and property/field/range controls.
- **Wave 4 — surface adoption.** Apply shared templates across left rail, insights,
  analytics panels, drilldown, map, graph, Myrm, imports, exports, and timeline.
- **Wave 5 — reconciliation.** Run integration cleanup, documentation reconciliation,
  and browser acceptance.

The older adoption waves are historical; current work follows
[UI-REMEDIATION-IMPLEMENTATION](./UI-REMEDIATION-IMPLEMENTATION.md).

Definition of done per wave: owned files only, both typechecks + `vite build` green, lint
clean, behavioral tests for new reducers/effects, no callback that is not a dispatch sink.

## 8. House-standard reconciliation

shadcn source violates two λ rules; reconcile, do not exempt:

- **One public symbol per file.** Kit files export e.g. `Button` + `buttonVariants`, or
  `Card` + 5 subcomponents. Split variant constants into co-located unexported helpers or
  move shared `cva` declarations to a single `ui/variants.ts`; keep one public component
  per file.
- **No wrapper helpers around module methods.** `cn()` is the sanctioned exception (it is
  the framework's idiom, used pervasively); keep it as the single utility in `lib/cn.ts`.
  Do not add further wrappers around Radix/TanStack methods — use them directly.

Tailwind/`cva` variant maps are declarative configuration, not control-flow callbacks, and
are kept as-is — they do not conflict with [UI-2].
