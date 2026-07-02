# Leadography — Audit Findings Log

> Living log for the audit defined in [AUDIT.md](./AUDIT.md). Agents **append**
> findings here as they drive each surface against the dev server. This file is
> the record of what was observed; the matrix and pass/fail criteria live in
> AUDIT.md.
>
> Two kinds of entry: **Static findings** (§2) are already proven from code by the
> enumeration pass — they do not need rediscovery, only confirmation at runtime.
> **Runtime findings** (§3) are appended by the audit-run workflow.

## 1. Append schema

Each finding is one block. Keep them terse and evidence-bearing.

```
### F-<area>-<n> — <one-line title>
- **Surface:** <ID from AUDIT.md, e.g. L-46 / M-03 / B-014 / Y-06 / X-LEGEND>
- **Lens:** <C1 Functionality | C2 Design | C3 Performance | C4 UX | C5 Help/Myrm | C6 Meaning>
- **Severity:** <S0 | S1 | S2 | S3>
- **Verdict:** <CONFIRMED | PLAUSIBLE | PASS-WITH-NOTE>
- **Observed:** <what actually happened when driven; include console/screenshot ref>
- **Expected:** <what a non-industry user should get>
- **Claim impact:** <which CHALLENGE/PRD/TRD claim this helps or hurts>
- **Remediation:** <the smallest change that fixes it>
```

Area codes: `L` left rail · `M` map · `B` bottom tabs · `Y` Myrm · `X` cross-cutting.

## Status legend

`CONFIRMED` reproduced live · `PLAUSIBLE` from code, not yet driven ·
`PASS-WITH-NOTE` works but carries a caveat.

---

## 2. Static findings (from code enumeration — confirm at runtime)

These were established by reading the source during matrix construction. The
runtime pass should reproduce each, then mark CONFIRMED.

### F-X-1 — No onboarding flow or persistent onboarding memory exists
- **Surface:** X-ONBOARD-MEM, X-ONBOARD-DRIVE
- **Lens:** C5 Help/Myrm
- **Severity:** S1
- **Verdict:** PLAUSIBLE
- **Observed:** `grep` across `src/` for `onboard|hasSeen|firstRun|tour|tutorial|welcome` returns zero. All `localStorage` use is confined to LLM provider files (`ApiKeyStore`, `ActiveBackend`, `OllamaModels`). The Myrm greeting fires off a `greetedRef` `useRef` (MyrmPanel) that resets on every page load. Conversation turns persist only in an in-worker RDF graph (`urn:leadography:graph:myrm:session`), lost on reload.
- **Expected:** A persistent (localStorage) flag records onboarding completion; Myrm distinguishes first-run from returning users and proactively drives onboarding.
- **Claim impact:** Directly fails user requirement R6 and undercuts PRD "understands the product in under five minutes."
- **Remediation:** Add an onboarding-state store (localStorage) + a Myrm-driven onboarding script that walks upload/demo → score → map → ask, explaining each tool vs the PRD; suppress only after completion is persisted.

### F-X-2 — No map legend for tier color, node size, arcs, heatmaps, trips, or drilldown scope
- **Surface:** X-LEGEND, M-03, M-04, M-05, M-06, M-08, M-09, M-10
- **Lens:** C4 UX
- **Severity:** S1
- **Verdict:** PLAUSIBLE
- **Observed:** No component renders a color/size key. Tier colors (scale=green, poison=red, watchlist=yellow, uncertain=orange) exist only as palette constants. Node radius encodes `√count` and inferred-vs-confirmed geo is encoded only as opacity — neither is explained. Arcs (proximity) and trips (flow) are visually similar but mean different things.
- **Expected:** An always-available legend decodes every visual encoding.
- **Claim impact:** Fails PRD "read it like a weather map" — a weather map without a key is unreadable to a newcomer.
- **Remediation:** Add a compact map legend (tier colors + meaning, size=volume, arc=proximity, trips=click→lead, cyan=drilldown scope, faint=inferred geo).

### F-X-3 — 11 tools are not driveable by Myrm
- **Surface:** X-MYRM-COVERAGE
- **Lens:** C5 Help/Myrm
- **Severity:** S1
- **Verdict:** PLAUSIBLE
- **Observed:** Coverage matrix (AUDIT.md §6): file upload, demo-gen/Gen&Ingest, schema-confirm, source-confirm, daypart scrubber, trips toggle, theme switcher, tab-navigation (Anomalies/Rejects/Data-Gaps), LLM-backend config, and clear-data have no Myrm capability. Myrm narrates "check the Anomalies tab" but cannot open it.
- **Expected:** Myrm can drive the entire onboarding and demo (R5).
- **Claim impact:** Fails R5; Myrm cannot run the demo it is meant to narrate.
- **Remediation:** Add commands: `set-bottom-tab`, `set-daypart`, `toggle-trips`, `set-theme`, and a sanctioned demo-generation/onboarding driver. Keep the non-destructive guard for real uploads/clear, but let Myrm *prompt* and *highlight* those controls.

### F-Y-1 — "Clear memory" button is ambiguous
- **Surface:** Y-06
- **Lens:** C4 UX
- **Severity:** S2
- **Verdict:** PLAUSIBLE
- **Observed:** Button clears the conversation + worker session graph, not pipeline data, but "memory" reads as "all my data."
- **Expected:** Label disambiguates (e.g. "Clear chat").
- **Claim impact:** Risk of a user wiping context they meant to keep, or fearing data loss.
- **Remediation:** Rename to "Clear chat"; confirm it never touches ingested records.

### F-Y-2 — tune-config does not auto-retune
- **Surface:** Y-CAP-20
- **Lens:** C1 Functionality
- **Severity:** S2
- **Verdict:** PLAUSIBLE
- **Observed:** `tune-config` saves config but does not dispatch RETUNE. If Myrm emits only `tune-config` for "lower the scale threshold and re-score," the data is not re-scored — a silent no-op.
- **Expected:** A tuning change the user asked to apply takes effect.
- **Claim impact:** Myrm appears to act but nothing changes — erodes trust in the assistant.
- **Remediation:** Either auto-chain `retune` after a tuning command, or have Myrm always emit the pair and confirm.

