# Leadography — UI Framework Adoption & Theming

> Part of the Leadography doc set ([PRD](./PRD.md) · [TRD](./TRD.md) ·
> [ARCHITECTURE](./ARCHITECTURE.md) · [FRONTEND](./FRONTEND.md)). This document is the
> build descriptor for adopting a full component framework across the entire UI and
> driving every surface — chrome, map, charts, drilldown, Myrm — from one
> user-selectable seed palette.
>
> **Build standard:** the UI is fully built on the kit's framework (React 19 + Vite +
> Tailwind v4 + shadcn/ui primitives, the `shadcn-admin` kit as the template base). The
> presentational layer is the *view of an existing reducer* — every component is a pure
> projection of `AppState`, every interaction is one `dispatch(event)`. The FSM dispatch
> contract is preserved exactly; nothing here changes `AppState`/`AppEvent`/`AppMachine`
> semantics, it only swaps and extends the view layer. Color is a derived artifact of
> state: one iridis engine run produces the palette every surface reads.

> **Current state (Wave 3 starting).** Waves 1 and 2 are complete. Tailwind v4,
> `@tailwindcss/vite`, all Radix UI primitives, cva, clsx, tailwind-merge, lucide-react,
> cmdk, `@tanstack/react-table`, recharts, react-hook-form, and zod are installed.
> `src/app/ui/` holds 19 vendored shadcn primitives (one-public-symbol reconciled).
> `src/app/lib/utils.ts` provides `cn`. `src/app/react/controlled.ts` provides the
> TanStack Table adapter. `AppState` carries `theme`, `palette`, `ui.{sidebarOpen,
> commandOpen, bottomTab}`, and `tableViews`; `AppEvent` carries `SET_THEME`,
> `PALETTE_DERIVED`, `SET_SIDEBAR`, `SET_COMMAND_OPEN`, `SET_BOTTOM_TAB`, and
> `TABLE_VIEW_CHANGED`; `AppMachine` has reducers for all of them. `AppRuntime` fires the
> initial `SET_THEME` on startup; `derivePalette`/`applyCssVars` effects are handled.
> `LeadoLayerFactory` reads every color from `palette.rgba` by token name (fallbacks for
> the null-palette window); `LeadoMap` DOM surfaces use CSS custom properties. The role
> schema includes all map and heat-ramp tokens plus `map-drilldown-scope` and `map-trips`.
> All 21 panels in `src/app/panels/` remain bare semantic HTML — the restyle to shadcn
> primitives is Wave 3. `DrilldownPanel` is a bespoke recursive execution tree, owned
> by the left-rail Drilldown surface (§4.4).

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

### 2.1 Additive extensions (only additions, no breaking changes)

Adopting the framework and theming requires new state and events — all **additive**, in
the same shape as the existing union:

**`AppState` additions**

| Field | Type | Purpose |
|---|---|---|
| `theme` | `{ mode: 'dark' \| 'light'; schema: 'leadography'; seeds: string[] }` | The user's palette selection. `schema` is canonicalized; direct hex seeds drive variation. |
| `palette` | `PaletteArtifact \| null` | Derived palette (see §5.3): `{ cssVars, map, rgba }`. `null` until first derivation. |
| `ui.sidebarOpen` | `boolean` | Left-rail open state (replaces `SidebarProvider` internal state). |
| `ui.commandOpen` | `boolean` | ⌘K palette open state (replaces `SearchProvider`). |
| `ui.bottomTab` | `'pockets' \| 'insights' \| 'rejects' \| 'data-gaps' \| 'anomalies' \| 'experiments' \| 'tuning'` | Active bottom tab. Drilldown is left-rail only. |
| `tableViews` | `Record<string, TableViewState>` | Per-table sorting/filters/pagination/selection/expansion, keyed by table id (drilldown, rejects, anomalies, …). Makes tables controlled (§4.4). |

**`AppEvent` additions** (discriminated on `type`, exact-optional typing as the rest)

| Event | Payload | Reducer behavior |
|---|---|---|
| `SET_THEME` | `{ mode; seeds?; seed? }` | Store canonical `leadography` theme seeds; emit `derivePalette` effect. |
| `PALETTE_DERIVED` | `{ palette: PaletteArtifact }` | Store `palette`; emit `applyCssVars` effect. |
| `SET_SIDEBAR` | `{ open }` | `ui.sidebarOpen = open`. |
| `SET_COMMAND_OPEN` | `{ open }` | `ui.commandOpen = open`. |
| `SET_BOTTOM_TAB` | `{ tab }` | `ui.bottomTab = tab`. |
| `TABLE_VIEW_CHANGED` | `{ id; patch: Partial<TableViewState> }` | Merge `patch` into `tableViews[id]`. One event serves every table (§4.4). |

**`AppEffect` additions**

