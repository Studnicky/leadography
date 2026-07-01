# Leadography — Remaining Work

> Ticket board for work **not yet done**. Completed work is removed — git history and
> the audit log are the record. Plan set: [PRD](./PRD.md) · [TRD](./TRD.md) ·
> [ARCHITECTURE](./ARCHITECTURE.md) · [AUDIT](./AUDIT.md) (test matrix + architecture
> principles) · [AUDIT-FINDINGS](./AUDIT-FINDINGS.md) (running findings log) ·
> [ONBOARDING-STEPS](./ONBOARDING-STEPS.md) · [FUTURE](./FUTURE.md) (post-contest).

## Current state (delivered & green)

The end-to-end pipeline is correct and the demo produces a believable result.
Build gate: `tsc` node config clean; full unit suite **593/0**; `vite build` clean.
(`typecheck:app` carries 27 pre-existing errors in vendored `iridis/**` — see below.)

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
- **Myrm drives the app.** 29 capabilities including `set-bottom-tab`, `set-daypart`,
  `toggle-trips`, `set-theme`, `generate-demo`, `set-gen-config`. Config edits dispatch
  through the FSM so the UI reflects them. **Persistent onboarding memory** (localStorage
  via `PersistedStore`) + a deterministic, no-LLM **guided tour** (`Onboarding` +
  `OnboardingScript`) that loads `GOOD_SAMPLE`, explains the map/tiers, and walks the
  tabs; first-run vs returning is remembered.
- **Map & UI.** deck.gl `MapView`/`_GlobeView`; `HeatmapLayer` scale/poison density
  renders in both 2D and 3D; LOD `ScatterplotLayer` nodes; `ArcLayer`; drilldown
  resolves (json-tology typed decode; SPARQL bound on the dimension key). Popovers are
  opaque (theme tokens). Myrm panel is recent-top with mood fade + auto-reset.
- **Persistence.** `PersistedStore` domain module (get/set/clear + lifecycle),
  `clearAll()`, centralized key registry; LLM + onboarding stores use it.

## Remaining work

### UX / comprehension (audit backlog — see [AUDIT-FINDINGS](./AUDIT-FINDINGS.md))

The audit matrix flagged surfaces a non-industry user cannot immediately read. Open:

- **Map legend.** No on-screen key for tier colors (scale=green / poison=red /
  watchlist / uncertain), node size (= volume), arcs (= proximity, not flow), heatmap,
  trips, or the cyan drilldown scope. Add a compact always-available legend.
- **Tier & jargon glossary.** Pockets show P/S/U/W with no key; primary surfaces use
  undefined domain terms (CPL/RPL/ROAS, daypart, postback, pocket, geohash, reify,
  sigma/CV, Kalman, holdout). Add inline/hover definitions or Myrm-explains.
- **Pockets/Evidence.** Surface the composite **score** (it is the sort key but not
  shown); map the raw `thresholdCrossed` rule key to a human sentence; show benchmarks.
- **Drilldown.** Add signal metrics per tree node (records-only today); humanize
  camelCase property names; aria-labels on ▲/▼ and expand toggles.
- **Rejects.** Group by reason code with counts; show "N of M" (silent 50-row cap);
  render a readable field summary instead of raw JSON.
- **Anomalies.** Surface the z-score method; make `pocketId` cross-link/fly-to; add an
  investigate/explain action.
- **Experiments.** One-line description per analysis; humanize result columns; keep or
  label prior results (a second run overwrites the first).
- **Labels/units.** Humanize the `sourceEval` knobs (sigma/CV/bucket-ms) and reconcile
  the memory-limit vs record-clamp duplication; add a runtime theme switcher.

### Correctness / cleanup

- **`typecheck:app` — 27 pre-existing errors** in vendored `src/app/theme/iridis/**`
  (case-only duplicate filenames: `Color.ts`/`color.ts`, `Role`/`role`,
  `Runtime`/`runtime`, `Augmentation`/`augmentation`) plus MyrmPanel/MachineProvider.
  Not introduced by the audit work; resolve the casing dupes and the two component types.
- **Reify-stage reject visibility (minor).** Pure reify-stage SHACL/unknown-type rejects
  still go dead-letter-only (not `reject:row`); rare now that records arrive validated.
  Stream them too for full parity.
- **Orphaned components.** Remove `DataControlsPanel.tsx` (unimported) and reconcile
  `LlmSettingsPanel.tsx` vs the MyrmPanel Config tab.
- **Console/logging leveling.** Map the worker log `level` to `console.debug/info/warn/
  error` and gate per-node pipeline traces behind a trace level (they emit at debug
  today); drop the duplicate transport so lines aren't printed twice.
- **Wrapper/try-shim audit.** Remove remaining defensive `try`/`verbNoun` wrappers around
  our own code (`ResilientLlmClient` `tryBackoff`/`tryConsumeToken`/`tryDispatch`,
  `BackendMatrix` `withModel`); keep only genuine external-I/O boundaries.

### Demo & deploy

- **Deploy.** No git remote / GitHub Pages yet — a live URL needs remote + push + Pages
  enable (owner action). `.github/workflows/pages.yml` + `base` + `404.html` +
  `.nojekyll` exist; local build is green.

## Post-contest (deferred — see [FUTURE](./FUTURE.md))

`TieredGraphStore.threeTier`; native vec0 KNN (browser in-memory is the default);
direct platform/postback connectors; XLSX import; live FX; OPFS multi-device sync;
multi-session persistence; behavioral test runners for the remaining ported modules.
