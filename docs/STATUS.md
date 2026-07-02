# Leadography — Remaining Work

> Ticket board for work **not yet done**. Completed work is removed — git history and
> the audit log are the record. Plan set: [PRD](./PRD.md) · [TRD](./TRD.md) ·
> [ARCHITECTURE](./ARCHITECTURE.md) · [AUDIT](./AUDIT.md) (test matrix + architecture
> principles) · [AUDIT-FINDINGS](./AUDIT-FINDINGS.md) (running findings log) ·
> [ONBOARDING-STEPS](./ONBOARDING-STEPS.md) · [FUTURE](./FUTURE.md) (post-contest).

## Current state (delivered & green)

The end-to-end pipeline is correct and the demo produces a believable result. A design/
information-architecture audit is in progress (see [AUDIT.md](./AUDIT.md) for the
current charter and [AUDIT-FINDINGS](./AUDIT-FINDINGS.md) §4 for the ranked backlog —
several items closed this session, several remain open).
Build gate: `tsc` node config clean; `tsc` app config clean; `npx litany lint` clean;
full unit suite **684/0**; `vite build` clean.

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
- **Myrm drives the app.** 34 capabilities including `set-bottom-tab`, `set-daypart`,
  `toggle-trips`, `set-theme`, `generate-demo`, `set-gen-config`, `confirm-source`,
  `confirm-mapping`, `set-llm-backend`, `recheck-llm-backends`. Config edits dispatch
  through the FSM so the UI reflects them. **Persistent onboarding memory** (localStorage
  via `PersistedStore`) + a deterministic, no-LLM **guided tour** (`Onboarding` +
  `OnboardingScript`) that loads `GOOD_SAMPLE`, explains the map/tiers, and walks the
  tabs; first-run vs returning is remembered. Real file uploads and clear-data remain
  intentionally non-driveable (non-destructive guard).
- **Map & UI.** deck.gl `MapView`/`_GlobeView`; `HeatmapLayer` scale/poison density
  renders in both 2D and 3D; LOD `ScatterplotLayer` nodes; `ArcLayer`; drilldown
  resolves (json-tology typed decode; SPARQL bound on the dimension key) and shows
  per-node CPL/spend/approved-rate/margin, not just record counts. An always-available
  `MapLegend` decodes every visual encoding. Popovers are opaque (theme tokens). Myrm
  panel is recent-top with mood fade + auto-reset.
- **Persistence.** `PersistedStore` domain module (get/set/clear + lifecycle),
  `clearAll()`, centralized key registry; LLM + onboarding stores use it.
- **Observability.** Worker logs forward through a single transport, dispatched by level
  (`console.debug/info/warn/error`); per-node pipeline traces sit at `trace` (off by
  default, fully enableable). No remaining defensive try/catch shims around our own
  deterministic code — every ingest-path call site is backed by a traced
  `DecodeEdgeGuardNode` trust-boundary guarantee; only genuine external-I/O boundaries
  (network calls, vector-store connect) keep a try/catch.

## Remaining work

### Design / IA audit backlog (see [AUDIT-FINDINGS](./AUDIT-FINDINGS.md) §4 for full detail)

- **F-RT-1b — graph-mode hover crash, needs a decision.** A direct regression from this
  session's luma.gl-version-conflict fix: cosmos.gl's compiled code assumes internals
  that changed between luma.gl 9.2.6 and 9.3.5, so hover/pick hit-testing throws on every
  mouse-move over the graph canvas. Blocks further graph-explorer work until decided.
- **F-S-1 — Demo Data generation UX.** No one-click path to sample data in the self-serve
  UI (the curated `GOOD_SAMPLE` config exists but isn't wired to a button); 17
  undifferentiated knobs at once; visually indistinguishable from the real-upload flow.
- **F-S-2 — Experiments placement.** Still a 7th equal-weight bottom tab; should be
  first-class given it's the app's one action-producing (not just readout) surface.
- **F-S-3, F-S-5 — left-rail shape.** Blank Fill split across two non-adjacent
  accordions; the rail itself is 12 flat, identically-weighted stacked sections with no
  tiering by importance. F-S-4's Retention-Cap-bounds half (cap slider bounds live in a
  separate collapsed accordion) folds in here too.
- **F-X-5, F-X-6, F-X-7 — framework-adherence sweep.** Raw `<button>`/`<select>`/
  `<input>` bypassing the shared component library in ~15 remaining locations (several
  were fixed as a side effect of the Config-tab and theme-picker rebuilds this session —
  re-verify what's left before starting).
- **F-X-8, F-X-9 — hardcoded colors.** `GraphInspector.tsx`/`GraphExplorer.tsx` use raw
  hex instead of design tokens and never repaint on theme change; the graph canvas
  clear-color is a literal, not read from the active palette.
- **F-X-11 — jargon residuals.** 7 specific gaps the prior humanization pass missed
  (raw signal keys in Data Gaps, bare Myrm capability names in the Reasoning tab, a few
  unwrapped `Glossary` terms) — cheap, existing infrastructure just needs reusing.
- **F-RT-2 — Gemini Nano `expectedOutputs`.** Documented only per explicit user decision;
  the adapter's source lives outside this repo.

### Demo & deploy

- **Deploy.** No git remote / GitHub Pages yet — a live URL needs remote + push + Pages
  enable (owner action). `.github/workflows/pages.yml` + `base` + `404.html` +
  `.nojekyll` exist; local build is green.

## Post-contest (deferred — see [FUTURE](./FUTURE.md))

`TieredGraphStore.threeTier`; native vec0 KNN (browser in-memory is the default);
direct platform/postback connectors; XLSX import; live FX; OPFS multi-device sync;
multi-session persistence; behavioral test runners for the remaining ported modules.
