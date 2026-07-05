# Leadography — Current Working State

> Ticket board for work **not yet done** and the verified local gate for this working
> tree. Completed work is tracked in git history and the audit log. Plan set: [PRD](./PRD.md) · [TRD](./TRD.md) ·
> [ARCHITECTURE](./ARCHITECTURE.md) · [AUDIT](./AUDIT.md) (test matrix + architecture
> principles) · [AUDIT-FINDINGS](./AUDIT-FINDINGS.md) (running findings log) ·
> [ONBOARDING-STEPS](./ONBOARDING-STEPS.md) · [FUTURE](./FUTURE.md) (post-contest).

## Verified baseline

This document reflects `develop` after reconciliation of the local branches, worktrees,
and stashes. The release baseline assumes no uncommitted application changes; active
documentation work is tracked separately in git status while it is being edited.

Verified on July 4, 2026:

- `npm run typecheck:app` passes.
- `npm run typecheck` passes.
- `npm run typecheck:tests` passes.
- `npx litany lint` passes in the last full local gate.
- Focused drilldown projection/shared-filter/tier/group/Myrm-router regression
  tests pass: 93/93.
- Focused Myrm/control-plane regression tests pass: 166/166.
- Focused Myrm end-to-end regression tests pass: 91/91.
- Persistence/theme/onboarding/Myrm-memory tests pass: 60/60.
- RDF-star graph hydrate and worker persistence tests pass: 122/122 across the focused
  hydrate/drilldown set.
- Myrm router/reliability/browser functional smoke tests pass: 29/29.
- `npm run build` passes. Browser-externalized Node import warnings, the
  `StreamDownload` mixed import warning, the luma/deck circular chunk warning, and the
  generated CSS optimizer warning are closed. Vite emits no circular-chunk or
  oversized-chunk warning with the current split.
- The `tests/unit/orchestration-accumulate.test.ts` count-refresh path is lowered and
  serialised through `npm test`; the OOM blocker is closed. The failing
  SegmentFoldGather accumulator/series-cap assertions found by the full package run
  pass in the focused regression file.