### F-Y-3 — trace-lineage requires an entity IRI users cannot discover
- **Surface:** Y-CAP-11
- **Lens:** C5 Help/Myrm
- **Severity:** S2
- **Verdict:** PLAUSIBLE
- **Observed:** The capability needs an entity IRI; no capability or UI surfaces IRIs for the user to reference.
- **Expected:** The user can reach lineage from a pocket/record they can see.
- **Remediation:** Add IRI discovery (e.g. from a selected pocket/record) or accept a pocket id and resolve internally.

### F-Y-4 — provenance result hard-truncated at 300 chars
- **Surface:** Y-CAP-03
- **Lens:** C1 Functionality
- **Severity:** S3
- **Verdict:** PLAUSIBLE
- **Observed:** `MyrmCapabilityExecutor` slices provenance JSON to 300 chars; multi-source pockets silently lose entries with no truncation marker.
- **Remediation:** Summarize structurally (counts per source) instead of truncating raw JSON.

### F-B-1 — Pocket score is the sort key but is never displayed
- **Surface:** B-005…B-009, B-011
- **Lens:** C6 Meaning
- **Severity:** S2
- **Verdict:** PLAUSIBLE
- **Observed:** Pockets sort by `score` (descending) but neither the row nor EvidenceView shows the score; the user can't see why one pocket outranks another.
- **Remediation:** Surface the composite score (and its tier band) on the row and in evidence.

### F-B-2 — Tier abbreviations P/S/U/W have no legend
- **Surface:** B-001…B-004, B-007
- **Lens:** C4 UX
- **Severity:** S1
- **Verdict:** PLAUSIBLE
- **Observed:** The Pockets summary shows P/S/U/W counts with no key anywhere; tier names (poison/scale/watchlist/uncertain) are domain-specific and never defined on the surface.
- **Remediation:** Spell out tiers with an inline legend + meaning ("Scale = increase spend", "Poison = suppress").

### F-B-3 — "Threshold" evidence field shows a raw rule key
- **Surface:** B-014
- **Lens:** C6 Meaning
- **Severity:** S2
- **Verdict:** PLAUSIBLE
- **Observed:** `thresholdCrossed` renders as an opaque key (e.g. `cpl_floor`) — the actual reason the pocket was flagged, shown unreadably.
- **Remediation:** Map rule keys to a human sentence ("CPL below floor of $X").

### F-B-4 — Insights result heading shows internal preset ID, not the clicked label
- **Surface:** B-038
- **Lens:** C1 Functionality
- **Severity:** S2
- **Verdict:** PLAUSIBLE
- **Observed:** Clicking a preset labeled e.g. "Top Geos by CPL" yields a heading reading the raw preset id (`top-geos-by-cpl`).
- **Remediation:** Render the catalog label, not the id.

### F-B-5 — Drilldown tree shows only record counts, no signal metrics
- **Surface:** B-044…B-048
- **Lens:** C6 Meaning
- **Severity:** S1
- **Verdict:** PLAUSIBLE
- **Observed:** The drilldown tree has only "Group" and "Records" columns — no CPL, spend, approved-rate, or margin. The user sees *how large* a sub-segment is, never *why it matters*.
- **Claim impact:** Undercuts PRD "drilldown table for campaigns, creatives, pages, offers" as an analysis surface.
- **Remediation:** Add the key signal metrics per tree node.

### F-B-6 — Rejects: raw JSON dump + silent 50-row cap + no grouping by reason
- **Surface:** B-059, B-061, B-062
- **Lens:** C4 UX
- **Severity:** S2
- **Verdict:** PLAUSIBLE
- **Observed:** Each reject renders full raw row JSON (developer-facing); only the first 50 render with no "showing 50 of N"; reasons are not aggregated, so a 300-reject `missing_geo` problem is invisible as a pattern.
- **Claim impact:** Memory notes ~40% reject rates — this surface is where "never drop data" becomes legible; currently it isn't.
- **Remediation:** Group by reason code with counts; show "N of M"; render a readable field summary, not raw JSON.

### F-B-7 — Anomalies: detection method invisible, no cross-link, no next step
- **Surface:** B-070, B-075, B-078
- **Lens:** C6 Meaning
- **Severity:** S2
- **Verdict:** PLAUSIBLE
- **Observed:** Z-score method is never surfaced; `pocketId` is shown but not clickable; the panel is read-only with no investigate/act path.
- **Remediation:** Explain the method in one line; make pocketId fly-to/select; add "explain with Myrm".

### F-B-8 — Experiments: undocumented analyses, raw columns, result overwrite
- **Surface:** B-080…B-085, B-088
- **Lens:** C4 UX
- **Severity:** S2
- **Verdict:** PLAUSIBLE
- **Observed:** "Holdout Suggestions", "Creative Correlation", "Landing Page Diff" have no inline explanation; result tables use raw backend field names as headers; running a second experiment silently destroys the first result.
- **Remediation:** One-line description per analysis; humanize columns; keep prior results or label clearly.

### F-L-1 — "Blank fill" lives in Signals but controls the generator; name ambiguous
- **Surface:** L-46
- **Lens:** C4 UX
- **Severity:** S2
- **Verdict:** PLAUSIBLE
- **Observed:** Slider sits inside "Signals & Blank Fill" (a scoring section) but dispatches `GEN_CONFIG_CHANGE` (demo generator); "blank fill" reads ambiguously (fill *with* blanks vs fill-rate *of* blanks); max 90% unexplained.
- **Remediation:** Move to the Demo Data section; rename ("% of optional fields left empty"); state the ceiling.

### F-L-2 — Memory limit duplicates Record-clamp-max via a different event
- **Surface:** L-55, L-56, L-75, L-77
- **Lens:** C1 Functionality
- **Severity:** S2
- **Verdict:** PLAUSIBLE
- **Observed:** "Memory limit" (`SET_CAP`) and `performance.recordClampMax`/`min` (`SET_CONFIG`) both cap retained records via different mechanisms; their interaction is undocumented; "adaptive default" footnote unexplained.
- **Remediation:** Unify into one record-retention control or document the relationship explicitly.