| Effect | Handler (in `AppRuntime` interpreter) |
|---|---|
| `derivePalette` | Run the iridis engine singleton (§5); on completion `dispatch(PALETTE_DERIVED)`. Async I/O lives here, never in a reducer. |
| `applyCssVars` | Write `palette.cssVars` to `document.documentElement` via a `<style>` element. The one DOM write, descriptor-driven. |

Reducers stay pure: `SET_THEME` returns `{ state: { ...state, theme }, effects: [{ variant: 'derivePalette', … }] }`. The engine call and the DOM write are effects, consistent with how `sendWorker`/`composeNarrative` already work.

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
  // src/app/react/controlled.ts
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
`useDispatch` / `useQueryClient` wiring, and swaps its JSX to shadcn primitives. "Reads"
= `AppState` fields consumed; "Emits" = `AppEvent`s dispatched; "RPC" = `queryClient`
calls. Kit sources are under `_kit-shadcn-admin/src`.

### 4.1 App shell

| Surface | Kit primitives used | Reads | Emits |
|---|---|---|---|
| **App shell / 3-column + bottom** | `ui/sidebar` (controlled), `layout/header`, `ui/tabs`, a styled right `aside` | `ui.sidebarOpen`, `ui.bottomTab`, `variant` | `SET_SIDEBAR`, `SET_BOTTOM_TAB` |
| **Header** | `layout/header`, theme picker (§4.5), ⌘K trigger | `theme`, `stage` | `SET_COMMAND_OPEN` |
| **Command palette (⌘K)** | `ui/command` (cmdk), `command-menu` shape | `ui.commandOpen`, command list (data) | `SET_COMMAND_OPEN`, any `AppEvent` from the command list ([UI-8]) |

The kit is a single-sidebar dashboard; leadography is three columns + bottom tabs. We use
the kit's **primitives** (`Sidebar`, `Header`, `Tabs`, `ScrollArea`) but compose the
existing layout from `App.tsx`. The left rail is the kit `Sidebar` driven controlled from
`ui.sidebarOpen`; the right rail is a plain styled `aside` (not a second kit sidebar); the
bottom is `Tabs` bound to `ui.bottomTab`.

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
`@tanstack/react-router` and `zustand` from the kit are **not** adopted (the FSM is the
router-less SPA's state; navigation is `ui.*` state). React 18.3 → 19 is a minor bump;
verify deck.gl 9.2's React peer range before merging.

## 7. Build order (sprout-and-swap)

Per the house sprout-then-swap discipline — build beside the old, swap the orchestrator
last, tree green at every step.

- **Wave 1 — substrate. ✓ Complete.**
  Tailwind v4 + shadcn primitives in `src/app/ui/` (one-public-symbol reconciled).
  `src/app/lib/utils.ts` (`cn`). `src/app/react/controlled.ts` (TanStack table adapter).
  `AppState`/`AppEvent`/`AppEffect`/`AppMachine` extended with `theme`, `palette`,
  `ui.*`, `tableViews`, and all new events + reducers. `AppRuntime` fires initial
  `SET_THEME`; `derivePalette`/`applyCssVars` effects handled. Both typechecks and
  `vite build` green throughout.
- **Wave 2 — shared core. ✓ Complete.**
  `LeadoLayerFactory` reads all colors from `palette.rgba` by token name; fallbacks
  cover the null-palette startup window. `LeadoMap` DOM styles use CSS custom
  properties. Role schema extended with `map-drilldown-scope` and `map-trips`.
- **Wave 3 — swap panels (parallel by disjoint files).** Rebuild each panel's JSX on
  shadcn primitives, panel by panel; each keeps its hooks. Tables adopt the controlled
  adapter. Myrm adopts the chat layout. Add `ThemePanel` and the ⌘K command list.
- **Wave 4 — swap the shell.** Replace `App.tsx`'s layout with the kit shell primitives
  (controlled sidebar, header, tabs). Remove the kit's `ThemeProvider`/`SearchProvider`/
  `layout-provider`/`font-provider` — their state is now `AppState`. Remove inline
  `React.CSSProperties` styles.

Definition of done per wave: owned files only, both typechecks + `vite build` green, lint
clean, behavioral tests for new reducers/effects, no callback that is not a dispatch sink.

## 8. House-standard reconciliation

shadcn source violates two λ rules; reconcile, do not exempt:

- **One public symbol per file.** Kit files export e.g. `Button` + `buttonVariants`, or
  `Card` + 5 subcomponents. Split variant constants into co-located unexported helpers or
  move shared `cva` declarations to a single `ui/variants.ts`; keep one public component
  per file.
- **No wrapper helpers around module methods.** `cn()` is the sanctioned exception (it is
  the framework's idiom, used pervasively); keep it as the single utility in `lib/utils`.
  Do not add further wrappers around Radix/TanStack methods — use them directly.

Tailwind/`cva` variant maps are declarative configuration, not control-flow callbacks, and
are kept as-is — they do not conflict with [UI-2].