The end-to-end pipeline is correct and the demo produces a believable result. The
design/information-architecture audit's remediation pass reached its prior
definition-of-done (see [AUDIT.md](./AUDIT.md) for the charter and the superseded
verdict, and [AUDIT-FINDINGS](./AUDIT-FINDINGS.md) §11 for the full per-finding
record) — every S0/S1 finding from all four audit rounds, all 7 mid-session product
directives, and both pre-existing S0 correctness bugs (Myrm chat, tier scoring) are
closed. The
visualization view-state/per-frame-rebuild wave (F-T-6/F-PERF-2) has also landed:
camera position now survives a Graph → Map → Graph mode switch, and the map layer
stack no longer rebuilds static work every animation frame. Both Insights presets the
correctness bugs blocked are now live-verified through the actual dev-server UI, not
just the test suite: "Top Poison vs Top Scale Pockets" returns real rows, and
"Platform Metrics Lie — Campaign Audit" — whose root cause traced to the demo
generator silently erasing its own evidence columns — now surfaces the planted
finding it was built to demonstrate. Live verification also caught and closed two
genuinely new defects this session: cross-upload spend attribution never ran in the
browser (each upload message ingested in isolation, so cross-platform campaigns
never joined; the live demo's tier mix collapsed toward uncertain/poison), and a
lazy stage-component chunk failure could black out the entire app shell with no
recovery. Gemini Nano's Prompt API adapter is covered by a local regression against
the installed `@studnicky/dagonizer-adapter-gemini-nano` dependency: tool and
structured-output requests use `responseConstraint`, not `expectedOutputs`.
Build gate: local app/test typecheck, lint, focused remediation tests, and
production build are green.

### Document map

The current release board is this file. `REMEDIATION.md` is the active findings tracker
for release blockers and UI-framework remediation. `AUDIT-FINDINGS.md` §0 is the
current evidence summary; later sections are historical findings. `AUDIT.md`,
`GRAPH-EXPLORER-PLAN.md`, and older phase logs are historical charters or implementation
plans. `UI-FRAMEWORK.md` is being reconciled into the live UI-template contract and is
not authoritative for state/event names until that remediation lands.

- **Ingestion is a trust boundary.** Junk provider values normalize to null at the
  decode seam (`JunkNull`, `EntityDefaults`) and are validated by json-tology
  (`validate()`); invalid records route to the dead-letter graph and surface in the
  Rejects tab. Canonical records are pure (valid value or null; `Geohash`/`CountryCode`
  domain validators; no invented sentinels). Reify projects with `toQuads`/`iriMint`
  directly — no defensive wrappers.
- **Record identity is unique per source row.** `IriMint.forRecord` hashes the required
  fields plus `sourceFileId`+`sourceRowNumber`, so distinct records no longer
  collide/merge; logical duplicates are linked by vector coref + `owl:sameAs`.
- **Scoring produces a real tier mix.** Campaign-based **spend attribution**
  (`SpendAttribution` — spend follows traffic) gives each pocket attributed spend so
  ROAS/CPL/margin compute; `platformTruth` is null (not a false-zero) when only one side
  has data; Google `saleValue` is decoded. `BucketScore.derive` re-derives scores
  identically on ingest and re-tune. Scale / watchlist / uncertain / poison all appear
  (tier thresholds unchanged — they were correct once the signals were).
- **Demo generation is fully config-engine-driven.** `GenConfigEntity` holds every knob
  (seed, geo-cluster prob, jitter, empty/blank-fill rates, geo tier bias, approval-rate
  ranges, payout/revenue clamps, selections, count) with `DEFAULTS` and a transparent
  `GOOD_SAMPLE`. No hardcoded generator constants. Campaigns pick a country →
  in-country area anchors → clustered lat/lng (coherent geohash-3 pockets). Every
  setting is a DemoDataPanel control bound to FSM state.
- **Myrm drives the app.** 40 capabilities including `set-bottom-tab`,
  `set-date-window`, `set-tier-filter`, `toggle-trips`, `set-theme`,
  `generate-demo`, `set-gen-config`, `confirm-source`, `confirm-mapping`,
  `set-llm-backend`, and `recheck-llm-backends`. Config edits dispatch
  through the FSM so the UI reflects them. **Durable onboarding and Myrm memory**
  (localStorage via `PersistedStore`) expires after 24 hours, and the deterministic,
  no-LLM **guided tour** (`Onboarding` + `OnboardingScript`) loads `GOOD_SAMPLE`,
  explains the map/tiers, and walks the tabs. Real file uploads and clear-data remain
  intentionally non-driveable (non-destructive guard).
- **Map & UI.** deck.gl `MapView`/`_GlobeView`; `HeatmapLayer` scale/poison density
  renders in both 2D and 3D; LOD `ScatterplotLayer` nodes; `ArcLayer`; drilldown
  resolves (json-tology typed decode; SPARQL bound on the dimension key) and shows
  per-node CPL/spend/approved-rate/margin, not just record counts. An always-available
  `MapLegend` decodes every visual encoding. Popovers are opaque (theme tokens). Myrm
  panel is recent-top with mood fade + auto-reset.
- **Drilldown discovery populates for loaded data.** `AppShell` runs
  `DrilldownFilterSync` whenever records exist for the current scope, and the left-rail
  Drilldown panel is the intended group/sort/filter control surface. Chrome smoke on a
  clean demo ingest reaches `Index ready`, 966 pockets, 3,403 mapped leads, 3,464
  retained records, 47 available fields, 47 recommended groups, and exact-value filter
  controls. The worker trace shows `RUN_DRILLDOWN` over the all-data scope returning
  `selectedGrouping: ["campaignId"]` and 3,464 retained rows. Persisted graph hydrate
  parses the RDF-star writer output emitted by `TieredGraphStore.serializeHotToNQuads`,
  and worker snapshots expire after 24 hours. Live browser reload still owns the
  persisted-hydrate acceptance re-drive in the browser smoke.
- **Persistence.** `PersistedStore` domain module (get/set/clear + lifecycle),
  `clearAll()`, centralized key registry; every localStorage value is stored in a
  24-hour expiry envelope. Expired, malformed, and unenveloped legacy values are
  removed on read. Worker graph/fold/vector snapshots store metadata with the same
  24-hour expiry and clear themselves when expired or malformed. FSM crash breadcrumbs
  in sessionStorage also carry a 24-hour expiry, and ingest checkpoints plus the
  optional SQLite vector backend are session-scoped rather than browser-persistent.
- **Observability.** Worker logs forward through a single transport, dispatched by level
  (`console.debug/info/warn/error`); per-node pipeline traces sit at `trace` (off by
  default, fully enableable). Ingest failures now surface a real, visible error (a
  critical toast plus an `ingest:error` protocol message) instead of hanging silently;
  every other ingest-path call site is backed by a traced `DecodeEdgeGuardNode`
  trust-boundary guarantee, and only genuine external-I/O boundaries (network calls,
  vector-store connect) keep a try/catch.
- **The app state machine derives, not duplicates.** `variant` is computed centrally
  from `stage.phase` on every FSM transition (no more reachable disagreement between
  the two); reducer exceptions are caught, logged, and surfaced as a toast instead of
  disappearing; stale Drilldown/Evidence results are dropped via a pending-query-id
  guard so repeated navigation to the same pocket is deterministic; `useAppSelector`
  lets a consumer subscribe to a state slice instead of the full tree on every
  dispatch.
- **Theme system is complete.** `iridis` drives the app from direct seed/color
  selection. Myrm's ambient sprite and the graph explorer's canvas/inspector repaint on
  every theme/palette change instead of holding a hardcoded palette.
- **Graph explorer renders at full fidelity.** No node/depth cap; node-type color
  coding is wired to the live palette via `OntologyPalette.resolve`.
- **Drilldown-driven consumers have visual analytics.** `recharts` drives
  `InsightChart.tsx`, `ExperimentsChart.tsx`, `DataGapChart.tsx`,
  `AnomalyChart.tsx`, and `RejectChart.tsx`; each chart uses the same scoped rows
  as the adjacent table or list. Drilldown itself owns the scope, projection
  metadata, grouping, filters, retained-count banner, and grouped metrics table
  that those consumers read from. Chart and row selections in Insights, Rejects,
  Data Gaps, Anomalies, Pockets, and Experiments dispatch `RUN_DRILLDOWN` with a
  pocket, exact pocket-set, or shared filter scope, so the map and drawer consume
  the same selected view. Semantic result-set selections and dataset-wide data-gap
  warnings also write drilldown projections, using exact pocket sets over resolved
  hit pockets or the currently scoped pocket surface. Map pocket clicks, country
  clicks, map stat-rail counters, graph pocket clicks, toast anomaly jumps,
  experiment deep links, and Myrm pocket navigation all write the same drilldown
  state while preserving the active grouping/config. Experiments renders analysis-
  specific views: holdout priority scatter, creative lift bars, and landing before/
  after bars.
- **Myrm is materially stronger.** `MyrmPrompts` is a real class of composable static
  methods with named-variable templates; `LlmCall.structured()` validates its parsed
  shape before trusting it; pending `confirm-source`/`confirm-mapping` confirmations
  are surfaced directly in the prompt so they're reachable via chat; the Reasoning tab
  shows args/observations, not just capability names; `query-graph`,
  `compose-sparql`, `trace-lineage`, and `describe-schema` are the Myrm-only
  analytical tools for scratchpad reasoning over raw records, guarded SPARQL,
  graph lineage, and schema/config introspection. The ReAct prompt directs
  analytical answers toward app-rendered visual surfaces. `show-insight` and
  `show-search` open charted Insights surfaces; `run-experiment` writes an
  `experiments` drilldown projection, runs the experiment, and opens Experiments.
  Deterministic routes open Pockets, Rejects, Data Gaps, Anomalies, or Experiments
  as the question requires. Myrm command navigation and experiment commands receive
  the active drilldown scope/config/grouping and emit scope-preserving drilldown
  events instead of default-reset scopes.
- **LLM backend state is explicit on first render.** The Config tab materializes the
  best runnable backend after probing, so the active switch, open backend row, and
  summary line agree even when the user has never manually selected a provider.
- **Information architecture matches how a user reaches for things.** Demo Data
  generation UX is redesigned; Experiments is a first-class action, not a 7th flat
  bottom tab; the two previously-mismatched vendor-identification pickers
  (Source-Confirm vs. Demo Data) now share one canonical `VendorVocabulary`; an
  all-columns-skipped schema mapping is blocked with inline copy instead of silently
  dropping the file.
- **Accessibility is at parity with the rest of the design system.** Every slider
  app-wide (single- and dual-handle) is labeled to screen readers; the bottom tab bar
  has real ARIA tab semantics; `Button` is `forwardRef`-wrapped; both `<aside>`
  landmarks are labeled; heading structure exists across 10 panels; text inputs show a
  real focus-visible ring.
- **Performance work closes the three audited hotspots.** `useAppState()`'s selector
  split, batched reject-row transport (capped, size-bounded messages instead of one
  `postMessage` per row), a batched `queryByIds` on both vector-store backends
  (replacing per-IRI round-trips), a deleted redundant O(N²) coref scan in
  `ReifyEntitiesNode`, and `postAggregateDelta`'s touched-buckets-only clone.

## Remaining work

### Current finish blockers

- **Browser acceptance smoke.** Partial Chrome smoke on `http://127.0.0.1:5175/`
  verifies demo ingest reaches 3,464 records / 966 pockets, map counters render,
  Drilldown discovery renders 47 fields with exact-value filter controls, Myrm narrates
  ingest/index/anomaly/data-gap events, and the map-overlay path is free of the
  ref-forwarding warning. It also verifies the LLM Config panel shows the effective
  initial backend (`WebLLM`) with the matching switch checked, and Myrm applies a
  black/red direct color theme request. Focused non-layout functional smoke
  (`npx tsx --test tests/unit/browser-functional-smoke.test.ts`) passes 1/1 and covers
  real worker ingest/drilldown, 2D/3D/graph map state, graph expansion and clear
  recovery, Ask semantic command flow, Myrm bottom-tab/table-sort/theme/export
  commands, theme persistence, serializers, and timeline query/playback. Remaining live
  browser acceptance must cover persisted hydrated Drilldown recovery, exact-value menu
  interaction after the UI layout pass, faceted filters, responsive widths, and console
  warnings. The full package test path no longer OOMs on the accumulation suite; the
  current Target 4 evidence uses focused smoke plus targeted regression coverage.
- **Tests TypeScript coverage.** `npm run typecheck:tests` covers `tests/**/*.ts` with
  strict fixture checking, alongside `npm run typecheck` and `npm run typecheck:app`.
- **Runtime hydrate follow-up.** The RDF-star hydrate parser and worker snapshot TTL
  path are code-fixed with focused tests. Live browser acceptance still needs a
  persisted reload re-drive to confirm the left Drilldown panel repopulates from the
  restored graph.
- **Bundle split.** `npm run build` completes without circular-chunk or oversized-chunk
  warnings. Large map, graph, demo-generation, chart, Myrm, drilldown, schema,
  Dagonizer, SQLite/vector, and UI libraries are split into explicit chunks.
- **UI framework remediation.** The active UI findings are in
  [REMEDIATION](./REMEDIATION.md) and the dispatch plan is
  [UI-REMEDIATION-IMPLEMENTATION](./UI-REMEDIATION-IMPLEMENTATION.md). The work is
  substrate-first: shared primitives, tokens, responsive shell, template adoption,
  browser acceptance, and doc reconciliation.
- **Deploy.** Pages assets, SEO assets, workflow files, and
  `scripts/setup-github-pages.sh` exist locally. The target remote is
  `git@github.com:Studnicky/leadography.git`; the live URL is
  `https://studnicky.github.io/leadography/` after the setup script pushes `main`
  and enables Actions-backed Pages.
- **Historical appendices.** Current-state sections are reconciled to this baseline.
  Older wave logs remain as historical record unless superseded by the current-state
  sections.

### Acceptance round

The acceptance-round closure record remains in the audit log. Current code inspection
and tests confirm the closure paths are present in the tree: MapLibre 2D basemap,
AAA destructive foreground token, schema-backed theme registry, semantic hit
coordinates, pocket labels, sorted timeline chart data, graph camera cache, faceted
filters, switch-row multiselects, table sorting, geohash LOD aggregation, pulse
animation, automatic drilldown discovery, explicit LLM backend selection, and
transparent renderer backgrounds.

The product owner's acceptance review opened eleven directives (F-U-1 through
F-U-11, plus the F-U-12 dev-watcher issue found during verification). The records
below describe the closure evidence captured during that pass.