### F-L-3 — Schema-mapping exposes RDF jargon (predicate/IRI/Conf) to operators
- **Surface:** L-15, L-17, L-18, L-19
- **Lens:** C4 UX
- **Severity:** S2
- **Verdict:** PLAUSIBLE
- **Observed:** The unknown-CSV mapping form labels columns "Predicate"/"Conf" and lists raw IRIs (`ldg:clickId`) with no human field names.
- **Remediation:** Show human field labels ("Click ID", "Spend"); hide IRIs behind them; rename "Predicate"→"Maps to", "Conf"→"Confidence".

### F-L-4 — sourceEval knobs are statistician-only jargon with no plain-language help
- **Surface:** L-59…L-66 (Baseline max, Bucket count, Bucket ms, CV threshold, Drift sigma, Min baseline samples, Spike contamination max/slope)
- **Lens:** C4 UX
- **Severity:** S2
- **Verdict:** PLAUSIBLE
- **Observed:** Labels expose "sigma", "CV" (with typo "Cv"), raw "Bucket ms" (300000 not shown as 5 min), "Kalman" concepts. Title-attr help is verbatim schema description, still jargon-heavy.
- **Remediation:** Humanize labels + add plain-language one-liners; show ms as time; fix "Cv"→"CV".

### F-L-5 — Reset re-tunes to defaults with no confirmation
- **Surface:** L-74
- **Lens:** C4 UX
- **Severity:** S3
- **Verdict:** PLAUSIBLE
- **Observed:** Reset wipes all custom tuning + re-scores with no confirm step (unlike Clear data, which confirms).
- **Remediation:** Add a confirm step or an undo.

### F-DEAD-1 — Orphaned components: DataControlsPanel and LlmSettingsPanel
- **Surface:** X-DEADCODE
- **Lens:** C1 Functionality
- **Severity:** S3
- **Verdict:** PLAUSIBLE
- **Observed:** `DataControlsPanel.tsx` is not imported by `LeftPanel` (its Clamp/Exact-clamp/Clear duplicate inline logic; it uniquely has an "Exact clamp" number input the left panel lacks). `LlmSettingsPanel.tsx` is described as "removed/replaced" by the MyrmPanel Config tab yet still exists and, unlike the Config tab, cannot select "No LLM".
- **Remediation:** Remove both, or fold the unique "Exact clamp" input into LeftPanel and delete the rest.

### F-A11Y-1 — Icon-only controls lack accessible labels
- **Surface:** M-15 (timeline ▶/⏸/⏹), B-046/B-053/B-054 (drilldown ▸/▾/▲/▼)
- **Lens:** C2 Design (accessibility)
- **Severity:** S3
- **Verdict:** PLAUSIBLE
- **Observed:** Emoji/icon buttons have no `aria-label`/`title`.
- **Remediation:** Add accessible labels to all icon-only buttons.

### F-THEME-1 — No runtime theme switcher is exposed
- **Surface:** X-THEME
- **Lens:** C2 Design
- **Severity:** S3
- **Verdict:** PLAUSIBLE
- **Observed:** `SET_THEME`/`PALETTE_DERIVED` fire only from `AppRuntime` at init; no user-facing control changes the palette though the engine and Myrm mood recolor support it.
- **Remediation:** Add a theme control (and a Myrm `set-theme` command per F-X-3).

---

## 3. Runtime findings (appended by the audit run)

> Appended by the live audit run against the dev server (`http://localhost:5176/`).
> **Principle (per direction): fix root causes — never suppress errors, warnings,
> or logs.** Every console error/warning below is a real defect to fix, not to
> silence.

### Run context
- Loaded the app cold; generated demo data via **Demo Data → Google Ads + Everflow
  → Gen & Ingest** (10,000 rows/platform, defaults). 5,458 records retained.
- Browser extension disconnected mid-run during the embed phase; the data-surface
  pass (pockets/drilldown/evidence/insights/tabs/Myrm-chat/map-legend) is **not
  yet complete** and resumes when the browser reconnects. Items below are what was
  observed up to that point.