- **F-U-11 — drilldown claims "No records in this pocket" for a pocket whose own
  counters say otherwise (S0, owner-reported) — FIXED, live-confirmed.** Task
  #65 root-caused four compounding causes: an enrichment projection gap
  (`EnrichGeoNode`'s merge-back didn't carry derived geo onto the canonical
  record), two entity types silently dropping their `device` property,
  sentinel geohash buckets needing `OPTIONAL`-bound drill support, and a
  worker absence-filter bug (`!== null` vs. `fromQuads`'s `undefined`). 99/99
  pockets drill. Plus the over-cap honesty half: a
  `RetentionCapBanner` replaces the false "No records" claim whenever the
  retention cap has actually evicted records. Both paths confirmed live.
- **F-U-1 — graph explorer fails to load in real use (S0, functional) — FIXED,
  root-caused and live-confirmed.** The returning-session path (persisted
  IndexedDB, no fresh upload) never posted `embed:complete` after restore,
  stranding `stage.phase` at idle forever; `Hydrate.boot` now posts it and the
  restore path is try/catch-hardened, plus a visible "Loading full graph…"
  overlay for the multi-second decode-bound load. Live pass confirmed: 16k
  loaded records, "Index ready" immediate, graph load and Drilldown discovery recovery.
- **F-U-7 — Insights shows no data in real use (S0 half, functional) + bottom-panel
  IA (S1 half) — FIXED, both halves, live-confirmed.** `BottomPanelLayout.tsx`
  (utility column | table | collapsible chart column) is live across all six
  bottom panels, including a new `InsightChart` for Insights. The data half's
  live regression (every preset returning 0 rows) was traced and closed by task
  #65's F-U-11 investigation (F-U-8's FSM staleness mechanism exonerated; the
  true root cause was F-U-12's dev-watcher state-wipe). Live pass confirmed the
  full path: preset list → real-row results table → rendered chart.
- **F-U-12 — dev-watcher state-wipe masquerading as a data bug — FIXED.** Vite
  was full-page-reloading the app on every `docs/*.md` save (10 reloads in 3
  minutes traced to this session's own docs edits), wiping all in-memory FSM
  state and explaining every agent's "tab closed under me" interruption this
  session. Fixed via `vite.config.ts`'s `server.watch.ignored` excluding
  `docs/`, `tests/`, `.orchestration/`. Zero reverts post-fix.
- **F-U-10 — basemap geometry is broken (S0) — FIXED**, live-verified. Adopted
  worldmonitor.app's `maplibre-gl` + `@deck.gl/mapbox` vector-tile-basemap-plus-
  overlay stack in place of the hand-rendered topojson layer — reverses
  `docs/REMEDIATION.md`'s P1 dependency removal, re-verified against F-RT-1's
  luma.gl version-pinning constraint. The live pass confirmed clean geography
  in both 2D and 3D modes, zero artifacts, attribution control intact.
- **F-U-6 — the map is far too dark in both 2D and 3D; every color must be AAA
  compliant (7:1), not AA — FIXED**, verified with computational proof and
  live-confirmed. `iridis` enforces AAA for every text-bearing role pair in
  both modes (21 assertions × 9 presets × both framings), via a redesigned
  lightness ladder and a new dark/light mirror transform.
  The live pass confirmed map brightness directly in both 2D and 3D — a light
  basemap and a readable dark-navy dark mode, neither reading as near-black.
- **F-U-5 — typography system: Roboto (headers), Source Sans Pro (body/span), a
  matching monospace (code/reports), app-wide — FIXED**, live-verified via
  computed styles (Source Sans 3 body, Roboto `h2`).
- **F-U-3 — Apply/Reset must stack with the Clear button(s) at the left rail's
  bottom — FIXED**, live-verified. Moved into the existing sticky footer
  alongside Clear data, always visible regardless of accordion scroll,
  destructive Clear at rest with its two-step confirm flow intact; dispatch
  behavior byte-identical.
- **F-U-4 — the caption under "Retained records cap" (and equivalent captions) is
  nearly unreadable — FIXED**, live-verified readable. The caption was the
  file's single real contrast violation; fixed at the token level, combined
  with F-U-6's AAA values now clears 7:1. Bonus: F-S-4's jump-link half also
  closed in the same pass.
- **F-U-2 — the theme picker must enable real color selection — FIXED**,
  code-verified. `ColorSeedPicker` provides direct seed/color
  selection with generated hue swatches; custom seeds repaint the app and persist.
  Direct seed/color selection is the current product surface.
- **F-U-8 — every visualization/grouping/data projection follows the same
  lifecycle events as the maps — FIXED**, live-verified. Every async projection
  (drilldown, evidence, insight, ask, timeline, experiment) carries a queryable
  lifecycle status with a staleness guard; a shared `Spinner` primitive covers
  every panel; Myrm narrates every projection's start/ready/error transition
  through one coherent dispatch. The live pass observed the "Loading
  drilldown…" spinner and Myrm narrating in real time ("Running insight…",
  "Insight ready: 2 rows returned", "Drilldown ready — 110 records…").
- **F-U-9 — map colors and the map legend must be theme-reactive, the legend
  hide-able, and the hours/timeline/motion-toggle controls unified in shape,
  style, and layout — FIXED**, live-verified, including the owner's amendment.
  Shared `MapOverlayControl` pill chrome unifies the date-range scrubber, timeline
  trigger, trips toggle, and legend toggle; the basemap and legend tier swatches
  recolor live from the palette; the legend is hide-able with persisted state
  and relocated top-right (below the mode/D-pad cluster) with "Pocket Tiers" /
  "Encodings" tabs per the owner's amendment — confirmed live.
- **Semantic-intention re-audit — COMPLETE.** All three tranches of re-review
  are done across every finding closed in the four original audit rounds and
  the F-LIVE/F-B fixes; every gap the review surfaced is either closed (see
  AUDIT-FINDINGS §12) or explicitly backlogged (see the two new backlog notes
  below).

Everything closed before this acceptance round remains represented in the audit log
and many of the closures are present in code. The current gate is the verified
baseline at the top of this file.

New backlog notes from task #65's pass:

- **`tests/` is not covered by either `tsconfig.json` or `tsconfig.app.json`.**
  Hand-built fixture literals silently miss new required fields when a shared
  type gains one; consider a dedicated `tests` tsconfig project so fixture
  drift surfaces as a typecheck error instead of a runtime test failure.
- **Over-cap retention is accepted behavior, not a bug.** Records beyond the
  retention cap are genuinely not kept, by design; `RetentionCapBanner` (F-U-11)
  makes that honest and visible, and raising the cap is the user's lever.

Gemini Nano Prompt API behavior is locally covered through the installed adapter
dependency; `expectedOutputs` is not part of the app contract.

### Demo & deploy

- **Deploy.** GitHub Pages setup is scripted through
  `scripts/setup-github-pages.sh Studnicky/leadography`; it sets `origin`, pushes
  `main`, and enables Actions-backed Pages for
  `https://studnicky.github.io/leadography/`. `.github/workflows/pages.yml`,
  `base`, `404.html`, `.nojekyll`, favicon assets, manifest, robots, sitemap, and
  OG image assets exist locally.

## Post-contest (deferred — see [FUTURE](./FUTURE.md))

`TieredGraphStore.threeTier`; native vec0 KNN (browser in-memory is the default);
direct platform/postback connectors; XLSX import; live FX; OPFS multi-device sync;
multi-session persistence; behavioral test runners for the remaining ported modules.