### Positives confirmed live (keep these)
- **Streaming ingest works** — map populates incrementally ("Map ready — N
  records" before completion); no freeze during load.
- **Source auto-detect works** — both files classified at 100% and auto-proceeded.
- **Anomaly detection + toast works** — "41 traffic anomalies detected (24 critical)".
- **Myrm reactive narration works** — live progress + a data-gap nudge during ingest.
- **Structured worker + FSM logging exists** — JSON `{event,message,status,level,time}`
  and "fsm transition empty → ingesting on GENERATE_INGEST". Good triage foundation.
- **No data-path errors during ingest** — the only console `[ERROR]` is the
  DOM-nesting warning (F-RT-1); the pipeline itself logged no failures.

### F-RT-1 — Console error spam: `<button>` nested in `<button>` (validateDOMNesting)
- **Surface:** L-7/L-31/L-47/L-50/L-52/L-58/L-67/L-71 (every accordion section Help icon)
- **Lens:** C1 Functionality / observability
- **Severity:** S2
- **Verdict:** CONFIRMED
- **Observed:** React `validateDOMNesting(...): <button> cannot appear as a descendant of <button>` logged as `[ERROR]` on **every render**. Root: `CollapsibleTrigger` renders a native `<button>` (Radix; `ui/collapsible.tsx:10-18`); `LeftPanel.tsx:247-262` nests a raw `<button>` (the "Explain this section" HelpCircle) inside it. The browser silently hoists the inner button out, breaking both click targets.
- **Expected:** Zero console errors. Valid DOM; both the section toggle and the Help icon click independently.
- **Remediation (fix, don't suppress):** Replace the inner `<button>` with `<span role="button" tabIndex={0}>` (keep `onClick` + `e.stopPropagation()`), or render the trigger `asChild` over a non-button; make the Help control a sibling of the trigger, not a descendant.

### F-RT-2 — Per-record console traces (browser path IS batched; full/graph path is per-row)
- **Surface:** L-53/L-54 (batchSizeMin/Max), ingest scatter
- **Lens:** C3 Performance / observability
- **Severity:** S2 (revised down from S1 after code confirmation)
- **Verdict:** PARTIAL — original "processes one at a time" REFUTED for the browser path; the visible per-record lines are a logging defect (see F-RT-5), not unbatched processing.
- **Observed:** Console emitted per-record node traces (`node start/end score-record … (0ms)`) during the 5,458-record ingest. Code check: the **browser hot path** (`IngestDag.ts:363-373`, `withGraph:false`) passes `reservoir: { capacity: config.batchSize }` to the scatter, and `batchSize` flows correctly `ConfigEntity.ts:94-100` → `StageConfig.ts:50-52` (`clamp(cpu×250, 250, 2000)`) → consumed at `IngestDag` build. So batching **is** applied. The per-record lines come from `PipelineObserver` logging every node at `logger.debug`, surfaced because all worker logs print via `console.log` (F-RT-5). However, the **full/graphio path** (`IngestDag.ts:351-360`, `withGraph:true`, used by tests/full mode) has **no reservoir and no concurrency → sequential per-row**.
- **Expected:** Both ingest paths batch/parallelize; per-node traces do not flood the default console.
- **Remediation:** (1) Give the `withGraph:true` scatter the same `reservoir`/`concurrency` as the browser path so it isn't sequential per-row. (2) Fix the log leveling in F-RT-5 so per-node debug traces are off by default.

### F-RT-3 — Embedding/reify has no progress indicator or ETA; button stuck on "Ingesting…"
- **Surface:** L-4/L-5 (Reifying/Embedding rows), L-30 (Gen & Ingest button)
- **Lens:** C4 UX / C3 Performance
- **Severity:** S2
- **Verdict:** PLAUSIBLE (completion not confirmed before disconnect)
- **Observed:** After the map was ready, the pipeline stayed on "Reifying…/Embedding…" and the button on "Ingesting…" for a long time (>30s for 5,458 records) with **no percentage, bar, or ETA**, and no signal that the map is already usable. Whether the FSM reliably returns to `ready` needs confirmation (possible stuck-state).
- **Expected:** A progress indicator for embed; a clear "map is usable now, search/insights finishing" message; the button returns to its idle label on completion.
- **Remediation:** Surface embed progress (count/total); decouple "map usable" from "search ready"; verify FSM `ingesting → ready` transition. Partly resolved by F-RT-2 (batching speeds it up).

### F-RT-4 — Every worker log printed twice (double transport, not a double worker)
- **Surface:** observability / runtime
- **Lens:** C1 Functionality / observability
- **Severity:** S2
- **Verdict:** CONFIRMED — original "leaked second worker" REFUTED.
- **Observed:** `worker.run "worker module loaded"` and virtually every worker/FSM line appears 2×. Code check: `AppRuntime` is built once via `useRef ??=` (`MachineProvider.tsx:24-25`) and the worker is created in its constructor — **StrictMode-safe, single worker**. The duplication is **double logging**: the worker's `Logger` has BOTH a `ConsoleTransport` (prints to the page console from inside the worker) AND a `FunctionTransport` that posts each record to the main thread, where `AppRuntime.ts:186-188` prints it again via `console.log` (`worker.ts:107-113`).
- **Expected:** Each worker log appears once.
- **Remediation:** Drop one transport — either remove the in-worker `ConsoleTransport` and keep the main-thread forward (preferred, so leveling lives in one place), or stop forwarding. Pair with F-RT-5's level dispatch.

### F-RT-5 — Worker logs all forward via console.log; level not dispatched; node traces at debug with no default threshold
- **Surface:** observability
- **Lens:** C1 Functionality / observability
- **Severity:** S2
- **Verdict:** CONFIRMED
- **Observed:** `PipelineObserver.ts:58-73` emits `node-start`/`node-end` at `logger.debug` (per node, per record). The worker `Logger` is created with `level:'debug'` and a `ConsoleTransport` at `'debug'` plus a `FunctionTransport` (`worker.ts:107-113`) — so full trace is always on and unthresholded. On the main thread `AppRuntime.ts:186-188` does `console.log('[worker]', msg.level, msg.line)` for **every** record regardless of level — no dispatch to `console.debug/info/warn/error`. Result: 380+ messages for one load+ingest.
- **Expected (per direction — level, don't delete):** Dispatch `msg.level` to the matching `console.*` method; default the forwarded/console threshold to info so per-node `debug` traces are off by default but **fully enableable** ("full trace"); keep FSM/worker lifecycle logs at info.
- **Remediation:** `AppRuntime.ts:188` → `(({debug:console.debug,info:console.info,warn:console.warn,error:console.error})[msg.level] ?? console.log)('[worker]', msg.line)`; add a configurable level threshold; consider moving per-node observer logs to a `trace` level. Fixing this + F-RT-4 (drop one transport) removes the flood without deleting any log.

### F-RT-6 — Demo platform multiselect: dropdown closes per pick; popover text overlaps controls behind it
- **Surface:** L-22
- **Lens:** C2 Design / C4 UX
- **Severity:** S3
- **Verdict:** CONFIRMED
- **Observed:** The "Select platforms…" dropdown closes after each selection (must reopen per platform); the open popover's option text visibly overlaps the sliders/rows behind it (z-index / background-opacity defect).
- **Remediation:** Keep the multiselect open across selections; give the popover an opaque background and correct z-index.

### F-RT-7 — Record-retention cap (10,000) contradicts "Adaptive default: 135,072"
- **Surface:** L-9, L-75, L-77 (and F-L-2)
- **Lens:** C4 UX
- **Severity:** S2
- **Verdict:** CONFIRMED
- **Observed:** A 10,000 × 2-platform generation retained only **5,458 / 10,000**; the Memory Limit cap shows 10,000 while the footnote reads "Adaptive default: 135,072 records." Two different numbers, no explanation of which governs or why only 5,458 survived.
- **Remediation:** Reconcile the cap and the adaptive default into one clearly-labeled control (confirms F-L-2).

### F-RT-8 — Everflow "click_fact" label — NOT A BUG (correct by design)
- **Surface:** L-12 (source detection)
- **Lens:** C6 Meaning
- **Severity:** —
- **Verdict:** REFUTED
- **Observed/explained:** `everflow_conversions_export` interleaves two row kinds by design (`Everflow.ts:186-295`): click rows with an empty `Conversion Date` and conversion rows with one. The adapter (`everflow/adapter.ts:151-153`) routes empty→`click_fact`, populated→`postback_fact` — correct. The single "(click_fact)" label on the detection chip reflects the file's detected shape, while rows still split correctly at ingest.
- **Note:** Minor UX nit only — the detection chip shows one record type for a multi-type file. Optional: label such files "mixed (click + postback)". Not a data defect.

### F-RT-9 — Reify drops ~2,822 records (≈half) and they DO NOT appear in the Rejects tab (never-drop-data broken)
- **Surface:** B-056…B-062 (Rejects tab), reify stage, R3/data-integrity
- **Lens:** C6 Meaning / C1 Functionality
- **Severity:** S0 (Blocker — violates the core "never-drop-data" guarantee and corrupts scoring)
- **Verdict:** CONFIRMED (mechanism investigation in flight)
- **Observed:** Worker logs: `reify-stage.complete … rejectCount=2822` (and a prior `rejectCount=0` pass). Yet the Rejects tab reads **"REJECTED 0 — No rejected rows."** Ingest-stage `reject-terminal` reported 0 rejects; reify then silently dropped ~2,822 of ~5,458 records, and the dead-letter/Rejects surface never captured them.
- **Why it matters:** (1) Directly breaks the PRD/design "never-drop-data" principle and the "explain-bad-data" capability. (2) The dropped data plus geohash fragmentation is almost certainly why scoring is degenerate (F-RT-10): half the records vanish, the rest fragment into 3-lead pockets → all poison. (3) A judge auditing data integrity sees "0 rejects" while half the data is gone — a credibility risk.
- **Expected:** Reify rejects are captured in the dead-letter graph with reasons and surfaced in the Rejects tab; or, if the rejects are spurious, reification accepts the records.
- **ROOT CAUSE (verified live via the dead-letter graph).** Two independent defects:
  - **(a) Why the data is rejected — empty-string vs null.** Every reject is a `click` entity failing `toQuads` (ReifyStage.ts:238-253). The live reason: `Invalid urn:leadography:entity:click: /accountId, /adId, /adsetId, /landingPageUrl, /userAgent: must match at least one schema`. Those fields are defined `anyOf: [{$ref: <primitive>}, {type: 'null'}]` (ClickEntity.ts:34-69) — they accept the typed primitive **or null**, but **not empty string**. The Everflow affiliate-click rows carry **`""`** for these ad-platform fields (affiliate clicks have no adId/adsetId/accountId/landingPageUrl/userAgent), which matches neither branch → rejected. (≈all Everflow clicks fail; that pass logged 2,822 rejects.)
  - **(b) Why it's invisible — reify rejects never streamed.** `state.rejects` (the Rejects tab) is appended only by `reject:row` messages (AppMachine.ts:423), which the worker posts only for **load-stage** rejects (worker.ts:661). Reify rejects are written to the dead-letter graph (worker.ts:703, `RejectsGraph.write`) but **no `reject:row` is posted**, so the tab shows 0. (Myrm's `explain-bad-data` *can* read them — but caps the entry list, so even Myrm under-reports the 2,822.)
- **STATUS: FIXED & VERIFIED LIVE — normalization at the INGESTION trust boundary (not reify).**
  - **Root cause:** `toQuads` validates every declared property incl. absent ones; an absent `anyOf:[primitive,null]` field matches neither branch → "must match at least one schema" → drop. Affiliate clicks legitimately omit ad-platform fields.
  - **Final fix (at the decode seam, `DecodeEdgeGuardNode`), deterministic + non-throwing:**
    1. `JunkNull.apply(record)` — junk strings (`""`/`null`/`undefined`/`n/a`/`na`/`none`/`-`) → null (`src/entities/JunkNull.ts`).
    2. `EntityDefaults.fill(schema, record)` — absent **optional** schema props → null; absent **required** stay absent (`src/ontology/EntityDefaults.ts`).
    3. `LeadographyRegistry.validate(schema, record)` — **non-throwing**; `.ok` false → push a load-stage `RejectCapture` and route `rejected` (dead-letter capture, never silently dropped). No try/catch.
  - **Reify is now a clean projection:** `tryToQuads`/`tryForRecord` wrappers **deleted**; reify calls `LeadographyRegistry.toQuads(...)` and `services.iriMint.forRecord(...)` **directly** (records arrive guaranteed-valid). Shared `EntitySchemaByType` map (no duplication). Honors AUDIT.md §2a (no try-shims, validate at source).
  - **Verification (live, clean run):** reify **`rejects=0`** (was 2822) AND **decode `state.rejects=0`** (no over-rejection of the demo); recordCount healthy/retained. `npm run typecheck` clean; `npm test` 512 pass / 5 pre-existing gen-config-fsm fails; `rejects-graph-e2e` updated to exercise the decode-seam validate path (3/3).
  - **Kept from Wave 1:** `enableDefaults: true` + `default: null` on entity optionals (ClickEntity, CampaignEntity, LeadEntity, PostbackEntity, SpendEntity, QualityEntity). The `JunkToNull` band-aid and the dead json-tology Transform registration (+ its `as` casts) were removed.
  - **Note:** the dead-letter graph is **IndexedDB-persisted across reloads** (so `explain-bad-data` accumulates and is capped at 200 — use the per-run reify console log for per-run counts). Clearing is addressed by the persistence module (F-RT-13).

### F-RT-15 — IRI-minting collisions merge distinct records (data loss) — CRITICAL
- **Surface:** `src/graph/IriMint.ts` `forRecord`, ReifyStage; data integrity
- **Lens:** C6 Meaning / C1 Functionality
- **Severity:** S0 (Blocker — silent data loss in the "truth layer")
- **Verdict:** CONFIRMED (root cause of the json-tology decode throw)
- **Observed:** `IriMint.forRecord` mints the record IRI as `hash(requiredFields)` only. For `click_fact` the required fields are just `{recordType, occurredAt}` (SourceBlock requires `recordType`, TemporalBlock requires `occurredAt`; blocks.ts:152,191) — so **every click sharing a timestamp collides into one subject IRI**. Their quads merge; one subject ends up with arrays of scalar values (`geohash=["000","cge","6yn"]`), which is why `LeadographyRegistry.fromQuads` throws (`anyOf[string,null]` gets an array). Distinct records are silently merged/lost in the graph — undermining every downstream count, pocket, and score.
- **Current masking (must be replaced):** the drilldown decode now catches `InstantiationError` and **skips** collided IRIs (worker.ts ~1147) — this hides the collision and drops data (violates never-drop-data + the no-try-shim rule).
- **Root-cause fix:** mint IRIs that are **unique per source record** — incorporate the row locator (`sourceFileId` + `sourceRowNumber`, which SourceBlock documents as uniquely locating the raw row) into the IRI hash. Deterministic (stable across resume) AND collision-free. Then `fromQuads` never throws and the catch-skip is removed. CAVEAT: preserve the identity/coref design — logical duplicates are linked via vector coref + `owl:sameAs`, NOT by IRI equality; verify nothing dedups by IRI-equality before changing (if it does, route that dedup through coref).

### F-RT-9b — RESOLVED: validation rejects now surface in the Rejects tab
- **Status:** RESOLVED by the ingestion re-architecture (F-RT-9 / #13). Validation moved to the decode trust boundary: `DecodeEdgeGuardNode` and `ValidatePostEnrichNode` push rejects to `state.rejects`; `runIngest` collects them (runIngest.ts:192-193) and returns them; the worker streams each via `reject:row` (worker.ts:684-693) → `AppMachine` appends to `state.rejects` (AppMachine.ts:424) → the Rejects tab renders them with reason + stage. Rejects are also persisted to the dead-letter graph.
- **Minor residual:** pure reify-stage SHACL/unknown-type rejects (worker.ts:734) still go dead-letter-only (not `reject:row`), but reify rarely rejects now that records arrive clean/validated. Low priority; captured + queryable via explain-bad-data.

### F-RT-9b-OLD — Reify rejects not surfaced in the Rejects tab (superseded above)
- **Surface:** B-056…B-062 (Rejects tab)
- **Lens:** C6 Meaning / observability
- **Severity:** S1
- **Verdict:** OPEN
- **Observed:** `state.rejects` (Rejects tab) is fed only by load-stage `reject:row` messages (AppMachine.ts:423, worker.ts:661). Reify-stage rejects go to the dead-letter graph (worker.ts:703) but are never posted as `reject:row`, so the tab can't show them.
- **Remediation:** Stream reify-stage rejects as `reject:row` (or have the Rejects tab query the dead-letter graph), and remove/paginate the `explain-bad-data` 200-entry cap so totals are accurate. Required so any residual reify reject (F-RT-9 caveat) is visible — never-drop-data must be *visible*, not just captured.

### F-RT-10 — Default demo scores all-poison: 1039 poison / 0 scale / 1 uncertain / 0 watchlist
- **Surface:** B-001…B-009 (Pockets), scoring, R2 (≥3 non-obvious findings)
- **Lens:** C6 Meaning
- **Severity:** S1
- **Verdict:** CONFIRMED
- **Observed:** After Gen & Ingest (Everflow + Google Ads, 10k×2), the Pockets summary read **P 1039 · S 0 · U 1 · W 0**. Every pocket row showed "3 leads" over a raw geohash cell. The map is essentially all-poison; there are **no scale pockets** and no watchlist.
- **Why it matters:** The PRD promises the tool "makes hidden **scale** visible" and that a judge "surfaces at least three non-obvious findings." The default demo surfaces zero scale pockets and only degenerate, tiny-sample poison cells — the headline value proposition does not demonstrate. Compounded by F-RT-9 (half the data dropped) and pocket fragmentation (3-lead cells never clear the sample threshold → default to poison).
- **Expected:** The default demo yields a believable mix of scale/watchlist/poison pockets with meaningful sample sizes, so the "find hidden scale" and "≥3 findings" claims are demonstrable out of the box.
- **Remediation:** (a) Fix F-RT-9 so data isn't dropped; (b) coarsen pocket bucketing (or aggregate the 3-lead cells) so pockets reach the sample threshold; (c) tune the demo generator + tier thresholds so scale pockets actually appear. Confirms the "pocket fragmentation from row breakdowns" memory note.

### F-RT-10 — STATUS: structural fixes landed + verified, but all-poison PERSISTS (needs scoring-math iteration)
- **Done & verified live:** platform/region/offerId removed from the fold key (now display/drilldown facets on `GeoSegmentMetrics`); pockets are **cross-platform** (`everflow, google · 22` — spend + postbacks share a bucket); **daypart varies** (22/16/0/23/4/21, no longer all-0 — EnrichGeoNode backward-path timezone fix); geohash coarsened 4→3; cold-start→uncertain guard added. `npm run typecheck` clean; tests = 5 pre-existing fails only.
- **NOT achieved:** tier distribution is still **`P 1081 · S 0 · U 0 · W 0`** — all poison, zero scale/watchlist, and the cold-start `uncertain` never fires (`U 0`). Cross-platform buckets exist but still score below `poisonFloor`.
- **Remaining root cause (hypotheses to verify next):** (a) monetization/ROAS may still not compute — revenue from Everflow postbacks may not be summing into the same geo cell as Google spend (geo cells differ even at geohash-3), or revenue field not aggregated; (b) the composite may not reach `scaleFloor 0.75` / `watchFloor 0.5` with realistic data — thresholds likely need calibration to the score distribution; (c) the generator may not produce genuinely profitable geo segments; (d) cold-start guard condition (`totalCount < minBaselineSamples(5) AND <2 non-null signals`) never triggers because geohash-3 buckets exceed 5 records. Next: inspect actual per-pocket signal values + composite scores for a cross-platform bucket, confirm whether monetization computes, and calibrate thresholds/generator. (Tracked task #9 — reopened for the math/calibration pass.)

### F-RT-11 — Drilldown never resolves ("Loading drilldown…" indefinitely)
- **Surface:** B-041…B-055 (Drilldown), M-05 (pocket click)
- **Lens:** C1 Functionality
- **Severity:** S1
- **Verdict:** CONFIRMED (live), root-cause pending
- **Observed:** Clicking a pocket switches to the Drilldown tab and shows "Loading drilldown…" that **never resolves** — tested both during embedding (worker busy) and after "Index ready" (worker free); both stuck. The panel's loading state means `drilldownPocketId !== selectedPocketId`, i.e. the RUN_DRILLDOWN result never returns.
- **Why it matters:** Drilldown is a core PRD output ("drilldown table for campaigns, creatives, pages, offers") and the primary action from a pocket click. If it never resolves, the main investigation path is broken in the demo.
- **Expected:** Clicking a pocket returns a grouped drilldown tree within a second or two.
- **Remediation:** Trace RUN_DRILLDOWN → worker `drilldown` query → response → `drilldownTree`/`drilldownPocketId` state update. Confirm the query is dispatched and the response updates `drilldownPocketId`. (Candidate: query dropped if issued while worker is mid-embed, and/or a pocketId mismatch. Needs a dedicated trace.)

### F-RT-11 — Drilldown: HANG FIXED (verified); NEW sub-issue: query returns empty for populated pockets
- **Surface:** B-041…B-055 (Drilldown), worker drilldown query
- **Lens:** C1 Functionality
- **Verdict:** hang CONFIRMED-FIXED; empty-results OPEN
- **Hang fix (done, verified live):** clicking a pocket now **resolves** (`drilldownPocketId === selectedPocketId`) — no infinite "Loading drilldown…". Two layered causes were addressed: (1) Comunica hangs when a FILTER on an OPTIONAL-bound var precedes the OPTIONAL — fixed in `SparqlBuilder.serializeWhereBody` (emit OPTIONAL before FILTER); (2) the **real** hang was the query shape — `geohash`/`platform` bound unbound (matched every record) + 11 OPTIONAL left-joins + dimension filters last = Comunica join explosion. Fixed in `DrilldownQuery.build`: bind the dimension key as **required** triples (geohash as a bound literal; concrete country/device/localHour as required variable+filter; sentinels stay optional). Removed the hang-masking `try/catch` in `worker.ts drilldownFromGraph` (no-try). Typecheck clean; drilldown-e2e green.
- **NEW sub-issue (OPEN):** the resolved query returns **0 records** even for pockets with 6–129 records (null tree → "No records in this pocket."). Verified across multiple pockets (US/19/mobile/9rb count 6; ZZ/0/000/mobile count 129 — both empty). Likely a **value-type mismatch** in the required-triple dimension matching: `localHour`/daypart compared via `filterStrEq(localHour,"19")` (string) may not match an integer RDF literal `19`; and/or `geohash` stored value/precision differs from the fold key's geohash-3. Needs a focused correctness pass: confirm which predicates are actually stored on reified records and align literal types (string vs integer) between the fold key and the stored triples.
- **Remediation:** align the drilldown filter/bound-literal datatypes with the reified record's stored literal datatypes (or normalize both to string at ingest); verify geohash is stored at the same precision the fold key uses. Re-verify a populated tree renders.

### F-RT-12 — "Ingesting…" button persists after "Index ready" — FIXED
- **STATUS: FIXED & verified.** `EMBED_COMPLETE` (AppMachine.ts) now sets `variant: 'ready'` when it was `ingesting` (the aggregate handler only transitioned `empty→ready`). Verified live: after embed, `variant`→`ready` and the Gen & Ingest button resets. Embed progress is shown as "Embedding — N/M vectors".

### F-RT-12-OLD — "Ingesting…" button label persists after "Index ready"
- **Surface:** L-30 (Gen & Ingest button)
- **Lens:** C1 Functionality / C4 UX
- **Severity:** S2
- **Verdict:** CONFIRMED
- **Observed:** After the pipeline shows "Index ready — ask and insights enabled", the Gen & Ingest button still reads **"Ingesting…"** (it only resets on page reload). The FSM/button state does not return to idle when the post-ingest stages (reify/embed) finish.
- **Note:** Corrects part of F-RT-3 — embed progress *is* shown ("Embedding — N / M vectors"); the real defect is the button never returns to its idle label after completion.
- **Remediation:** Transition the demo-ingest state back to idle (reset the button label) when reify+embed complete / "index ready" fires.

### F-RT-13 — Persisted state lacks idiomatic clearable domain modules + lifecycle
- **Surface:** persistence (localStorage stores + IndexedDB), L-78/L-80 (Clear data)
- **Lens:** C1 Functionality / architecture
- **Severity:** S2
- **Verdict:** CONFIRMED
- **Observed:** `ApiKeyStore`, `ActiveBackend`, `OllamaModels` expose `load`/`save` but **no `clear()`** (each hard-codes its own `STORAGE_KEY`). IndexedDB state (graph incl. dead-letter, vec, fold, keyword) is cleared by `WorkerPersistence.clear()` — wired to `CLEAR` (worker.ts:1275) — but a page **reload re-hydrates** it (worker.ts:1668), so the dead-letter accumulates across reloads and `explain-bad-data` shows stale rejects. There is no single "reset all persisted state" path and no lifecycle events on set/clear.
- **Expected (per direction):** Clean idiomatic domain-class modules for persisted state with `get`/`set`/`clear`-by-key and lifecycle events/triggers; localStorage stores expose `clear()`; one reset path clears localStorage + IndexedDB together.
- **Remediation:** Introduce a reusable persisted-store domain module (typed key, `get`/`set`/`clear`, emits change/clear lifecycle events). Refactor the three LLM stores onto it (add `clear()`). Add a unified reset that clears all localStorage keys + triggers `WorkerPersistence.clear`. This also provides the home for the R6 onboarding-completion flag (F-X-1).

### F-RT-14 — try/catch shim-wrappers around our own code (wrong architecture)
- **Surface:** ReifyStage.ts + ingest/score core; cross-cutting
- **Lens:** C1 Functionality / architecture
- **Severity:** S2
- **Verdict:** CONFIRMED
- **Observed:** `ReifyStage.ts` wraps our own deterministic calls in `verbNoun` try-shims — `tryToQuads` (line ~107, try/catch around `LeadographyRegistry.toQuads`) and `tryForRecord` (line ~90, try/catch around `iriMint.forRecord`) — to convert "possible failure" into reject branches. This signals a missing upstream guarantee: records reach reify unvalidated, so projection is wrapped defensively. Other shim/wrapper smells to review at source: `ResilientLlmClient` `tryBackoff`/`tryConsumeToken`/`tryDispatch` (verbNoun), `BackendMatrix` `withModel` (with-shim), and the broad `} catch` usage across `src/orchestration` + `src/nodes`.
- **Principle (per direction):** if a downstream call on our own data can fail, the design is wrong — guarantee validity at the source (ingestion validates deterministically via non-throwing `validate()`), then call `toQuads`/`forRecord` DIRECTLY with no try/catch and no wrappers. See AUDIT.md §2a.
- **Remediation:** Move validation to the ingestion trust boundary (non-throwing `validate()` → accept/reject branch); delete `tryToQuads`/`tryForRecord` and call json-tology directly in reify. Audit the remaining try/catch: keep only genuine external-I/O boundaries (parsing untrusted bytes, storage access) where the runtime — not our contract — can throw; replace defensive wrappers around our own code with upstream guarantees. (Tracked with the ingestion-normalization work, task #8.)

### F-X-1 — CONFIRMED: no onboarding persistence
- localStorage was **empty** at cold load, mid-ingest, and after ingest (only LLM
  provider keys would ever appear, and none were set). Confirms the static finding:
  no onboarding/first-run/seen flag persists. See [ONBOARDING-STEPS.md](./ONBOARDING-STEPS.md)
  for the full step-log and the R5 capabilities Myrm needs to drive it.

---

## 4. Remediation backlog

### Fixed & verified this pass (see git history on `feature/pipeline-integrity-audit`)

- **F-RT-9 / F-RT-15** — never-drop-data at ingestion; IRI-collision (records no longer
  merge). Decode-boundary `validate()` → DLQ; unique per-row IRIs.
- **F-RT-10** — all-poison → real tier mix (spend attribution + `platformTruth` null-fix
  + Google `saleValue` decode; `BucketScore.derive` unifies ingest/re-tune).
- **F-RT-11** — drilldown resolves (Comunica FILTER/OPTIONAL order + dimension-key bound
  as required triples + json-tology typed decode).
- **F-RT-12** — stuck "ingesting" FSM (`EMBED_COMPLETE` → `ready`).
- **F-RT-13** — clearable `PersistedStore` domain module + lifecycle.
- **F-RT-6** — MultiSelect/popover background (missing Tailwind v4 theme tokens).
- **Heatmap** — renders in 2D + 3D (`HeatmapLayer`, replacing the broken BitmapLayer).
- **F-X-1** — persistent onboarding memory + Myrm-driven guided tour (R6).
- **F-X-3** — Myrm now drives tabs/daypart/trips/theme/demo (R5); real uploads/clear stay
  non-driveable by design.
- **F-B-4 (partial), F-L-1** — generation is fully config-engine-driven; blank-fill and
  all knobs are proper config settings surfaced in the UI.
- **F-RT-9b** — validation rejects surface in the Rejects tab.
- Myrm panel recent-top + mood fade/auto-reset.
- **F-DEAD-1** — orphaned `DataControlsPanel`/`LlmSettingsPanel` removed; the unique
  "Exact clamp" number input folded into the LeftPanel retained-records-cap section.
- **F-THEME-1** — runtime theme switcher (mode toggle + palette seed swatches) in the
  LeftPanel footer dispatches `SET_THEME`.
- **F-L-5** — Tuning Reset gated behind a confirm step (reuses the Clear-data pattern).
- **F-Y-1** — Myrm "Clear memory" → "Clear chat" (conversation-only, never touches data).
- **F-Y-2** — `tune-config` auto-chains `RETUNE` so a scoring change re-scores.
- **F-Y-3** — `trace-lineage` accepts a `pocketId` and resolves the entity IRI from the
  pocket's `sampleIris[0]`, reachable from a surface the user can see.
- **F-Y-4** — provenance summarized structurally (tier/confidence/sample size + per-source
  counts) instead of raw 300-char JSON truncation.

### Open (ranked)

1. **Map legend + tier/jargon glossary** (F-X-2, F-B-2, F-L-4, F-L-3) — highest
   comprehension impact for a non-industry judge.
2. **Pockets/Evidence** — show composite score (F-B-1); humanize `thresholdCrossed`
   (F-B-3).
3. **Drilldown signal metrics + humanized property names + a11y** (F-B-5, F-A11Y-1).
4. **Rejects** — group by reason, "N of M", readable rows (F-B-6).
5. **Anomalies** — surface method + cross-link + action (F-B-7).
6. **Experiments** — describe analyses, humanize columns, keep results (F-B-8).
7. **Console/logging leveling** (F-RT-5) + drop duplicate transport (F-RT-4) + gate
   per-node traces (F-RT-2).
8. **try/verbNoun shim removal** (F-RT-14) — remaining defensive wrappers.
9. **memory-limit vs record-clamp** reconcile (F-L-2, F-RT-7).

Tracked in [STATUS.md](./STATUS.md) "Remaining work".
