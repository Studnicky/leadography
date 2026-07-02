# Leadography — Audit Findings Log

> Living log for the design/IA audit defined in [AUDIT.md](./AUDIT.md). Agents
> **append** findings here as they drive/inspect each surface. This file is the
> record of what was observed; the criteria and pass/fail lenses live in
> AUDIT.md. The prior functional/comprehension audit's findings are closed and
> preserved in git history (`git log -- docs/AUDIT-FINDINGS.md`), not here.

## 1. Append schema

Each finding is one block. Keep them terse and evidence-bearing.

```
### F-<area>-<n> — <one-line title>
- **Surface:** <component/panel name, plus an L-*/M-*/B-*/Y-* ID if one applies>
- **Lens:** <V1 Visual integrity | V2 Framework adherence | V3 Component quality | V4 Theme system | V5 Information architecture | V6 Jargon>
- **Severity:** <S0 | S1 | S2 | S3>
- **Verdict:** <CONFIRMED | PLAUSIBLE | PASS-WITH-NOTE>
- **Observed:** <what actually happened when inspected; include computed-style/screenshot/code ref>
- **Expected:** <what the design-system bar / IA logic should produce>
- **Remediation:** <the smallest change that fixes it>
```

Area codes: `L` left rail · `M` map · `B` bottom tabs · `Y` Myrm · `S` app shell/
layout (new for this audit — panel composition, tab bar, overall IA) · `X` cross-
cutting (theme system, framework adherence sweep, jargon sweep) · `A` accessibility
(added round 4 — screen-reader/keyboard/contrast findings) · `T` architecture
(added round 4 — statechart/FSM-design-principles findings) · `D` data-engineering
/ production-readiness (added round 4 — pipeline reliability, testing, observability)
· `P` product/adoption persona findings (added round 4 — business-value/adoption
verdicts distinct from the V1-V6 design lenses).

## Status legend

`CONFIRMED` reproduced live · `PLAUSIBLE` from code, not yet driven ·
`PASS-WITH-NOTE` works but carries a caveat.

---

## 2. Findings

### F-RT-1 — App fails to render at all: luma.gl multiple-versions crash — FIXED (root cause, not a workaround)
- **Surface:** app-wide (every surface, on every load)
- **Lens:** — (blocker, pre-empts every other lens)
- **Severity:** S0
- **Verdict:** CONFIRMED, FIXED this session — properly, not papered over
- **Observed:** Loading the dev server rendered a solid black screen with no UI at all. Console: `Error: luma.gl - multiple versions detected` — `luma.gl: Found luma.gl 9.2.6 while initialzing 9.3.5`. Root cause: `@cosmos.gl/graph@3.1.0` (the graph-explorer dependency) pins `@luma.gl/*@~9.2.6`, while the `@deck.gl/*` stack was pinned to `9.3.5`. `MainStage.tsx` statically imports `GraphExplorer` (not lazy/code-split), so both libraries — and both luma.gl copies — load eagerly on every page visit regardless of which view mode is active. luma.gl's runtime singleton throws the moment a second, differently-versioned copy tries to register.
- **First fix attempt (SUPERSEDED — do not repeat):** forced `@luma.gl/*` up to `9.3.5` via `package.json` `overrides`, matching deck.gl's pin. This fixed the crash but traded it for a live-reproduced regression (F-RT-1b, below) — forcing cosmos.gl's compiled code to run against a luma.gl internal API shape it was never built for.
- **Actual root-cause fix:** `@deck.gl/core@9.2.6` (a real, stable, non-beta release — checked via `npm view`) declares `@luma.gl/core: ^9.2.6`, the exact same line cosmos.gl needs. Nothing was preventing a natively-compatible combination — the first attempt just forced the version in the wrong direction. Downgraded every `@deck.gl/*` package (`core`, `layers`, `aggregation-layers`, `geo-layers`, `react`) to `9.2.6`, and re-targeted the `overrides` block to `9.2.6`. Also found and fixed two structural issues surfaced by the downgrade:
  - An unused, unscoped `deck.gl` umbrella dependency (`^9.3.5`, zero imports anywhere in `src/`) was pulling in a conflicting 9.3.5 sub-tree — deleted.
  - `@deck.gl/react`, `@deck.gl/geo-layers`, and `@luma.gl/gltf` each declare additional peer/regular dependencies (`@deck.gl/widgets`, `@deck.gl/mesh-layers`, `@deck.gl/extensions`, `@luma.gl/gltf` itself) that npm wasn't auto-resolving cleanly — added explicitly to `package.json` (and `@luma.gl/gltf` to `overrides`, since its own `^9.2.6` range technically also allows 9.3.5, which npm was picking by default).
- **Verified live:** `npm ls @luma.gl/core` shows a single, natively-deduped `9.2.6` throughout — no forced-incompatible version anywhere. Map mode and Graph mode both switch cleanly with zero console errors (see F-RT-1b — now resolved as a consequence of this fix, not a separate patch). `typecheck`/`typecheck:app`/`lint`/`build`/`test` (684/684) all clean.

### F-RT-1b — Graph-mode hover/pick crash — RESOLVED (fixed by F-RT-1's corrected approach)
- **Surface:** Graph mode (`GraphExplorer.tsx`/`useCosmosGraph.ts`), hover interaction over the graph canvas
- **Lens:** — (was a regression from F-RT-1's first fix attempt; gone once that attempt was corrected)
- **Severity:** S1 → RESOLVED
- **Verdict:** RESOLVED — live-verified with both synthetic `mousemove` events dispatched directly on the canvas and real mouse-driven hover (5+ points each, in both directions of a 2D↔Graph mode switch): zero console errors.
- **Observed (historical):** `Uncaught TypeError: Cannot destructure property 'device' of 'texture' as it is undefined` in `toFramebuffer`/`getFramebuffer`/`readPixelsToArrayWebGL`/`findHoveredPoint` — cosmos.gl's compiled picking code, built against luma.gl 9.2.6's `Texture` shape, choked on the force-upgraded 9.3.5 internals from F-RT-1's first fix attempt.
- **Resolution:** once F-RT-1 was fixed by aligning on luma.gl 9.2.6 (the version cosmos.gl actually ships against) instead of forcing 9.3.5, this regression disappeared on its own — it was never a separate bug, just a symptom of running cosmos.gl outside its supported range.

### F-RT-1c — `WebGLCanvasContext.getMaxDrawingBufferSize` race: `device.limits` read before populated — FIXED (upstream luma.gl bug, patched via patch-package)
- **Surface:** `@luma.gl/core`'s `CanvasContext._handleResize` (fires on every canvas resize / view-mode switch), discovered live while re-verifying F-RT-1b after the deck.gl downgrade
- **Lens:** — (third-party dependency defect, not a design-audit lens)
- **Severity:** S2 (uncaught exception on every resize/mode-switch, but the app kept rendering correctly around it — not a blocker like F-RT-1)
- **Verdict:** RESOLVED, live-verified — zero occurrences across repeated 2D↔Graph mode switches after the patch
- **Observed:** `TypeError: Cannot read properties of undefined (reading 'maxTextureDimension2D') at WebGLCanvasContext.getMaxDrawingBufferSize`, called from `_handleResize` (wired to a `ResizeObserver` registered in `CanvasContext`'s base constructor). Root cause, confirmed by reading `@luma.gl/core`'s own source: the `ResizeObserver` starts observing before the WebGLCanvasContext subclass's `Device` has its `.limits` populated (async WebGL context/feature-detection setup) — the library's own code already defers a *different* piece of init (`_observeDevicePixelRatio`, via `setTimeout(..., 0)`) for exactly this reason, but missed applying the same guard to `getMaxDrawingBufferSize()`. Confirmed this is a genuine upstream bug in luma.gl 9.2.6 itself (checked: 9.2.6 is the latest 9.2.x release, no newer patch exists) — not something our version choice introduced.
- **Fix:** set up `patch-package` (added as a devDependency, `postinstall: patch-package` script) and patched both resolvable entry points (`dist/adapter/canvas-context.js` — ESM, and `dist/index.cjs` — CJS) so `getMaxDrawingBufferSize()` returns `[Infinity, Infinity]` (no clamp) when `device.limits` isn't populated yet, instead of throwing — matching the library's own established defensive pattern. The patch (`patches/@luma.gl+core+9.2.6.patch`) is checked into the repo and reapplies automatically on every `npm install` — verified via a full clean reinstall (`rm -rf node_modules && npm install`) that the patch survives and reapplies.
- **Remediation:** not applied — flagging for a decision on which of the above (most likely 1, short-term, or 3, if graph-mode hover matters enough to justify the CPU hit-test rewrite) before further graph-explorer work lands.

### F-RT-2 — Gemini Nano adapter never specifies an output language for the browser's LanguageModel API
- **Surface:** Myrm LLM backend detection (`gemini-nano` provider) — `@studnicky/dagonizer-adapter-gemini-nano` (external package, not in this repo)
- **Lens:** — (cross-repo dependency defect, logged here since it surfaced during this audit's live pass)
- **Severity:** S2
- **Verdict:** CONFIRMED
- **Observed:** Console warning on every page load once Chrome's built-in `window.LanguageModel` is probed: "No output language was specified in a LanguageModel API request. An output language should be specified to ensure optimal output quality and properly attest to output safety." Traced to `GeminiNanoAdapter.js`'s `performChat()`: every `lm.create(createOptions)` call builds `createOptions` as either `{signal}` or `{initialPrompts, signal}` — never `expectedOutputs`.
- **Expected:** `create()` (and/or `prompt()`) should pass `expectedOutputs: [{ type: 'text', languages: ['en'] }]` (or the current Chrome Prompt API's equivalent field) so Chrome can apply the right safety/quality path.
- **Remediation:** out of scope for this repo — the adapter's source lives in a separate package/repo not checked out here. Per explicit user decision, documenting only; no local patch applied.

### F-X-1 — Theme picker is a hue-seed toggle, not a real "pick your theme" experience
- **Surface:** `_ThemeSwitcher` in `src/app/panels/LeftPanel.tsx:314-360` (mounted `:495`, buried at the bottom of a 12-section scrolling left rail, between "Retained Records Cap" and "Clear data")
- **Lens:** V4 Theme system completeness
- **Severity:** S0 (directly contradicts the mandate: "why did we add iridis if we're not letting users pick the theme?")
- **Verdict:** RESOLVED — `src/app/theme/PalettePresets.ts` now defines multiple named, curated palettes (e.g. "Ocean" and others, each with a real name + swatch color), registered via `src/app/theme/RoleSchemaRegistry.ts`. `_ThemeSwitcher` (`LeftPanel.tsx`) replaced the 6 unlabeled dots with a `Select` showing each preset's name + a `_PaletteSwatch` color preview, wires a real `schema` value through `SET_THEME` (no longer `undefined`), and is relocated to the very top of the left rail (mounted immediately after `StageStatus`, before Upload/Demo Data — no longer buried after 11 other sections). Live-verified: picker shows named "Ocean" option with swatch, selecting it repaints the whole app.
- **Observed (historical):** the control was "Dark"/"Light" mode buttons plus 6 small unlabeled color dots — no names, no preview text. `iridis` (~50 semantic roles via OKLCH, contrast-enforced) shipped exactly one role schema with `schema` always passed `undefined`.

### F-X-2 — Theme choice does not persist across reload
- **Surface:** same as F-X-1
- **Lens:** V4 Theme system completeness
- **Severity:** S1
- **Verdict:** RESOLVED — `src/storage/ThemePreference.ts` (`PersistedStore`-backed, key `StorageKeys.THEME`) persists `{mode, schema, seed}` on every pick from `_ThemeSwitcher`. `AppRuntime.ts`'s startup dispatch now reads `ThemePreference.load()` and uses the persisted value, falling back to the default preset only when nothing was saved. Live-verified twice: picked Light + Ocean, reloaded — the app booted directly into Light + Ocean, not the hardcoded dark default.
- **Observed (historical):** no persistence existed; `AppRuntime.ts` unconditionally re-dispatched the hardcoded default seed on every start, discarding the user's last choice.

### F-X-3 — MultiSelect trigger renders fully transparent
- **Surface:** `src/app/ui/MultiSelect.tsx` (platform picker + target-countries picker, both in `DemoDataPanel.tsx`)
- **Lens:** V1 Visual integrity, V3 Component quality
- **Severity:** S1
- **Verdict:** RESOLVED — the trigger is now a real `<button type="button">` (was a bare `<div>`) with the same classes as `SelectTrigger`: `border-input`, `bg-transparent dark:bg-input/30 dark:hover:bg-input/50`, `shadow-xs`, `focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50`, real `disabled:` pseudo-class styling. Confirmed via reading the Radix `Primitive`/`Slot` source that `disabled`/ARIA/keyboard handlers now forward correctly onto the real button element.
- **Observed (historical):** the trigger had no shadow, no dark-mode fill, no focus ring, and used a plain `<div>` with no native focusability.

### F-X-4 — MultiSelect's selected-values summary breaks down at realistic scale
- **Surface:** same as F-X-3
- **Lens:** V3 Component quality
- **Severity:** S0 (was actively unusable, not just unpolished, once several items were selected)
- **Verdict:** RESOLVED — implemented option (b): below 3 selections the trigger shows the real joined labels; at 3+ it collapses to `"N selected"` (accurate, never truncated), with a non-interactive summary header inside the open dropdown content listing the full selection, wrapping naturally. Chose (b) over chip/tag rows because the surrounding `DemoDataPanel.tsx` layout is dense (11px text, `h-8` rows, tight spacing) and a wrapping chip trigger would collide with adjacent content. Keyboard-open-across-picks behavior confirmed unchanged.
- **Observed (historical):** `selectedLabels.join(', ')` rendered through CSS `truncate` — selecting 5+ platforms produced a silently-cut-off string with no way to see the full selection without reopening and re-scanning checkmarks.

### F-X-5 — Raw `<button>` elements bypass the `Button` primitive (13+ locations)
- **Surface:** app-wide
- **Lens:** V2 Framework adherence
- **Severity:** S2
- **Verdict:** CONFIRMED
- **Observed:** `App.tsx:51-91` (7 bottom-tab nav buttons), `DaypartScrubber.tsx:43`, `ToastHost.tsx:90,97`, `ExperimentsPanel.tsx:76` (3 "Run" buttons), `AnomalyPanel.tsx:43,51`, `DrilldownPanel.tsx:174,182,192,257,341`, `DemoDataPanel.tsx:79`, `MyrmPanel.tsx:865`, `LeftPanel.tsx:345` (theme swatches — legitimately need inline `backgroundColor` for the swatch itself, but the button wrapper should still be `Button`), `GraphInspector.tsx:125`, `Dpad.tsx:48-56` (all 8 D-pad buttons), `GraphLegend.tsx:76`, `MapLegend.tsx:123`, `StageModeControl.tsx:39,49,59` (2D/3D/Graph segmented control). `TripsToggle.tsx`/`AskPanel.tsx`/`TimelinePanel.tsx` already correctly use `Button` — clean precedent to follow.
- **Expected:** every interactive control on a primary surface uses `Button` (with the appropriate `variant`/`size`) so hover/focus/active states and sizing stay consistent app-wide.
- **Remediation:** swap each listed raw `<button>` for `Button` with an appropriate variant (`ghost`/`outline`/`icon` size as fits); for the D-pad and segmented control, a shared className approach on top of `Button` keeps the specialized layout.

### F-X-6 — Raw `<select>` elements bypass the `Select` primitive
- **Surface:** `LeftPanel.tsx:218`, `MyrmPanel.tsx:255` (Active Backend picker), `SchemaMappingPanel.tsx:119` (predicate mapping picker), and `TuningPanel.tsx:213` (dead code, see F-X-10)
- **Lens:** V2 Framework adherence
- **Severity:** S2
- **Verdict:** CONFIRMED
- **Remediation:** replace with `Select`/`SelectTrigger`/`SelectContent`/`SelectItem`.

### F-X-7 — Raw `<input>` elements bypass `Input`/`Checkbox` where a primitive already exists
- **Surface:** `DemoDataPanel.tsx:115,156` (number fields), `:169` (gzip checkbox), `LeftPanel.tsx:197,233` (number/text fields), `TuningPanel.tsx:192,228` (dead code, see F-X-10)
- **Lens:** V2 Framework adherence
- **Severity:** S2
- **Verdict:** CONFIRMED. Legitimately raw (no primitive exists, not a violation): every `type="range"` slider app-wide, and `UploadPanel.tsx:56`'s hidden `type="file"` behind an intentional `role="button"` drop-zone.
- **Remediation:** swap the listed number/text inputs for `Input`, the gzip toggle for `Checkbox` (both primitives are already imported and used elsewhere in the same files).

### F-X-8 — Hardcoded hex colors bypass the design-token system (GraphInspector is the worst offender)
- **Surface:** `src/app/graph/GraphInspector.tsx:19-89` (entire component: `#1a1a2e`, `#333`, `#e0e0e0`, `#aaa`, `#2a2a3e`, `#888`), `src/app/graph/GraphExplorer.tsx:18` (`CONTAINER_STYLE.background: '#0a0a0f'`), `src/app/panels/MyrmPanel.tsx:849` (`bg-amber-500/15 text-amber-500` — Tailwind default palette instead of the existing `var(--severity-medium)` token already used identically in `DataGapPanel.tsx:57`)
- **Lens:** V2 Framework adherence, V4 Theme system completeness
- **Severity:** S2
- **Verdict:** CONFIRMED
- **Observed:** Every sibling overlay (`GraphLegend`, `MapLegend`, `Dpad`, `StageModeControl`) correctly uses `color-mix(in srgb, var(--background) …)`/`var(--border)`/`var(--foreground)` and repaints on theme change. `GraphInspector` and `GraphExplorer`'s container never do — a second MultiSelect-grade bad actor, and directly relevant to F-X-1/F-X-2: even once the theme picker is fixed, these two components won't respond to it.
- **Remediation:** replace hardcoded hex with the equivalent `var(--...)` tokens; swap `MyrmPanel.tsx:849`'s Tailwind-default classes for the existing `var(--severity-medium)` token.

### F-X-9 — Graph canvas clear-color is hardcoded, never matches the active theme
- **Surface:** `src/app/graph/useCosmosGraph.ts:32` (`backgroundColor: '#0a0a0f'` passed into the Cosmos WebGL `Graph` constructor config)
- **Lens:** V4 Theme system completeness
- **Severity:** S2
- **Verdict:** CONFIRMED
- **Observed:** Not a CSS violation (it's a literal WebGL clear-color, can't consume `var(--...)` directly) — but it means the graph canvas itself never matches light theme or any future palette.
- **Remediation:** read the resolved `--background` CSS value at graph-init time (and on `PALETTE_DERIVED`) and pass it as the clear-color instead of a literal.

### F-X-10 — `TuningPanel.tsx` is orphaned dead code duplicating LeftPanel's field renderer
- **Surface:** `src/app/panels/TuningPanel.tsx`
- **Lens:** V2 Framework adherence (flagged incidentally while sweeping for raw-control violations)
- **Severity:** S3
- **Verdict:** RESOLVED — `TuningPanel.tsx` deleted; confirmed zero remaining references anywhere in `src/`.
- **Observed (historical):** grep confirmed nothing imported `TuningPanel`; `App.tsx` rendered `LeftPanel`, which absorbed the same field-renderer logic independently.

### F-X-11 — Jargon residuals the prior humanization pass missed
- **Surface:** multiple, see below
- **Lens:** V6 Jargon
- **Severity:** S2 (S1 for items on primary surfaces)
- **Verdict:** CONFIRMED
- **Observed:**
  1. **"Reifying"** (`StageStatus.tsx:84`) — bare label, no `title`/`TermHint`, even though `Glossary.ts` already defines `reify`.
  2. **Drilldown tree's "CPL"/"Spend"/"Appr %"/"Margin" headers** (`DrilldownPanel.tsx:128/133/138/143/362-365`) — bare text, no `title`/`TermHint`, even though `Glossary.ts` already has `cpl`/`margin` entries used correctly elsewhere (`EvidenceView`).
  3. **Raw signal keys leak in Data Gaps** (`DataGapPanel.tsx:65,41`) — `{gap.signal}` renders `cadence`/`contamination`/`delayedValue`/`monetization`/`platformTruth`/`suppression`/`validity` verbatim, no `Humanize.label`, no `TermHint`, no Glossary entries.
  4. **Myrm Reasoning tab shows raw capability names** (`MyrmPanel.tsx:908`) — prints internal tool ids (`trace-lineage`, `set-gen-config`, `confirm-mapping`, …) verbatim.
  5. **Bare "LLM"** throughout Myrm chat/Config tab, no Glossary entry, no `TermHint`.
  6. **Demo Data generator knobs have no per-field help** — "Geo cluster prob," "Geo tier bias," "Anchor jitter (°)," "Empty rate min/max," "Approval Tier A/B," "Seed" — only a single panel-level generic Help button, no per-knob explanation.
  7. **Target-countries `MultiSelect` shows bare ISO codes** (`ZA`, `BR`, `AU`, …) with no country name.
- **Expected:** every domain term on a primary surface defined inline/on-hover/via Myrm.
- **Remediation:** wrap items 1-2 in existing `TermHint`/`Glossary` entries (cheap — infrastructure already exists); add 7 new Glossary entries for the signal keys in item 3 and route through `Humanize.label`; add a small capability-name→plain-label map for item 4; add an `llm` Glossary entry for item 5; add per-field `title` attributes for item 6; add a code→display-name lookup for item 7.

### F-X-12 — Myrm Config tab redesign: no affordance for the active LLM, no per-provider model selection — RESOLVED
- **Surface:** `_ConfigTab` in `src/app/panels/MyrmPanel.tsx`
- **Lens:** V1 Visual integrity, V2 Framework adherence, V5 Information architecture (direct product-owner spec, not from the original enumeration pass)
- **Severity:** S1
- **Verdict:** RESOLVED — full redesign per spec, live-verified:
  - **Active-backend affordance:** a computed "Currently: {displayName} — {resolvedModel}" line (`_activeSummary`, using the already-public `BackendMatrix.pickBest`) sits directly under the Active Backend `Select`, so auto-pick's actual resolution is always visible, not just an ambiguous "Auto-pick" label.
  - **Model selection for every adapter, not just Ollama:** `BackendMatrix.ts`'s 9 `#detect*` methods now all accept a per-provider `preferred` override (generalized from the Ollama-only mechanism) and attach a real `models: LlmModelType[]` catalogue (from the shared `BaseAdapter.listModels()`, fetched in parallel with `selectChatModel()`) to each `BackendAvailabilityType`. `src/llm/providers/PreferredModels.ts` replaces the single-provider `OllamaModels.ts`, persisting a per-provider map.
  - **Layout:** Active Backend `Select` (now the `Select` primitive, fixing the F-X-6 raw-`<select>` violation) and a refresh icon `Button` sit adjacent in one row at the top, replacing the old separate "Backends"/"Active Backend" collapsibles and bottom "Re-check" button.
  - **Per-provider accordions:** one `Collapsible` per backend, ready-first alpha-sorted (`_sortBackends`, from the earlier session's fix). Each header has a select/radio affordance (`aria-pressed`, checkmark icon) calling the same `handleActiveChange` the top dropdown uses — picking from an accordion updates the top dropdown too. Each accordion's content has a real model `Select` populated from `b.models` for every provider; Ollama falls back to its original free-text `Input` only when its catalogue is empty.
  - Live-verified: Ready backends (Gemini Nano, Ollama, WebLLM) grouped above "Needs key" ones; expanding Gemini Nano shows a Model select populated with its real resolved model name.
- **Note:** this closes a gap beyond the original V1–V6 enumeration — logged here since it was driven by an explicit, detailed product spec mid-session, not the initial audit pass.

### F-X-13 — Redundant internal headers duplicated the accordion's own trigger label (site-wide)
- **Surface:** `src/app/panels/UploadPanel.tsx`, `DemoDataPanel.tsx`, `SourceConfirmPanel.tsx`, `SchemaMappingPanel.tsx` — all mounted as content inside `LeftPanel.tsx`'s `_AccordionSection` accordions
- **Lens:** V1 Visual integrity, V5 Information architecture
- **Severity:** S2
- **Verdict:** RESOLVED, per explicit direction ("the accordion titles ARE the headers by design")
- **Observed (historical):** `UploadPanel.tsx` rendered `<h3>Upload</h3>` and `DemoDataPanel.tsx` rendered `<h3>Demo Data</h3>` — both exact duplicates of the enclosing `_AccordionSection`'s own trigger label, visible stacked directly on top of each other when the accordion was open. `DemoDataPanel.tsx` additionally duplicated the accordion trigger's own "Explain this section" help icon with a second, separate one. `SourceConfirmPanel.tsx`/`SchemaMappingPanel.tsx` had their own internal `<h3>` sub-headers ("Confirm Source"/"Map Columns to Fields") despite being sub-sections within the single "Upload" accordion.
- **Fix:** removed all four internal headers (and `DemoDataPanel.tsx`'s duplicate help button + its `EXPLAIN_CONTEXT` constant, folding the extra detail it carried into `LeftPanel.tsx`'s existing `helpContext` prop for that accordion so no information was lost). Existing `border-b` dividers between the three stacked Upload-accordion sub-panels remain as the visual separator. Live-verified: "UPLOAD" and "DEMO DATA" each now appear exactly once.
- **Bonus:** deleted `src/app/panels/TuningPanel.tsx` in the same pass (already flagged dead in F-X-10, this closes that finding for real).

### F-RT-3 — Dev mode leaked a full second Worker instance on every mount (StrictMode defeated the ref-guard) — RESOLVED
- **Surface:** `src/app/react/MachineProvider.tsx`, app-wide (every dev-mode page load)
- **Lens:** — (runtime/architecture defect, not a design-audit lens; logged here since it surfaced live during this audit)
- **Severity:** S1 (raised from S2 on user direction — "it must always be a singleton in all environments," not accepted as a dev-only caveat)
- **Verdict:** RESOLVED — `AppRuntime` is now a **module-level singleton** (`let _runtime: AppRuntime | null = null;` + a `_singleton()` guard), not component (ref/state) hook state. A module-level binding is not part of any React fiber's hook state, so it is never reset by React 18 `<StrictMode>`'s dev-mode mount→unmount→remount simulation — `AppRuntime` is constructed exactly once per page load in every environment, dev and production alike, not "eventually torn down to one" but never more than one to begin with. Live-verified twice with a cleared console + fresh navigation: exactly one `fsm start` and one `[worker] "worker module loaded"` line per load, no duplicates.
- **Observed (historical):** two distinct `fsm start — empty` lines and two distinct `[worker] "worker module loaded"` lines, ~2ms apart, on a single fresh page load — genuinely two separate `Worker` instances, not the already-fixed double-transport logging artifact (F-RT-4 in the prior audit removed the in-worker `ConsoleTransport`). Root cause: `runtimeRef.current ??= new AppRuntime();` ran in the render body via `useRef`, which — unlike a module-level binding — IS part of the fiber's hook state and so IS discarded by StrictMode's simulated unmount, letting the remount construct a second, independent `AppRuntime`/`Worker`.
- **Note on the first fix attempt:** an intermediate version of this fix kept the `useRef` pattern and added a `useEffect` cleanup calling `AppRuntime.stop()` (`AppRuntime.ts:246`, `this._interpreter.stop(); this._worker.terminate();`) on the simulated unmount — this achieved "eventually exactly one live instance" but still transiently constructed two `AppRuntime`s (and two `Worker`s) per StrictMode dance before disposing the first. Superseded by the module-singleton approach above per explicit direction that construction itself must never happen twice, in any environment.

## 3. Findings — information architecture (`S-*`, app shell)

### F-S-1 — Demo Data generation is poor UX (confirmed root cause)
- **Surface:** `DemoDataPanel.tsx` (mounted in `LeftPanel.tsx`'s "Demo Data" accordion, `defaultOpen=true`)
- **Lens:** V5 Information architecture
- **Severity:** S1
- **Verdict:** CONFIRMED
- **Observed:** 17 controls at identical visual weight the moment the accordion opens: platform `MultiSelect`, per-platform format/weight rows, total rows, seed, gzip, target-countries `MultiSelect`, geo-cluster-prob, geo-tier-bias, anchor-jitter, empty-rate min/max, approval-rate tier A/B, payout min/max, revenue min/max. Default `selections: []` means **Download/Gen & Ingest are disabled on load** with no inline explanation of why. A curated one-click config (`GOOD_SAMPLE`) already exists and is used by the onboarding tour and by Myrm chat — but is **never exposed as a button inside the panel itself**. Demo Data sits in an accordion visually identical to Upload (same header chrome, both `defaultOpen=true`), with no visual cue distinguishing "bring real data" from "generate fake data."
- **Expected:** A first-time user who skips the onboarding tour should land on a panel with a working, one-click path to seeing the app populated, not 17 undifferentiated knobs and two disabled buttons.
- **Remediation:** add a primary, always-enabled "Load sample data" CTA wired to `GOOD_SAMPLE` at the top of the panel. Collapse the 13 sampling knobs behind a default-closed "Advanced" disclosure. Visually distinguish Demo Data from Upload (icon/copy: "Try it now" vs. "Bring your own export").

### F-S-2 — Experiments is a 7th equal-weight bottom tab; should be first-class
- **Surface:** `App.tsx:51-92` (bottom-tab bar), `ExperimentsPanel.tsx`
- **Lens:** V5 Information architecture
- **Severity:** S1
- **Verdict:** CONFIRMED — all 7 bottom-tab buttons share identical Tailwind classes (verified live via computed style), differing only by label and active state.
- **Observed:** `ExperimentsPanel` is the app's one action-producing surface (run a test → get a recommendation: holdout suggestions, creative correlation, landing-page diff) — functionally distinct from the other six tabs, which mostly render/filter existing computed state. Nothing deep-links into it from a pocket's evidence view; Myrm's own tool schema treats it as just another alphabetized tab target.
- **Expected:** Experiments' placement should reflect that it's the primary action surface, not a passive readout a user can skip like Data Gaps.
- **Remediation:** remove it from the flat bottom-tab bar. Add contextual CTAs inside pocket/drilldown evidence views ("Run holdout test," "Compare landing pages") that deep-link into Experiments with the pocket pre-selected. Keep one lightweight, persistent entry point (e.g. a badge near the Myrm rail) for reviewing past results without a pocket selected.

### F-S-3 — Blank Fill (a mock-data knob) is split across two non-adjacent accordions
- **Surface:** `LeftPanel.tsx:401-424` ("Signals & Blank Fill" accordion)
- **Lens:** V5 Information architecture
- **Severity:** S2
- **Verdict:** CONFIRMED — `blankFillRate` dispatches the same `GEN_CONFIG_CHANGE` event as every control in `DemoDataPanel`, yet lives in a separate accordion a user would only open to tune real-data scoring thresholds.
- **Remediation:** move Blank Fill into Demo Data's advanced section; keep Signals as pure scoring-weight config.

### F-S-4 — Theme switcher was orphaned in the tuning rail; Retention Cap remains so
- **Surface:** `LeftPanel.tsx`
- **Lens:** V5 Information architecture
- **Severity:** S2
- **Verdict:** PARTIAL — theme switcher RESOLVED: relocated to the very top of the left rail (mounted immediately after `StageStatus`, before Upload), no longer buried after 9+ other sections, and no longer requires a real top app-bar (none exists in the shell, `App.tsx` is still a 4-region grid with no header row — the minimum viable fix of moving the control to the top of the scrollable content was sufficient). Retention Cap's bounds-in-a-different-accordion issue is UNCHANGED — still open, tracked below.
- **Observed (historical):** theme control sat in the scrolling body between "Retained Records Cap" and the "Clear data" footer.
- **Remaining:** the cap slider's bounds are still set by fields inside a separate, collapsed "Performance" accordion five sections away, disclosed only via a footnote. Co-locate the cap slider with Performance, or add a "Configure bounds →" link.

### F-S-5 — The left rail's shape itself is the problem: 12 flat, identically-weighted stacked sections
- **Surface:** `LeftPanel.tsx:372-513`
- **Lens:** V5 Information architecture
- **Severity:** S2
- **Verdict:** CONFIRMED — 9 accordions (Upload, Demo Data, Duplicate Detection, AI Verification, Performance, Signals & Blank Fill, Source Evaluation, Tier Thresholds, Vector Collection) plus 3 non-collapsible blocks (Apply/Reset, Retention Cap, Theme), identical header chrome, one continuous scroll.
- **Remediation:** split into two tiers — a small always-open "Get started" group (Upload, Demo Data) at the top, and the 7 scoring/threshold accordions collapsed under a single "Tuning" super-section or moved to a separate settings surface, so the default view is 2 sections deep, not 12.

---

## 4. Findings — round 2 (product-owner UX/UI continuation)

> Driven by explicit direction: normalize element types used together, turn
> true min/max pairs into dual-handle sliders, eliminate visual-element
> overlap, keep Upload/Generate as distinct accordions, relocate the theme
> picker to the right panel alongside Myrm, separate data-generation settings
> from algorithm/insights tuning (accordions may nest), and make sure
> vectorization is actually used for something. A live user report of a
> duplicate/misleading Myrm notification surfaced mid-pass and is logged here
> too (F-Y-1).

### F-Y-1 — Myrm fires two conflicting narration turns for one unknown-vendor upload, one citing a button label that doesn't exist
- **Surface:** `MyrmPanel.tsx:393-407` (source-confirm nudge effect) and `MyrmPanel.tsx:691-702` (schema-mapping nudge effect)
- **Lens:** V5 Information architecture, V6 Jargon/clarity (instruction accuracy)
- **Severity:** S1
- **Verdict:** CONFIRMED — live user report (`cake_conversions_export.csv`) reproduced from code. `worker.ts:980-1025`: for a detection with `model === 'unknown' || 'ambiguous'` and `!autoProceeded`, the worker posts `source:detected` (:984-992) **and**, in the same branch, `schema:proposed` (:1015-1022) for the identical `uploadId`. Each populates an independent state map (`pendingSourceConfirm`, `pendingSchemaMapping`) watched by its own `MyrmPanel` `useEffect`, so one upload produces two back-to-back assistant turns: "Your upload (X) needs a vendor format. Open the Sources section in the left panel, select the correct vendor, and click Use to continue." followed immediately by "Unknown vendor detected in X. Open Sources to review and confirm column mappings." Worse, the first message's call-to-action is factually wrong — `SourceConfirmPanel.tsx:78-86` renders a `Button` labeled **"Confirm"**, not "Use"; no control anywhere in that panel is labeled "Use".
- **Expected:** one coherent narration per upload event, naming the actual next control and its actual label.
- **Remediation:** collapse the two nudges into a single turn keyed by `uploadId` (source-confirm always precedes schema-mapping for the same upload per `worker.ts`'s ordering, so fire once, on `pendingSourceConfirm` gaining the entry, and suppress the redundant `pendingSchemaMapping` nudge for uploadIds already nudged via source-confirm). Fix "click Use" → "click Confirm".

### F-X-14 — Control-type selection is governed by numeric range, not semantic role, producing inconsistent sibling controls
- **Surface:** `LeftPanel.tsx:184-238` (`_renderField`), `DemoDataPanel.tsx` (weight/seed/gzip fields), `SchemaMappingPanel.tsx:119`
- **Lens:** V2 Framework adherence, V5 Information architecture (consistency)
- **Severity:** S2
- **Verdict:** CONFIRMED
- **Observed:** `_renderField`'s `useSlider = ctrl.max !== undefined && ctrl.max <= 1` (`LeftPanel.tsx:186`) picks slider-vs-number purely off the field's numeric ceiling, not its UX role — so two "how aggressive/sensitive" knobs in the same **Source Evaluation** accordion (`driftSigma`, `spikeContaminationSlope`) land on a raw number input while same-role knobs elsewhere (`corefAmbiguousMin`/`corefAutoThreshold`) land on a raw range slider, purely because one happens to be bounded to `[0,1]`. Enum fields use a raw unstyled `<select>` (`LeftPanel.tsx:216-222`, `SchemaMappingPanel.tsx:119`) while the Theme Switcher in the same file uses the styled `Select` stack for an equally simple single-choice control — three divergent implementations of "pick one option" across the app. `DemoDataPanel.tsx`'s `weightPct`/`seed` are raw unwrapped `<input type="number">` (not the `Input` wrapper used elsewhere in the same file), and `Gzip output` is a bare unstyled `<input type="checkbox">` while `LeftPanel.tsx` uses the styled `Checkbox` for every other boolean.
- **Remediation:** make control-type selection a function of the field's declared UX role (rate/threshold → slider, free-numeric → `Input`, enum → `Select`, boolean → `Checkbox`), not its numeric bounds; route every number/enum/boolean field in `DemoDataPanel.tsx`/`SchemaMappingPanel.tsx` through the same `Input`/`Select`/`Checkbox` wrappers `LeftPanel.tsx` already imports.

### F-X-15 — Six true min/max range pairs render as two independent single-handle controls; no dual-handle slider primitive exists
- **Surface:** `DemoDataPanel.tsx` (Empty rate min/max :246,:265; Payout min/max :324,:343; Revenue min/max :363,:382), `LeftPanel.tsx` (Retention cap lower/upper bound :184-210 off `ConfigEntity.ts:106-117`; Batch size min/max, same mechanism off `ConfigEntity.ts:94-104`; `corefAmbiguousMin`/`corefAutoThreshold` floor/ceiling pair off `ConfigEntity.ts:60-71`)
- **Lens:** V1 Visual integrity, V3 Component quality, V5 Information architecture
- **Severity:** S2
- **Verdict:** CONFIRMED
- **Observed:** every one of these pairs is two stacked, independently-labeled single-handle sliders or number inputs with no visual linkage showing they define one bounded range — a user can set min > max with no constraint or feedback. No `Slider`/`RangeSlider`/dual-handle component exists anywhere under `src/app/ui/`, and `@radix-ui/react-slider` is not a dependency (`package.json` has `-checkbox`/`-select`/`-dropdown-menu`/`-dialog`/`-tabs`/`-tooltip` but no `-slider`).
- **Remediation:** add `@radix-ui/react-slider` as a dependency, wrap it as `src/app/ui/DualSlider.tsx` following the existing wrapper pattern (`checkbox.tsx`/`Select.tsx`), and swap in all six pairs above; enforce min ≤ max structurally via the two-thumb control instead of two independent inputs.

### F-X-16 — Vector coref/duplicate-detection is dead: candidate lookup always queries an empty collection
- **Surface:** `src/nodes/graphio/ReifyEntitiesNode.ts:93,184-208`; `src/semantic/EntityCandidateIndex.ts:49`; `src/semantic/EntityCandidateIndexConfigType.ts:8`; contrast with `src/orchestration/EmbedStage.ts:122-235` and `src/nodes/graphio/VectorSinkNode.ts:120-153`
- **Lens:** V5 Information architecture (user mandate: vectorization must be used for something)
- **Severity:** S0 (silently non-functional despite a dedicated config surface — Duplicate Detection's `corefAmbiguousMin`/`corefAutoThreshold` thresholds — implying it works, and despite `docs/STATUS.md` asserting "logical duplicates are linked by vector coref + `owl:sameAs`")
- **Verdict:** CONFIRMED — two independent vector paths exist and only one is live. **Semantic search is genuinely wired end-to-end:** `EmbedStage`/`VectorSinkNode` upsert into collection `services.config.vectorCollection` (`'leadography-records'`, the "Vector Collection" left-rail field); `AskPanel` → `ASK_SEMANTIC` → worker `semantic:query` reads that same collection and renders live results in the Insights tab. **Coref/dedup is not:** `ReifyEntitiesNode.ts:93` constructs `new EntityCandidateIndex(services.embedder, services.vecStore)` with no `collection` override, so it defaults to `'entity-candidates'` (`EntityCandidateIndexConfigType.ts:8`) — a different namespace than `'leadography-records'`. Vector stores partition strictly by collection name, and grep confirms **zero call sites** ever call `EntityCandidateIndex.index()` — nothing ever populates `'entity-candidates'`. So `findCandidates()` at `ReifyEntitiesNode.ts:184` always returns `[]`, the candidate loop never runs, no `owl:sameAs` assertion ever fires from this path, and the Duplicate Detection accordion's two thresholds currently gate a code path that can never execute.
- **Remediation:** pass `{ 'collection': services.config.vectorCollection }` into `ReifyEntitiesNode.ts:93`'s `EntityCandidateIndex` construction and call `.index()` on the record's embedding during reify so candidates are found against real vectors; then surface the result — a duplicate-count badge on `EvidenceView`/`DrilldownPanel` sourced from an `owl:sameAs` count per record/pocket, not just Myrm's manual `trace-lineage` chat command.

### F-S-6 — Left-rail scrollable content clips against the sticky footer with no scrollbar affordance
- **Surface:** `LeftPanel.tsx:494-523` (Retained Records Cap), `:527-540` (sticky "Clear data" footer), Upload dropzone content in the same `flex-1 overflow-y-auto` container
- **Lens:** V1 Visual integrity
- **Severity:** S1
- **Verdict:** CONFIRMED — live-driven. At the default window height, `scrollHeight` (805) exceeds `clientHeight` (670) with no visible scrollbar; the Retained Records Cap number input and its helper paragraph clip flush against the footer's top edge (input bottom 685px vs. footer top 681px). At a shorter viewport (623px), overflow more than doubles (2855 vs. 199) and the Upload dropzone's third line of copy is clipped directly against the "Clear data" confirm prompt with zero visual gap — reads as one merged panel.
- **Remediation:** add a visible scrollbar (or scroll-shadow affordance) to the left rail's `overflow-y-auto` region so users know more content exists below the fold, and audit that no interactive control sits at the exact clip boundary.

### F-L-1 — `SchemaMappingPanel`'s raw `<select>` is too narrow: text is occluded by its own dropdown chevron
- **Surface:** `SchemaMappingPanel.tsx:106-128`
- **Lens:** V1 Visual integrity, V2 Framework adherence (already tracked generically under F-X-6; this is the concrete visual symptom)
- **Severity:** S2
- **Verdict:** CONFIRMED — the column-mapping table's native `<select class="w-full h-7">` computes to 46px wide in its table cell, hard-truncating the default `"— skip —"` option to `"— sk"` with the browser's native chevron rendered directly on top of the remaining text — occlusion, not ellipsis.
- **Remediation:** replace with the `Select`/`SelectTrigger`/`SelectContent` primitive (closes F-X-6 for this instance) and give the trigger cell a wider minimum width or a truncate-with-ellipsis + full value on hover/focus.

### F-M-1 — `MapLegend` overlay can render fully off-screen and unreachable at shorter viewports
- **Surface:** `src/app/map/MapLegend.tsx:25-40` (`OVERLAY_STYLE.bottom: '12px'`, `PANEL_STYLE.maxHeight: '70vh'`)
- **Lens:** V1 Visual integrity
- **Severity:** S1 (control becomes literally unreachable, not just visually rough)
- **Verdict:** CONFIRMED — at a 1280×~623 effective viewport, the anchor grows upward from a fixed `bottom: 12px` with no check against available space above it; the "Legend" toggle button measured `y: -72, bottom: -47` — entirely above the visible viewport — and the page itself doesn't scroll (`document.body.scrollHeight <= window.innerHeight`), so the toggle is permanently unreachable at that height.
- **Remediation:** anchor/clamp the panel so it never grows above `y: 0` (flip to open downward or clamp `maxHeight` to available space above the anchor, whichever is smaller), matching a standard Popover collision-boundary pattern.

### F-S-7 — Theme picker must relocate to the right panel alongside Myrm (supersedes F-S-4's "top of left rail" fix)
- **Surface:** `_ThemeSwitcher`, currently `LeftPanel.tsx:322-386`, mounted `:404`
- **Lens:** V5 Information architecture
- **Severity:** S2
- **Verdict:** CONFIRMED, new requirement — F-S-4 previously closed this by moving the picker to the top of the left rail (no longer buried); the current explicit mandate is stricter: theme is a Myrm/right-panel concern, not a left-rail (data/config) concern, per `App.tsx:36`'s 3-column shell (`260px_1fr_300px` — left rail / map / right rail, right rail mounts `<MyrmPanel />`).
- **Remediation:** move `_ThemeSwitcher` out of `LeftPanel.tsx` into `MyrmPanel.tsx`'s right-rail surface (e.g. its header or Config tab), keeping the same `SET_THEME` dispatch and `ThemePreference` persistence — no state-shape change, purely a render-location move.

### F-S-8 — Data-generation and algorithm/insights tuning settings are not accordion-separated; nesting is unused
- **Surface:** `LeftPanel.tsx:418-472` — "Demo Data" (:418-424), "Signals & Blank Fill" (:431-454, `_renderSubGrouped`), and the six tuning accordions (Duplicate Detection, AI Verification, Performance, Source Evaluation, Tier Thresholds, Vector Collection)
- **Lens:** V5 Information architecture (extends open F-S-3/F-S-5)
- **Severity:** S2
- **Verdict:** CONFIRMED — "Signals & Blank Fill" is the one section that structurally conflates both concerns under a single header/help-context: signal weights (scoring/tuning) and blank-fill rate (a demo-data-generation knob) share one accordion body. More broadly, all 7 tuning accordions sit as flat siblings of "Demo Data" with no grouping boundary distinguishing "settings that shape generated data" from "settings that tune scoring on whatever data exists." The accordion primitive (`Collapsible`-based, no shared/global open-state context — confirmed in code) supports nesting today with zero primitive changes; it's simply unused.
- **Remediation:** move Blank Fill out of "Signals & Blank Fill" into Demo Data's own (advanced/nested) section, keeping "Signals" as pure scoring weights; wrap the six tuning accordions (Duplicate Detection, AI Verification, Performance, Signals, Source Evaluation, Tier Thresholds, Vector Collection) inside one parent "Tuning" `_AccordionSection`, nested `CollapsibleContent`-in-`CollapsibleContent`, so the default view is Theme (relocated) → Upload → Demo Data → collapsed "Tuning" — 3 top-level items instead of 9.

### F-S-9 — Upload and Demo Data (Generate) are already distinct accordions — PASS, re-verified per explicit mandate
- **Surface:** `LeftPanel.tsx:407-424`
- **Lens:** V5 Information architecture
- **Severity:** — (pass, no remediation)
- **Verdict:** PASS-WITH-NOTE — confirmed two independent, separately-collapsible `_AccordionSection` instances, each own `defaultOpen`, own `helpContext`, no shared header (F-X-13 already removed the duplicate internal `<h3>`s). Only the standard inter-section divider separates them — same as every other pair of sibling sections, so no special unwanted coupling. No action needed beyond keeping this true through the F-S-8 regroup above (both must remain outside the new "Tuning" parent).

---

## 5. Findings — persona-lens adversarial audit (round 3)

> Six independent subagents drove the live demo cold, each in character: a
> GenX/Boomer industry outsider ("mother"), a Gen Z content-creator focused on
> visual fidelity ("youtuber"), an ad-tech seller, an ad-tech buyer, a
> non-technical excited investor ("confused billionaire"), and "the user is
> drunk" (theuserisdrunk.com's impaired-cognition/motor-control testing
> heuristic). A seventh agent did a targeted technical sweep for data-viz
> capability. Where multiple personas independently reproduced the same
> defect, that's noted — independent corroboration across differently-briefed
> agents is strong evidence the defect is real, not a persona artifact.
> Several personas also reported a demo dataset silently resetting to
> 0/10,000 and a total-row count jumping unprompted from 10,000 to 19,000 —
> **not logged as findings**: six agents were driving the same shared
> dev-server tab concurrently, each dispatching demo-generation/FSM events
> into the same live runtime, which fully explains both symptoms without a
> product defect. Re-verify solo before trusting either observation.

### F-Y-2 — Myrm chat does not process the user's question at all; returns malformed/truncated JSON regardless of input, and falsely claims no LLM is configured
- **Surface:** Myrm chat free-text input path (`MyrmPanel.tsx` chat submit handler → `MyrmAgent`/`LlmCall` reasoning loop)
- **Lens:** V5 Information architecture (the flagship "ask me anything" affordance), functional correctness
- **Severity:** S0
- **Verdict:** CONFIRMED — independently reproduced by **five of six** persona agents, each typing a different literal question ("What is this app for?", "Which of my traffic sources is performing best?", "why should I trust this score", "help", "what is this"). Every single one got either an identical or near-identical canned response, not an answer to what was actually typed. The `persona-drunk` transcript captured the raw text verbatim, and it is not even well-formed JSON: `` `{"country":"US","daypart":0,"device":null,(poison, score 0.000)` `` — a JSON object literal with a stray unclosed structure, followed by plain-text `"Configure an LLM backend in LLM Settings to chat about your data."` The Config tab (per `persona-adtech-seller`/`persona-adtech-buyer`, and independently confirmed by this session's own Wave 2 Config-tab work) shows Gemini Nano/Ollama/WebLLM all "Ready" — so the fallback message is not just unhelpful, it's factually false. Two different literal questions producing byte-identical output strongly suggests the free-text input is never reaching the reasoning/LLM call at all — it's most likely falling straight through to whatever narration/status template fires when a backend probe fails or an agent step errors, not routing user text into `MyrmAgent`'s ReAct loop.
- **Expected:** typed questions reach the configured (Ready) LLM backend and get a real, well-formed natural-language answer; if a genuine backend failure occurs, the fallback message must reflect true state, not a hardcoded claim.
- **ROOT CAUSE — traced in full by a dedicated AI-engineer-lens investigation (not speculative, exact code path):**
  - **Architecture:** user text → `MyrmPanel.tsx:728` `_handleSubmit` → lazily resolves an LLM via `LlmProvider.resolve()` (`MyrmPanel.tsx:744`) → builds a `MyrmAgent` (`src/app/myrm/MyrmAgent.ts`) wrapping a self-looping Dagonizer DAG of one `MyrmStepNode` → each iteration calls `LlmCall.structured()` (`src/app/myrm/LlmCall.ts`), which does `llm.chat()` and forces a JSON-schema-constrained `MyrmStep` object (`thought`/`action`/`final`) → `MyrmCapabilityExecutor` executes any chosen capability and loops → terminates when the model emits `final`, or after `maxSteps` (6, see the full inventory below) forces termination.
  - **The exact fallback function:** the canned/malformed text is `myrmFallback()`, `MyrmAgent.ts:53-59` — a template over `state.pockets` ONLY: `` `Top pocket: ${top.pocketId} (${top.tier}, score ${top.score.toFixed(3)}). Configure an LLM backend in LLM Settings to chat about your data.` `` — it never reads `state.question`, which is exactly why it is byte-identical for every question asked.
  - **Invocation site:** `MyrmStepNode.ts:74-90` — if the model's JSON fails to parse (`step === null`) or, on the forced-final round, `step.final` is still empty/null, the loop falls back to `myrmFallback()`.
  - **The actual bug enabling this:** `LlmCall.structured()` (`LlmCall.ts:84-88`) does a **blind `JSON.parse(content) as T`** with zero shape/semantic validation — any syntactically-valid JSON is trusted as a well-formed step, including a degenerate `{thought:"...", action:null, final:null}`, which violates the "never both null" rule stated only in the prompt text, not enforced by the schema/type system. Each such degenerate round is silently absorbed (`MyrmStepNode.ts:114` pushes a corrective scratchpad note) and the loop just retries with the same huge prompt, eventually exhausting `maxSteps` and forcing the fallback.
  - **Why it happens (working hypothesis, not confirmed as THE cause but well-supported):** each round's prompt (`MyrmPrompts.step`) bundles the full persona/system prompt, a **26-capability catalog** with a nested `anyOf`-typed schema (`action: null | {capability enum, args:object}; final: null | string`), the top-25 pocket table, full conversation, and scratchpad — a lot of instruction-following surface for one JSON emission. `GeminiNanoAdapter.performChat()` correctly wires `responseConstraint` from the schema (the mechanism is real), but on-device Gemini Nano is a small model; the observed pattern (repeated degenerate/unparseable steps, converging to the same forced-final fallback every turn) is the textbook signature of a small local model failing to reliably comply with a large, `anyOf`-heavy structured-output contract across many tool choices — i.e. a capability/reliability mismatch between the probed backend and the task's actual complexity, not a config/wiring bug. So the Config tab's "Ready" status is technically accurate (the connectivity probe succeeds) but says nothing about whether the model can execute this specific multi-turn tool-planning contract.
  - **The independently-confirmed, separately-fixable reliability bug:** `myrmFallback()`'s copy unconditionally says "Configure an LLM backend" even when a backend IS configured and was invoked repeatedly (up to `maxSteps` times) — it cannot distinguish "no backend" from "backend degraded/non-compliant." This is real and fixable regardless of whether the Nano-capacity hypothesis above is the true root cause.
  - **Secondary, distinct defect found in the same investigation:** the malformed-JSON variant some personas saw (`{"country":"US","daypart":0,"device":null,(poison, score 0.000)`) is the SAME `myrmFallback()` template — the stray fragment sits exactly where `${top.pocketId}` is interpolated, meaning some pocket's `pocketId` field itself contains a stray JSON-object string instead of a clean `geo:...`-style id. That is a distinct, upstream **pocketId-construction defect**, likely in `ReifyEntitiesNode.ts`/`ProjectQuadsNode.ts` — not chased further in that pass, flagged here as its own follow-up (tentatively `F-X-19` below).
  - **Independent corroboration on the same code region:** the exhaustive Myrm-wiring-audit (see §7 below) separately found `LlmCall.structured()`'s zero-validation `JSON.parse(content) as T` and the `MyrmStep.Schema` capability enum drift (26 of 38 registered capabilities) — the SAME file/mechanism, found via a completely independent read of the code, not shared context. Two independent investigations converging on the identical root-cause file/line is strong confirmation this is real, not a misdiagnosis.
- **Remediation — two precise, scoped fixes identified (not yet applied):** (1) add real shape validation in `LlmCall.structured()` — reject steps where `action`/`final` are both null, or where `action.capability` isn't a known capability name — so degenerate-but-syntactically-valid output is treated as "unparseable" consistently with actual JSON-parse failures, forcing a real retry instead of a silent pass-through; (2) make `myrmFallback()`'s copy conditional on whether the LLM was actually invoked/degraded vs. genuinely never configured, so the message stops telling users to configure a backend that already ran 6 times. Both fixes are confined to `src/app/myrm/LlmCall.ts` and `src/app/myrm/MyrmAgent.ts` — not touched by any UI-restructure wave this session, low risk to apply. No fix has been applied yet — held pending a scope decision with the user given it reaches into pipeline/agent-reliability territory, not pure UI/IA.

### F-X-19 — pocketId field may contain a stray JSON-object string instead of a clean identifier
- **Surface:** likely `src/nodes/graphio/ReifyEntitiesNode.ts` and/or `src/nodes/normalize/ProjectQuadsNode.ts` (pocketId/geohash-derived id construction) — not yet localized to an exact line
- **Lens:** data integrity (not a V1-V6 lens)
- **Severity:** S2 — not yet confirmed as high-impact, but it's the direct cause of the malformed-JSON variant of F-Y-2's symptom, so worth resolving alongside it
- **Verdict:** PLAUSIBLE — inferred, not directly traced. Discovered as a side effect of F-Y-2's root-cause investigation: `myrmFallback()`'s template interpolates `${top.pocketId}` cleanly, so a malformed/truncated-JSON-looking chat response implies the `pocketId` value itself, not the template, contains stray JSON-shaped text.
- **Remediation:** needs a dedicated trace of pocketId construction from raw record → geohash → pocket-bucket key to find where a JSON fragment could leak into what should be a plain string id. Not chased further in the originating investigation.

### F-Y-3 — "?" help icons are decorative, non-functional, and nested inside the section-collapse button; interacting near one can silently reset active state
- **Surface:** `_AccordionSection` help-icon affordance (`LeftPanel.tsx`, the `helpContext`/"Explain this section" plumbing referenced in F-X-13)
- **Lens:** V1 Visual integrity, V3 Component quality
- **Severity:** S1
- **Verdict:** CONFIRMED — `persona-drunk` measured the icon at 14×14px, well under any touch-target minimum, nested inside the entire 248×31px section-header button whose real click target is collapse/expand — hovering produced no tooltip, and in one pass, interacting near the icon coincided with the active drilldown/timeline state silently resetting with no confirm or undo. `persona-mother` independently reported the same non-payoff: "clicking one in my test produced no visible explanation."
- **Expected:** a real, independently-hoverable/clickable help affordance (large enough touch target, not nested inside a different control's hit area) that shows explanatory text without side effects.
- **Remediation:** extract the help icon into its own `Button`/`Tooltip`-driven trigger, sized to a real touch target, outside the `CollapsibleTrigger`'s hit area (`stopPropagation` on its own click/hover is not sufficient if it's visually nested inside the same interactive element — it needs to be a structural sibling).
- **RESOLVED, plus a real bug found and fixed along the way:** the fix extracted the icon into a `Tooltip`/`TooltipTrigger`/`TooltipContent` block, now a structural sibling of `CollapsibleTrigger` (confirmed via DOM: `closest('button')` off the icon returns null; clicking/hovering it no longer toggles the section). While building it, the fixing agent discovered `src/app/ui/button.tsx`'s `Button` is a plain function component, NOT wrapped in `React.forwardRef` — so `<TooltipTrigger asChild><Button>...</Button></TooltipTrigger>` silently failed: Radix's `Slot` couldn't attach a ref to `Button`, so the Popper anchor measurement failed and the tooltip always rendered off-screen at a degenerate `(0,-156)` position regardless of the `side` prop, with no error thrown. Worked around locally by having `TooltipTrigger` render its own native `<button>` styled directly (which Radix ref-forwards correctly) instead of wrapping `Button` — `button.tsx` itself was left untouched as out of scope. **This ref-forwarding gap in `button.tsx` likely affects any other `asChild`+`Button` combination with a Radix primitive elsewhere in the app** — logged as its own finding below (F-X-37) since it's a shared-component defect, not scoped to this one fix.

### F-X-37 — `button.tsx`'s `Button` component is not `React.forwardRef`-wrapped, silently breaking any Radix `asChild` composition that needs to measure/anchor against it
- **Surface:** `src/app/ui/button.tsx`
- **Lens:** V2 Framework adherence, correctness
- **Severity:** S2 — currently only confirmed to manifest in one place (F-Y-3's Tooltip), but the failure mode is silent (no error, no console warning — the anchored element just renders at a degenerate off-screen position), making it a real risk anywhere else `Button` is used as a Radix `asChild` anchor
- **Verdict:** CONFIRMED — discovered as a side effect of fixing F-Y-3. `Button` is a plain function component; Radix's `Slot` (used by any `asChild` prop) requires the child to forward its ref to the underlying DOM node to measure/anchor Popper-positioned content (tooltips, popovers, dropdown triggers) against it. Without `forwardRef`, the ref silently attaches to nothing, and Popper-based positioning logic falls back to a degenerate default position with no thrown error — the kind of bug that's easy to miss because nothing looks "broken" in the console, only in the rendered position.
- **Expected:** `Button` forwards its ref to the underlying `<button>` element, matching the pattern most shadcn/ui-derived component libraries use specifically to support this composition.
- **Remediation:** wrap `Button` in `React.forwardRef`; grep the codebase for every other `asChild` + `Button` combination (Popover/Tooltip/DropdownMenu triggers) to check whether any of them are currently silently mispositioned the same way and just haven't been noticed yet.

### F-M-2 — Pocket Tier legend items look like clickable filter toggles but are inert
- **Surface:** `MapLegend.tsx` tier legend rows (Scale/Watchlist/Uncertain/Poison)
- **Lens:** V5 Information architecture (affordance mismatch)
- **Severity:** S2
- **Verdict:** CONFIRMED (`persona-drunk`) — colored dot + label uses the same visual language as real interactive controls elsewhere in the app; clicking does nothing.
- **Remediation:** either wire tier legend items to actually filter the map/pockets view (most valuable — every persona wanted a way to isolate/rank segments), or visually demote them to unambiguously read as a static key (remove hover/pointer affordances that imply interactivity).

### F-S-10 — Drilldown metrics are non-deterministic across repeated navigation to the same pocket
- **Surface:** `DrilldownPanel.tsx` data-fetch/render path for a single pocket's stat tiles (CPL/Spend/Approved Rate/Margin)
- **Lens:** data integrity (not a V1-V6 lens — logged here as a correctness defect surfaced by the audit)
- **Severity:** S1
- **Verdict:** CONFIRMED via two independent reproduction patterns — `persona-mother`/`persona-billionaire` both saw a single view show "No records in this pocket" directly above `MARGIN: 100.0%` (contradictory within one render); `persona-drunk` drilled into the identical pocket ("dhx"/"cake") via two different click paths and got two different results for the same empty pocket (once `MARGIN 100.0%`, once `MARGIN —`).
- **Expected:** the same pocket, queried the same way, returns the same numbers every time; an empty pocket should not compute a non-zero margin.
- **Remediation:** needs investigation — likely a stale-closure or race condition in the drilldown query/state update (margin computed from a previous pocket's data before the "no records" state fully propagates), or a divide-by-zero/default-value bug when the denominator (spend or record count) is zero. Root-cause before fixing.

### F-S-11 — Tiering classifies zero-data pockets as "Poison" (losing money) instead of "Uncertain" (insufficient data); Anomalies detector doesn't cross-check the tier scorer
- **Surface:** scoring/tiering logic (`BucketScore.derive` per `docs/STATUS.md`, or wherever tier assignment happens) and the Anomalies panel
- **Lens:** correctness — this is the single most consequential finding in this round, since it undermines the product's core value proposition (trustworthy fraud/quality scoring)
- **Severity:** S0
- **Verdict:** CONFIRMED, independently, by both `persona-adtech-seller` and `persona-adtech-buyer` — both cross-referenced the Data Gaps tab's own stated per-pocket criteria (cadence: fewer than 3 non-zero click observations; monetization: no spend + fewer than 3 CPL observations; platformTruth: no postback/reported conversion data; validity: zero lead/quality total — i.e., **no data exists yet**) against the tier badge on the same pockets, which read "Poison" ("losing money — suppress" per the tier legend's own defined meaning) instead of "Uncertain" ("not enough data yet"). In the demo dataset both agents loaded, this pattern was total: 1,590/1,590 pockets tagged Poison, 0 in Scale/Watchlist/Uncertain. The Anomalies tab simultaneously reported "No anomalies detected" against that exact 100%-poison state — the anomaly detector and the tier scorer are evidently not cross-checking each other, since a 100%-failure state is itself the anomaly.
- **Expected:** a pocket with no click/spend/postback observations should tier as Uncertain, not Poison; a tier distribution that is 100% one bucket should itself trip an anomaly/sanity check.
- **Remediation:** needs investigation — trace `BucketScore.derive`'s tier-assignment branching to find where a zero-observation pocket falls through to the Poison branch instead of the Uncertain branch (likely a missing "insufficient sample size" guard before the scoring thresholds are applied), and add a dataset-level sanity check (e.g. all-one-tier) to the anomaly detector. Root-cause before fixing — do not touch tier threshold *values* (Tier Thresholds accordion config), this is a branching-logic bug, not a miscalibrated number.

### F-B-1 — Pre-built Insights/Experiments queries return "0 rows"/"No results" despite matching data existing
- **Surface:** Insights tab pre-built query presets (e.g. "Top Poison vs Top Scale Pockets"), Experiments tab ("Creative Correlation")
- **Lens:** correctness
- **Severity:** S1
- **Verdict:** CONFIRMED — `persona-adtech-seller` ran "Top Poison vs Top Scale Pockets" and got "0 rows returned" despite (per F-S-11 above) 1,590 Poison-tagged pockets existing in the same dataset; "Creative Correlation" in Experiments also returned "No results." `persona-youtuber` independently found clicking an Insights card "silently jumps to an empty Drilldown panel" with no visible result.
- **Expected:** a query preset that names a condition known to be satisfied by the loaded data (1,590 Poison pockets) returns matching rows.
- **Remediation:** needs investigation — likely the preset's underlying SPARQL/query binds against a field or tier-value spelling that doesn't match what F-S-11's scoring path actually writes (plausible if F-S-11 and this share a root cause — e.g. the query filters for a specific tier string that scoring never emits under the current, apparently-bugged branching). Investigate together with F-S-11; may resolve as one fix.

### F-X-17 — `recharts` is a fully unused dependency; every non-map panel renders numbers as text/tables despite chart-ready data already computed
- **Surface:** app-wide — `DrilldownPanel.tsx:97-148,208-313`, `EvidenceView.tsx:98-163`, `AnomalyPanel.tsx:66-160`, `DataGapPanel.tsx:12-78`, `ExperimentsPanel.tsx:92-150`, `AskPanel.tsx:34-51`; contrast `src/orchestration/timelineQuery.ts` (real time-bucketed data, computed and then discarded) and `TimelinePanel.tsx:49-85` (uses only the bucket boundaries to drive a scrubber, never plots the bucket values)
- **Lens:** V5 Information architecture (explicit product-owner mandate: "the framework supports [visualizations]!")
- **Severity:** S2
- **Verdict:** CONFIRMED — `recharts ^3.9.0` is in `package.json` (added with the shadcn/ui primitives bundle) with **zero imports anywhere in `src/`**, confirmed by grep. Every persona independently flagged the same gap from their own angle: `persona-youtuber` rated every post-map screen "cut it" specifically for having "zero charts, zero bars, zero sparklines"; `persona-adtech-seller`/`buyer` wanted comparative/ranked views and got flat tables; `dataviz-capability-audit`'s technical sweep confirms the map/graph-explorer are the *only* rich visual-encoding surfaces in the app.
- **Remediation:** three concrete, low-effort wire-ins, each using data already computed in memory (no new plumbing): (1) a `recharts` bar chart in `DrilldownPanel`'s `GroupNode` comparing CPL/margin across sibling nodes at one depth — the values are already computed per-render; (2) a `recharts` area/line chart in `TimelinePanel` above the existing scrubber, plotting `state.timeline`'s per-bucket centroids (currently fetched and discarded after computing `range.minMs/maxMs`); (3) a grouped/diverging bar chart for `ExperimentsPanel`'s landing-page before/after approval-rate shift, replacing the generic table rows at `:114-145`.

### F-M-3 — Graph explorer's node-type color coding is fully unwired — CONFIRMED (upgraded from UNVERIFIED)
- **Surface:** Graph explorer mode legend vs. actual rendered nodes — likely `useCosmosGraph.ts`/`GraphExplorer.tsx`/`GraphLegend.tsx`
- **Lens:** V1 Visual integrity, correctness
- **Severity:** S2
- **Verdict:** CONFIRMED — originally logged UNVERIFIED (`persona-youtuber` observed it during a 6-agent shared-tab session, plausibly overplotting density from concurrent demo generations). The `exhaustive-ui-sweep` agent explicitly re-tested this on its OWN isolated browser tab specifically to control for that concurrency confound, and reproduced it cleanly: the Graph explorer legend defines 7 distinct "Node Types" colors (Offer=blue, Campaign=yellow, Click=cyan, Lead=purple, Postback=green, Quality=pink, Spend=orange) plus a separate edge-type legend (identity/derivedFrom/campaign/offer/click/transaction/lead, each with a one-line description) — but every node actually rendered on the canvas is the same uniform red/salmon color regardless of type, confirmed by zooming into a dense cluster to rule out overplotting. Size varies, color does not.
- **Remediation:** trace the node-color assignment in the Cosmos graph config/layer construction — the legend's 7-color mapping exists as data (it renders correctly in `GraphLegend`) but is evidently never applied to each node's actual render color.

### Persona findings that corroborate already-open items (no new finding — logged as evidence)
- **No orientation / no plain-English "what is this" moment** (mother, billionaire, drunk) — reinforces F-S-1 (Demo Data UX) and the broader lack of any onboarding headline; the existing `Onboarding`/`OnboardingScript` guided tour exists but every persona in this round tested cold, which is realistic — most real first-time users skip tours.
- **Jargon on the first screen** (mother, drunk: "pocket," "coref," "ant-seer," bare ISO/platform codes) — reinforces F-X-11.
- **Left-rail content clipped below the fold with no scroll affordance** (drunk: `scrollHeight` 1732px vs. 417px visible, Apply/Reset ~1200px below fold) — reinforces and sharpens F-S-6 with harder evidence than the original visual-overlap pass.
- **MultiSelect gives no selected-state feedback on the closed trigger** (buyer: "Select platforms..." label doesn't change) — needs a quick re-check against F-X-4's "N selected" collapse behavior; may be a regression or an edge case (e.g. zero-vs-some-selected labeling) not covered by the original fix.
- **No export/share/report feature anywhere** (seller: only "Download" exists, and it downloads the synthetic demo-data file, not a report) — new, but minor/aspirational rather than a defect; not scored as a finding, noted for a future backlog conversation.
- **Chat input placeholder text clipped mid-word** (drunk: "Ask Myrm about your traf") — S3 polish nit, cheap CSS fix, fold into any future MyrmPanel touch-up.

### F-Y-4 — Myrm's tool catalog scale and injected-context thinness (architecture notes from the AI-engineer audit, not defects on their own)
- **Surface:** `src/myrm/MyrmCapabilities.ts` (catalog), `src/app/myrm/MyrmPrompts.ts` (per-turn context assembly), `src/app/panels/MyrmPanel.tsx:808-814` (hard-failure catch)
- **Lens:** architecture — recorded for future tuning, not scored as a bug
- **Severity:** — (notes, not findings)
- **Observed:**
  1. Capabilities are individually well-scoped with good descriptions, but the full 26-in-one-flat-list (now confirmed 38, see §7 below) catalog with no per-turn subsetting is a lot of choice surface for a small local model to reliably navigate in one structured-output call — plausibly a contributing factor to F-Y-2.
  2. Genuine HARD failures (network error, quota exceeded, schema outright rejected by the provider) already surface honestly: `BaseAdapter.chat()` retries retryable error classes then throws; `MyrmPanel.tsx:808-814` catches this and shows the user "Sorry, something went wrong." Only the SOFT failure path (valid-JSON-but-semantically-degenerate output, per F-Y-2) is silently swallowed into `myrmFallback()` instead of being treated as a real error.
  3. RAG/retrieval: the `semantic-search` capability (`MyrmCapabilityExecutor.ts:282-303`) uses the exact same `queryClient.semantic()` infrastructure the rest of the app's Ask panel uses — not a degraded/separate path, a genuine shared-infra win. But retrieval is fully agentic (the LLM has to actively choose to call `semantic-search`); the only context ALWAYS injected into every turn regardless of what the model does is the top-25 pocket table. This connects directly to §7's finding that `MyrmState.config` is written but never read anywhere — the model is never shown current config/threshold values even when reasoning about `tune-config`-shaped requests.
- **Remediation:** none proposed yet — these are architecture observations to inform a future tuning pass (e.g. per-turn capability subsetting, richer always-injected context) alongside the F-Y-2 fix, not independently actionable bugs.

---

## 6. Findings — round 4 (specialist/technical persona audit)

> Six more specialist-lens agents drove or read the codebase cold: a pixel-obsessed
> senior product designer, a screen-reader/low-vision user, a YouTube
> affiliate-marketing content creator evaluating real business adoption (distinct
> from round 3's "youtuber" aesthetic-only review), a senior data engineer
> assessing production-readiness of the ingest pipeline, a senior AI/LLM engineer
> (see F-Y-2/F-Y-4 above for that agent's findings, folded in there since it was a
> root-cause investigation, not a general review), and a statechart-architecture
> review of the FSM layer applying the design principles publicly associated with
> David Khourshid (XState's creator) as an evaluation lens — an internal review
> exercise grounded in well-documented statechart methodology, not a claim about
> what any specific person said. Several agents independently noted the dev
> server/browser tab was shared with other concurrently-running agents in this
> session (hot reloads, state resets, another agent's test upload bleeding into a
> chat feed) — each report explicitly controlled for this by only reporting
> reproduced-or-source-confirmed findings, noted inline below where relevant.

### F-X-20 — Color-authoring system is fragmented across at least 6 different formats/color-spaces
- **Surface:** app-wide — sampled ~15 same-role elements
- **Lens:** V2 Framework adherence, V4 Theme system completeness
- **Severity:** S2
- **Verdict:** CONFIRMED — measured via `getComputedStyle().color`/`backgroundColor`, not visual impression. Six distinct color-authoring formats coexist in a single viewport: `rgb(79, 185, 171)` (primary teal), `oklch(0.58 0.015 220)` (muted text), `oklab(0.248821 -0.0101998 -0.00107305 / 0.3)` (surface fills), `color(display-p3 0 0.033 0.0227)` (text-on-primary), plain `rgba()` (legend dots), `oklch(0.14 0.015 220)` (upload dropzone background).
- **Expected:** one color space, one set of CSS custom properties (design tokens) — not four-plus separate authoring passes that were never normalized.
- **Remediation:** audit every hardcoded/inline color value app-wide and re-author through the existing `iridis`/`PalettePresets` token system in one color space (this session's `oklch`-based palette work is the natural target space).

### F-X-21 — Border-radius has two competing scales (6px standard, one 4px outlier)
- **Surface:** Upload dropzone (`border: 2px dashed`, computes `border-radius: 4px`) vs. buttons/inputs/tabs/cards (all compute `6px`)
- **Lens:** V1 Visual integrity
- **Severity:** S3
- **Verdict:** CONFIRMED, measured. A single outlier in an otherwise-disciplined scale is flagged as worse than no system at all — it breaks the ability to trust any radius on sight.
- **Remediation:** change the Upload dropzone's radius to `6px` to match the established scale.

### F-X-22 — "Primary action button" is implemented as three different components with three different specs
- **Surface:** `Download`/`Dark`/`Send` buttons (`font-size:14px`, `height:32px`, `font-weight:500`) vs. the guided-tour `Next` button (`font-size:11px`, `height:28px`, `font-weight:500`) vs. the `2D`/`3D`/`Graph` `StageModeControl` segmented tabs (`font-size:11px`, `font-weight:700`, `border-radius:0px`, `padding:6px 14px`)
- **Lens:** V2 Framework adherence, V3 Component quality
- **Severity:** S2
- **Verdict:** CONFIRMED, measured via computed style across all three groups — same visual "species" (solid teal background, `display-p3` text), three unreconciled height/type-scale/weight combinations.
- **Remediation:** consolidate to one primary-button spec (height/font-size/weight) driven by the shared `Button` component's `size`/`variant` props; the segmented `StageModeControl` can keep its distinct `border-radius:0` shape as an intentional exception if documented, but should share the same height/type-scale as the rest.

### F-X-23 — Adjacent controls in the Myrm chat dock don't share a baseline height
- **Surface:** Myrm chat dock — text input computes `height:36px`, adjacent `Send` button computes `height:32px`
- **Lens:** V1 Visual integrity
- **Severity:** S3
- **Verdict:** CONFIRMED, measured — a visible 4px vertical offset between two controls sharing one row.
- **Remediation:** align both to the same height token.

### F-X-24 — Text inputs have no visible focus indicator (accessibility + design defect, corroborates F-Y-a11y findings below)
- **Surface:** text inputs app-wide, confirmed on the demo-data seed input (`value="1337"`)
- **Lens:** V1 Visual integrity, accessibility
- **Severity:** S1 — elevated from a pure design nit because of the accessibility consequence (see F-A-1 below)
- **Verdict:** CONFIRMED, measured — focused computed style shows `outline-style: none`, and the only `box-shadow` present is a static ambient `0 1px 2px` shadow applied UNCONDITIONALLY (present whether focused or not) — not a focus ring. Focused and unfocused states are visually identical.
- **Remediation:** add a real `focus-visible` ring (the app already uses `focus-visible:ring-[3px] focus-visible:ring-ring/50` elsewhere per `SelectTrigger.tsx`/`button.tsx` — apply the same token to the base `Input` component).

### F-X-25 — Pixel-perfect audit positives (do not regress)
- **Surface:** transitions app-wide; section-header/slider-label type spec
- **Lens:** V1 Visual integrity
- **Severity:** — (pass, recorded so future work doesn't regress it)
- **Verdict:** PASS — transition timing is genuinely consistent (`0.15s cubic-bezier(0.4,0,0.2,1)` sampled across multiple components); section headers and slider labels share one correct, disciplined spec (10px / 600-weight / 1px letter-spacing / oklch-muted color) everywhere sampled. Legend swatch `align-items:flex-start` against two-line label+caption text is intentional/correct (dot aligns to line-1 cap-height), not a bug.
- **Note:** the auditing agent also observed the theme system visibly hot-reloading mid-audit (dev server dropped twice, a "Light" toggle appeared and highlighted itself without changing `--background`) and correctly attributed this to concurrent in-flight work on `ThemePreference.ts`/`PalettePresets.ts` (untracked files at audit time) rather than counting it against the verdict — good judgment call, noted for the record.
- **Overall verdict from this audit:** "reads as *assembled*, not *designed* — individual screens have clearly had craft attention in isolation, but nobody has ever opened two panels side by side and asked 'do these agree with each other.'"

### F-A-1 — All 8 range sliders are unlabeled to screen readers; entire demo-data-generation and scoring-tuning workflow is non-visually unusable
- **Surface:** every `<input type=range>` and the new `DualSlider` primitive, app-wide (Total rows, Geo cluster prob, Geo tier bias, Anchor jitter, Approval Tier A/B, all scoring/tuning weights, plus the min/max range pairs)
- **Lens:** accessibility (new area — see note on schema below)
- **Severity:** S0 — blocks task completion, not just degrades it
- **Verdict:** CONFIRMED via direct DOM inspection — all 8 on-screen `<input type=range>` elements at audit time had null `aria-label`/`aria-labelledby` and empty `id`; confirmed via source that `DemoDataPanel.tsx`'s `<Label>` renders as a flex sibling of the input, never `htmlFor`-linked or wrapping it, and `DualSlider.tsx` (at the time of this audit) had no `aria-label` prop ever passed by any caller. Every slider announces to a screen reader only as "slider, 0.8" with zero indication of what it controls. **Remediated for all 6 `DualSlider` (min/max-pair) instances during this session**: `DualSlider.tsx` gained an optional `thumbLabels?: readonly string[]` prop mapping to per-thumb `aria-label`, plus a top-level `aria-label` on the slider group itself. All 6 pairs now carry both: `DemoDataPanel.tsx`'s Empty rate/Payout/Revenue (verified via `document.querySelectorAll('[data-slot="dual-slider"]')` showing all 3 labeled, then extended with per-thumb `thumbLabels` — e.g. "Empty rate minimum"/"Empty rate maximum" — to close the loop fully), and `LeftPanel.tsx`'s Duplicate-Detection confidence band/Batch size/Retention cap (verified live: each thumb announces distinctly, e.g. "Review threshold"/"Auto-match confidence"). **Still unremediated**: every remaining single-handle `<input type=range>` app-wide — `DemoDataPanel.tsx`'s Total Rows/Geo Cluster Prob/Geo Tier Bias/Anchor Jitter/Approval Tier A/Approval Tier B, `LeftPanel.tsx`'s AI Verification threshold and all 7 Signal-weight sliders, Source Evaluation's several sliders, Tier Thresholds' 3 floors. This is now a smaller, well-scoped remaining task, not the full original 8-plus-6-pairs scope.
- **Expected:** every range control has a real accessible name describing what it controls.
- **Remediation:** systematic pass adding `aria-label`/`aria-labelledby` to every remaining `<input type=range>` and `DualSlider` instance app-wide, not just the 3 already fixed.

### F-A-2 — Near-empty heading structure; screen-reader "jump by heading" navigation surfaces almost nothing
- **Surface:** entire page
- **Lens:** accessibility
- **Severity:** S1
- **Verdict:** CONFIRMED — only 2 real `<h*>` elements exist on the whole page (H4 "Pipeline", H3 "Ask Myrm"), no `<h1>` at all. Every visible section label (Upload, Demo Data, Target Countries, Pocket Tiers, Data Gaps, Tuning, etc.) is a styled `<div>`/`<span>`, not a heading.
- **Remediation:** promote section/panel titles to real semantic headings at an appropriate level (likely `h2`/`h3` for accordion/panel titles, `h1` for the app's own title if one is ever added) without necessarily changing their visual styling (headings can be styled to look identical to the current divs).

### F-A-3 — Bottom result-tab bar has no ARIA tab semantics, inconsistent with Myrm's own correctly-built tabs
- **Surface:** `App.tsx` bottom-drawer tab bar (Pockets/Insights/Drilldown/Rejects/Data Gaps/Anomalies/Experiments) vs. `MyrmPanel.tsx`'s Chat/Config/Reasoning tabs
- **Lens:** accessibility, V2 Framework adherence
- **Severity:** S2
- **Verdict:** CONFIRMED — the bottom bar is 7 plain `<button>` elements with no `role=tab`/`role=tablist`/`aria-selected`. `MyrmPanel.tsx`'s own tabs correctly use Radix `tablist`/`tab`/`aria-selected`/`aria-controls` — the app already has the correct pattern available, it's just not applied consistently.
- **Remediation:** rebuild the bottom-drawer tab bar on the same Radix `Tabs` primitive `MyrmPanel.tsx` already uses (ties into F-S-2's broader "Experiments shouldn't be a flat 7th tab" IA finding — worth doing together).

### F-A-4 — Theme/palette selector announces only its current value, not its purpose
- **Surface:** `_ThemeSwitcher`'s palette `Select` (role=combobox button)
- **Lens:** accessibility
- **Severity:** S3
- **Verdict:** CONFIRMED — announces only "Ocean"/"Leadography" (the current value) with no accessible label indicating "this picks a color palette."
- **Remediation:** add an `aria-label="Color palette"` (or equivalent) to the trigger.

### F-A-5 — Two unlabeled `<aside>` landmarks are indistinguishable via landmark navigation
- **Surface:** the left config rail and the right Myrm panel, both rendered as `<aside>`
- **Lens:** accessibility
- **Severity:** S2
- **Verdict:** CONFIRMED — neither has `aria-label`, so a screen-reader user navigating by landmark hears "aside, aside" with no way to tell which is which.
- **Remediation:** add distinguishing `aria-label`s (e.g. "Configuration" and "Myrm assistant").

### F-A-6 — Muted gap-description text sits right at the WCAG AA contrast edge, needs precise verification
- **Surface:** Data Gaps panel description text, `oklch(0.58 0.015 220)` on near-black background
- **Lens:** accessibility
- **Severity:** S3 (flagged for verification, not yet a confirmed failure)
- **Verdict:** PLAUSIBLE — computed to approximately 4.8:1 against the WCAG AA 4.5:1 normal-text threshold — passing but with very little margin, worth verifying precisely (exact luminance calc) rather than treating as a clear pass.
- **Remediation:** verify with a real contrast-ratio calculation; if it's genuinely marginal, darken the background or lighten the text slightly for a safer margin.

### F-A-7 — Accessibility audit positives (do not regress)
- **Surface:** app-wide
- **Lens:** accessibility
- **Severity:** — (pass, recorded so future work doesn't regress it)
- **Verdict:** PASS — accordion sections use real `<button aria-expanded>`; the Gzip checkbox is correctly `<label for>`-linked; `MultiSelect` (platforms/countries) is built on Radix `DropdownMenu` with `menuitemcheckbox`/`aria-checked` — keyboard/AT-usable, though semantically a "menu" rather than a "listbox" (a minor semantic mismatch, not a defect); `MyrmPanel.tsx`'s Chat/Config/Reasoning is a correct Radix tablist; Data Gaps and Pockets panels render real DOM text for dense data (only 1 `<canvas>` exists on the whole page — the map itself — so text alternatives are the default, not the exception).
- **Overall verdict from this audit:** "A screen-reader-only user could open Pockets and hear real text like 'Poison — losing money, suppress,' but could not configure or generate the dataset first — every slider shaping it is an unlabeled mystery control — and has no heading structure to navigate by. They'd need sighted help or heavy trial-and-error to get from a blank app to understanding a 'Poison' pocket."

### F-X-26 — MultiSelect platform picker has a confirmed, reproducible interaction bug in normal mouse use (elevates the round-3 "needs re-check" note)
- **Surface:** `src/app/ui/MultiSelect.tsx`, platform picker in `DemoDataPanel.tsx`
- **Lens:** V3 Component quality
- **Severity:** S1 — elevated from S2 given three independent reproductions
- **Verdict:** CONFIRMED, 3x independently (round 3's `persona-adtech-buyer` first flagged "no selected-state feedback"; this round's `persona-youtube-adopter` reproduced it in detail: "selections don't visibly check, the trigger label doesn't reflect what's selected, and picking a second platform right after the first mis-hit a different item because the panel reflows between clicks — I never reliably got a two-vendor demo dataset going"; `wave2-demodata-schemamapping` independently reported being unable to get the same MultiSelect to cooperate with either coordinate clicks or synthetic pointer events during its own Wave 2 verification pass, attributing the flakiness to concurrent re-renders). This is now a confirmed defect, not a re-check item.
- **Expected:** reliable, stable multi-select interaction — a selection should register immediately and visibly, and the panel should not reflow in a way that causes a subsequent click to land on the wrong item.
- **Remediation:** needs investigation — check `MultiSelect.tsx` for what causes the trigger/panel to reflow between selections (likely a full re-render triggered by the parent's state update reordering the option list, or a missing `key` causing React to remount rather than update items in place).

### F-P-1 — YouTube-adopter persona: onboarding narration is the product's strongest asset; adoption blocked entirely by broken demo moments, not by the core idea
- **Surface:** onboarding tour (`Onboarding`/`OnboardingScript`), data persistence, vendor list
- **Lens:** V5 Information architecture / product-market framing (new area code `P` — product/adoption persona findings, distinct from the V1-V6 design lenses)
- **Severity:** — (positive finding, recorded for completeness per the "spare nothing" mandate)
- **Verdict:** CONFIRMED POSITIVE — the guided tour auto-loads "Google Ads + Everflow" and states the core pitch aloud: "downstream approved value doesn't match upstream reported value" — exactly matching this persona's real mental model (ad spend vs. affiliate network payouts) and independently rated "the best copy in the product." Also positive: demo data persisted across reloads with zero action from the user ("trust-building"), and the vendor list (CAKE, Everflow, GoHighLevel, HubSpot, Klaviyo, Mailchimp, Meta Ads) was rated as showing real, credible domain knowledge of this persona's actual tool stack. The Insights tab's preset question framing ("Cheap but Rotten Sources," "Platform Metrics Lie — Campaign Audit," "Spend with No Downstream Postback") was independently rated as "exactly the story beats I'd want" — validating the IA/copy direction even though the underlying query execution is broken (F-B-1/F-B-2).
- **Verdict from this persona, verbatim:** "I would not start using this for my own business today, and I would not film a video about it — not because the idea is bad (it's genuinely a good hook), but because every moment I'd actually demo on camera (the fraud insight, the chat assistant, picking my own platforms) is currently broken or empty. Revisit once the flagship insight returns real rows, the platform picker is reliably clickable, and the assistant answers plain questions without extra setup." This is a direct, load-bearing signal that F-B-1/F-B-2, F-X-26, and F-Y-2 are jointly the highest-leverage fixes for product adoption specifically — not just individually-scored defects.
- **Remediation:** none — this is a positive/framing finding. Its practical implication is captured in the verdict above: fixing F-B-1/F-B-2 + F-X-26 + F-Y-2 together is what unlocks this persona's adoption, more than any individual IA/visual polish item in this backlog.

### F-B-2 — "Platform Metrics Lie — Campaign Audit" is a SECOND Insights preset confirmed returning 0 rows, making F-B-1 systemic across multiple presets
- **Surface:** Insights tab preset queries
- **Lens:** correctness
- **Severity:** S1 (folds into F-B-1's existing S1, sharpens its scope)
- **Verdict:** CONFIRMED — `persona-youtube-adopter` independently ran "Platform Metrics Lie — Campaign Audit" (a DIFFERENT preset than round 3's "Top Poison vs Top Scale Pockets") on the same class of dataset and got 0 rows despite it being, in that persona's words, "the single most shareable 'gotcha' this tool could show me." Combined with F-B-1, at least 2 of the Insights presets are confirmed broken, suggesting the underlying cause is systemic (shared query infrastructure or shared upstream data dependency) rather than preset-specific.
- **Remediation:** investigate together with F-S-11/F-B-1 as originally scoped — this new data point should be included in that investigation's repro set.

### F-D-1 — Ingest pipeline has zero error-surfacing path; a mid-batch failure in the new CorefStage would hang the UI forever with no user-visible error
- **Surface:** `src/orchestration/worker.ts:2003` (`void Upload.handle(msg, ctx)`, no `.catch()`), `src/orchestration/CorefStage.ts`'s per-record loop (~lines 107-133, no try/catch around `candidateIndex.findCandidatesById`), `src/app/worker/protocol.ts` (zero `error` message type exists, confirmed via grep)
- **Lens:** production-readiness / correctness (new area — data-engineering)
- **Severity:** S1 — real production-readiness gap, most severe finding from the data-engineer audit
- **Verdict:** CONFIRMED — structured logging and timing spans wrap every stage including the newly-added `CorefStage` (`CorefStage.ts:99-101,148-153`), but the dispatcher (`worker.ts:2003`) calls the handler with `void` and no `.catch()`, there is no top-level try/catch in `IngestAndPost.run`, and `Protocol`'s worker-to-UI message union has zero `error`/`ingest:error`-shaped variant anywhere (confirmed via grep, zero hits). `CorefStage.run`'s per-record loop only guards the initial `connect()` call — if `findCandidatesById` throws mid-batch (a real possibility against any real vector store under load or transient failure), the promise rejects unhandled: ingest silently dies, `embed:complete` never posts, and the UI's progress indicator hangs forever with zero telemetry and zero user-visible error.
- **Expected:** any pipeline-stage failure surfaces as a real, user-visible error state (a toast, a stalled-with-explanation UI state) and is logged with enough context to debug, not an infinite silent hang.
- **Remediation:** add `.catch()` at the `Upload.handle` dispatch site (or wrap `CorefStage`'s per-IRI query in try/catch and count/report failures instead of throwing), plus a real `ingest:error` (or similar) protocol message type wired through to a UI-visible state. Currently untested at this exact failure point too (see F-D-2).

### F-D-2 — CorefStage's production wiring (the worker.ts call site) has no test coverage of the failure-degradation path
- **Surface:** `tests/unit/coref-stage-e2e.test.ts` (tests the stage in isolation, well) vs. `tests/unit/ingest-e2e.test.ts` (never mentions coref at all)
- **Lens:** testing rigor
- **Severity:** S2
- **Verdict:** CONFIRMED — `coref-stage-e2e.test.ts` is genuinely good (real vectors, asserts through the actual `LineageQuery` path the UI uses, has a documented regression test for the F-X-16 wrong-collection bug). But the NEW wiring into `worker.ts`'s `IngestAndPost.run` (the orchestrator swap) is untested at the production call-site level — specifically, F-D-1's failure-degradation path has zero coverage.
- **Remediation:** add a test exercising the real `worker.ts` ingest flow with a `CorefStage` failure injected mid-batch, asserting the pipeline degrades gracefully (once F-D-1 is fixed) rather than hanging.

### F-D-3 — Data-engineering audit positives (production-grade patterns, don't regress)
- **Surface:** ingest trust boundary, schema validation, IRI minting, scale-awareness documentation
- **Lens:** production-readiness
- **Severity:** — (pass, recorded so future work doesn't regress it)
- **Verdict:** PASS — `DecodeEdgeGuardNode.executeOne` runs junk-string coercion, default-fills, then non-throwing validation; failures push a structured `RejectCapture` to a real, queryable dead-letter graph (`RejectsGraph.ts`) with reason/stage/raw-row/timestamp — genuinely debuggable without printf archaeology. Schema validation happens once at the boundary and is trusted downstream (standard, defensible pattern). `IriMint.forRecord` hashes required fields + `sourceFileId`/`sourceRowNumber` via deterministic FNV-1a 64-bit — re-ingesting the same file twice yields the same IRIs (idempotent), throws on missing required fields rather than minting a collision-prone id (minor caveat: FNV-1a 64-bit has nonzero collision probability at very high volume, acceptable at demo/mid-scale). `docs/FUTURE.md` candidly documents the in-memory-vector-store/single-tier-graph-store scale limits as known future work, not silently deferred. 14 real `*-e2e.test.ts` files run against real stores, not mocks.
- **Overall verdict from this audit:** "demo-only right now" — the trust boundary, schema discipline, and idempotent identity are production-grade as-is; F-D-1 (unhandled-rejection path) combined with F-D-2 (missing coverage of that exact path) is what blocks a real production data source today.

### F-T-1 — Top-level app state is flag-soup with at least one reachable impossible-state gap (`variant` vs. `stage.phase` disagreement)
- **Surface:** `src/app/machine/AppStateType.ts:42-142` (the ~50-field flat state object), `src/app/machine/AppMachine.ts:117-118` (`AGGREGATE_DELTA` handler)
- **Lens:** architecture — statechart-design-principles lens (see §6 header note on methodology)
- **Severity:** S2
- **Verdict:** CONFIRMED, reachable — `variant` (`empty|ingesting|ready`) and `stage.phase` (`idle|loading|reifying|embedding|ready`) are separately-mutated lifecycle fields. `AGGREGATE_DELTA` flips `variant` to `'ready'` the instant any pocket arrives (`AppMachine.ts:117-118`), independent of `stage.phase`, which can still be `'loading'/'reifying'/'embedding'` at that same moment since pockets stream in mid-pipeline. `variant:'ready'` + `stage.phase:'loading'` is a reachable, type-permitted combination — two competing "is data ready" signals that can disagree, and nothing in the type system prevents it.
- **Expected:** by statechart-design principles, a system's readiness should be modeled as one closed set of named states, not two independently-mutated fields that can desynchronize.
- **Remediation:** needs investigation into whether `variant` should be derived FROM `stage.phase` (or vice versa) rather than independently written, or whether they should be unified into one discriminated `status` field.

### F-T-2 — `MyrmStep.Schema`'s `action`/`final` fields are independently nullable; the "never both null" invariant lives only in a prose comment, not the type
- **Surface:** `src/myrm/MyrmStep.ts:37-101` (`action: null | {...}`, `final: null | string`, with the invariant stated as prose at line 21), `src/app/myrm/MyrmStepNode.ts:92-97` (`executeOne`, resolves ambiguity defensively by checking `final` before `action`)
- **Lens:** architecture — statechart-design-principles lens
- **Severity:** S2 — directly relevant to F-Y-2's root cause (this exact ambiguity is part of why degenerate LLM output gets silently absorbed)
- **Verdict:** CONFIRMED — the schema declares both fields independently nullable and documents "never emit both non-null or both null simultaneously" only in a doc-comment string, not enforced structurally. The consumer (`MyrmStepNode.executeOne`) resolves this defensively (checks `final` first, silently drops `action` if both are somehow set) — direct evidence the impossible state IS anticipated by the author but not structurally prevented, which is the textbook statechart critique.
- **Expected fix shape (structural, not full code):** collapse into a real discriminated union: `{thought, step: {kind:'action', capability, args} | {kind:'final', answer}}` — makes the "exactly one of these" invariant a compile-time guarantee instead of a runtime hope.
- **Remediation:** restructure `MyrmStep.Schema`/`MyrmStep.Type` as above; update `MyrmStepNode.ts` and `LlmCall.ts`'s JSON-schema construction to match. Should be done alongside F-Y-2's `LlmCall.structured()` validation fix, since both touch the same degenerate-output problem.

### F-T-3 — `AppMachine.ts` silently swallows reducer exceptions instead of surfacing invalid transitions
- **Surface:** `src/app/machine/AppMachine.ts:735-743`
- **Lens:** architecture — statechart-design-principles lens
- **Severity:** S2 — plausible contributing factor to multiple "silent reset" symptoms reported by round-3 personas (dataset resetting to 0/10,000, drilldown state resetting near the help icon)
- **Verdict:** CONFIRMED — the dispatch wraps `reduce()` in a try/catch that logs to console and otherwise discards the exception, masking an invalid/illegal transition rather than surfacing it — the opposite of the statechart principle that illegal transitions should be explicit (rejected/logged loudly), not caught-and-forgotten. Related, from the same audit: **every event has an unconditional reducer handler — there are no guards anywhere in `AppMachine.ts`**. Statecharts use guards specifically to make "this event doesn't apply in the current state" an explicit, inspectable condition rather than either silently no-op'ing or (as here) relying on a catch-all try/catch to paper over whatever happens when an event fires somewhere it logically shouldn't.
- **Remediation:** needs investigation into what currently throws inside reducers in practice (if anything does, in normal operation) — if reducers are expected to be total/pure and never throw, this catch is dead defensive code masking real bugs when it does fire; if some legitimate edge case is expected to throw, that case should be modeled as an explicit rejected-transition state instead. Consider adding guards to the reducer map for the specific events where state-dependent validity matters (e.g. don't allow `RETUNE` while `stage.phase` is mid-ingest) rather than leaving every transition unconditionally accepted.

### F-T-4 — Orthogonal UI concerns are flattened onto one state object; the FSM's own enter/exit lifecycle primitive is underused
- **Surface:** `AppStateType.ts` (ingest phase, evidence-load state, timeline playback, map mode, sidebar/command UI all as flat top-level fields), `src/app/runtime/LoggingInterpreter.ts:66-109`, the underlying `@studnicky/fsm` `StateMachine` base (`node_modules/@studnicky/fsm/dist/StateMachine.d.ts:11-16`, supports variant-keyed `onEnterState`/`onExitState`/`onTransition` hooks)
- **Lens:** architecture — statechart-design-principles lens
- **Severity:** S3
- **Verdict:** CONFIRMED, but judged low-impact for this app's size — several sub-domains DO already have well-formed closed unions individually (`EvidenceLoadStateType`, `StagePhase`, `PlayState`, `AppVariant`, each with only relevant fields per variant — good discipline in isolation), but none of them participate in the machine's enter/exit lifecycle hook, which is only wired at the single top-level `variant` granularity. Full XState-style parallel regions are judged probably overkill for this app's actual complexity, but promoting `stage`/`evidence`/`playState` under the same enter/exit lifecycle "would cost little and buy real observability parity."
- **Remediation:** low priority — optional structural improvement, not a defect.

### F-T-5 — Statechart audit positives (genuine strengths, do not regress)
- **Surface:** `AppEvent.ts`, `AppMachine.ts`'s dispatch-map reducers, `tests/unit/camera-control-fsm.test.ts`, `src/app/myrm/MyrmAgent.ts`'s step-loop bounding
- **Lens:** architecture — statechart-design-principles lens
- **Severity:** — (pass, recorded so future work doesn't regress it)
- **Verdict:** PASS — `AppEventType` is a genuine discriminated union (one literal `type` per variant); `AppMachine.ts` uses a `ReducerMapType` dispatch map (one key per event type) — matching this repo's own λ TypeScript standard (dispatch maps over switch chains) — not a switch statement; reducers are pure `(state, event) => {state, effects}` with actions/effects deferred as data for a separate interpreter, exactly the actions-as-data separation statechart design calls for. `tests/unit/camera-control-fsm.test.ts` calls `machine.reduce()` directly and asserts resulting state fields — genuine reducer/transition-level testing, not black-box-only E2E, a real strength. Myrm's own agent loop (`MyrmAgent.build`, `src/app/myrm/MyrmAgent.ts:83-87`) wires an explicit two-node DAG (self-loops on `'step'`, terminates on `'done'`) with a hard step-budget guaranteeing termination — genuinely state-machine-shaped and bounded at the loop level; the flag-soup risk found by this audit is confined to the leaf payload (`MyrmStep`, F-T-2), not the loop structure itself.
- **Overall verdict from this audit:** "well-formed in spirit at the event/dispatch layer and in most sub-domain slices, but the top-level state object is flag-soup with at least one live, reachable impossible-state gap — not yet a fully statechart-safe design."

---

## 7. Findings — exhaustive Myrm wiring & app-wide dead-code forensics

> Following an explicit "spare nothing" mandate, three agents did exhaustive
> (not sampled) inventories: every field/capability/action in the Myrm
> subsystem cross-checked against real usage sites, and every FSM
> field/event/config-field/protocol-message/exported-symbol in the rest of the
> app checked for dead/orphaned status. Both used real, whole-tree grep
> evidence for every claim — including re-verifying an initial naive-grep pass
> that produced false negatives for destructured-field reads, a genuine
> methodology correction worth noting for future dead-code sweeps in this
> codebase (dot-notation grep alone misses `const { field } = state`
> destructuring, which is this codebase's dominant read pattern).

### F-Y-5 — `MyrmStep.Schema`'s capability enum is stale: 26 of 38 registered capabilities, not currently a hard runtime block but a real, growing type/registry drift
- **Surface:** `src/myrm/MyrmStep.ts:50-77` (`action.capability` enum + doc comment claiming "26 registered capabilities"), `src/myrm/MyrmCapabilities.ts` (actual registry, 38 entries: 12 queries + 26 commands)
- **Lens:** correctness / type-safety
- **Severity:** S2
- **Verdict:** CONFIRMED — 12 capabilities are missing from the enum: `fit-view`, `focus-pocket`, `pan-view`, `zoom-view`, `set-bottom-tab`, `set-daypart`, `toggle-trips`, `set-theme`, `confirm-source`, `confirm-mapping`, `set-llm-backend`, `recheck-llm-backends`. Traced whether this is enforced at the wire level (it determines severity): `node_modules/@studnicky/dagonizer/dist/adapter/OpenAiCompatibleAdapter.js:182-184` (groq/cerebras/mistral/openrouter) only sends `response_format: {type:'json_object'}` — the schema/enum itself is never transmitted; the Anthropic adapter declares `jsonMode:false` and never references `outputSchema` at all; `LlmCall.structured()` does zero client-side validation (see F-Y-2). So the enum is NOT currently a hard block — the model still learns all 38 capabilities via `MyrmPrompts.catalog()` (which iterates the full registry, not the enum), and if it emits an enum-excluded capability name, nothing stops `MyrmCapabilityExecutor.execute()`/`MyrmActions.toEvents()` from keying on the raw string against their full 38-entry maps and executing it anyway. BUT: (a) `MyrmStep.Type['action']['capability']`'s TS type is a union of only 26 literals — the type system is silently lying about what's possible; (b) several backends already declare `structuredOutput:true`/`jsonMode:true` — if enforcement is ever tightened to use those for real grammar-constrained decoding, these 12 capabilities go from "probably reachable" to "hard-blocked" overnight, silently, with no test that would catch it.
- **Remediation:** add the 12 missing names to the enum array; correct the doc comment's "26" to "38."

### F-Y-6 — `confirm-source`/`confirm-mapping` are built but functionally unreachable via chat — "looks done, isn't"
- **Surface:** `src/app/myrm/MyrmCapabilityExecutor.ts:51-101` (`ConfirmSourceArgs.resolve`, `ConfirmMappingArgs.resolve`, `confirmArgsResolvers` — real, non-stub code defaulting `uploadId`/`model`/`mapping` from pending state), `src/app/myrm/MyrmPrompts.ts:114-134` (`step()`, never surfaces `state.pendingSourceConfirm`/`pendingSchemaMapping` as grounding context)
- **Lens:** correctness / dead-but-built functionality
- **Severity:** S2
- **Verdict:** CONFIRMED — two compounding gaps make this path dead: (1) both capabilities are excluded from the `MyrmStep.Schema` enum (F-Y-5); (2) even if a user tried, `MyrmPrompts.step()` never tells the LLM a confirmation is pending unless the user restates the upload details themselves from memory. The REAL, working path is the direct UI buttons — `SourceConfirmPanel.tsx:82` and `SchemaMappingPanel.tsx:101` dispatch `CONFIRM_SOURCE`/`CONFIRM_MAPPING` directly, fully bypassing Myrm.
- **Remediation — two options, needs a decision:** (a) make it real — surface `state.pendingSourceConfirm`/`pendingSchemaMapping` in the step prompt as a new grounding block, and fix the enum (F-Y-5) so the LLM can actually choose these capabilities; or (b) if a chat-driven confirm flow was never intended, delete `ConfirmSourceArgs`/`ConfirmMappingArgs` and the two registry entries as intentionally-scoped-out. As-is (built but unreachable) is explicitly called out as the worst of the three options.

### F-Y-7 — Reasoning tab is half-blind: renders `thought` + capability name only, never the actual args or the observation/result that justified the next step
- **Surface:** `src/app/panels/MyrmPanel.tsx:1051-1066` (Reasoning tab render), `src/app/myrm/MyrmStepNode.ts:106,110` (args passed to executor; observation pushed to scratchpad), `src/app/myrm/MyrmAgent.ts:47-51` (`RunOutputType` — exposes only `answer`/`events`/`transcript`, no scratchpad)
- **Lens:** V5 Information architecture (debugging/audit surface), observability
- **Severity:** S2
- **Verdict:** CONFIRMED — two pieces of data the agent loop genuinely computes are never surfaced: `step.action.args` (which pocketId, which config patch, etc. — live functionally, passed straight to the executor, but never rendered); and the capability's observation/result string (produced by `MyrmCapabilityExecutor.execute()`, pushed to `state.scratchpad`, fed into the NEXT step's prompt via `MyrmPrompts.scratchpadBlock`) — but `RunOutputType` never exposes scratchpad at all, so it's discarded after the run completes and never reaches the UI. A user watching Reasoning sees "thought → capability-name" with zero visibility into what data actually came back.
- **Remediation:** add `scratchpad: readonly string[]` to `RunOutputType` (or extend transcript entries with a post-hoc `observation` field) and render it under each step in the Reasoning tab.

### F-Y-8 — `MyrmState.config` is written but has zero read sites anywhere; the LLM can never ground a config-aware suggestion in the current value
- **Surface:** `src/app/myrm/MyrmState.ts:66` (write site, `state.config = init.config`)
- **Lens:** correctness / dead-input state
- **Severity:** S2 — directly undermines the `tune-config` capability's usefulness (connects to F-Y-4's "thin injected context" note)
- **Verdict:** CONFIRMED — exhaustively grepped across `src/app/myrm/*` and `src/myrm/*`; only the assignment exists, zero reads. The field's own doc comment claims it's for "grounding tool suggestions and tune-config previews," but the LLM is never shown current config/threshold values, so a suggestion like "raise scaleFloor from its current value" is structurally impossible — the model has no way to know the current value.
- **Remediation:** add a config summary block to `MyrmPrompts.step()`.

### F-Y-9 — `maxSteps` reads like a per-run tunable knob but is a hardcoded constant
- **Surface:** `src/app/myrm/MyrmState.ts:58` (default 6), `src/app/myrm/MyrmStepNode.ts:63` (`forceFinal` check), `src/app/myrm/MyrmAgent.ts:37-45` (`RunInputType` has no `maxSteps` field)
- **Lens:** correctness / minor architecture nit
- **Severity:** S3 — not a bug, flagged for clarity
- **Verdict:** CONFIRMED — `MyrmState.create()` never overrides the default; there's no path to configure it per-run despite its shape suggesting it should be tunable (e.g. from `ConfigEntity`).
- **Remediation:** none required; either make it genuinely configurable or rename/document it clearly as a fixed constant to stop it reading as a knob.

### F-Y-10 — Full MyrmState field inventory (13 fields, exhaustively cross-checked) — recorded for completeness
- **Surface:** `src/app/myrm/MyrmState.ts`
- **Lens:** completeness record, not individually severity-scored beyond F-Y-6/F-Y-8/F-Y-9 above
- **Verdict:** the following classification is the full inventory, LIVE fields listed for completeness so future audits don't need to re-derive it: `question` (LIVE, write MyrmState.ts:71, read MyrmPrompts.ts:125), `conversation` (LIVE, write :67, read MyrmPrompts.ts:123), `pockets` (LIVE, write :70, read MyrmPrompts.ts:128 + MyrmCapabilityExecutor.ts:250,314-322 + MyrmStepNode.ts:99), `config` (**DEAD-INPUT**, F-Y-8), `anomalies` (LIVE, write :65, read MyrmCapabilityExecutor.ts:230-237), `pendingSourceConfirm` (**DEAD-INPUT**, F-Y-6, write :68, read only inside the gated `ConfirmSourceArgs.resolve`), `pendingSchemaMapping` (**DEAD-INPUT**, F-Y-6, write :69, read only inside the gated `ConfirmMappingArgs.resolve`), `scratchpad` (LIVE internally but never escapes one run, F-Y-7, write MyrmStepNode.ts:79,110,114, read MyrmPrompts.ts:131), `transcript` (LIVE, write MyrmStepNode.ts:83, read MyrmAgent.ts:122 + MyrmPanel.tsx:873,882,1052,1054), `emittedEvents` (LIVE, write MyrmCapabilityExecutor.ts:393, read MyrmAgent.ts:121 + MyrmPanel.tsx:878), `stepCount` (LIVE, internal loop counter only, MyrmStepNode.ts:63,65), `maxSteps` (LIVE but not externally configurable, F-Y-9), `finalAnswer` (LIVE, write MyrmStepNode.ts:76,86,93, read MyrmAgent.ts:120).
- **Capability registry cross-check:** all 38 capabilities (12 queries + 26 commands) have real, non-stub handlers — zero stub/"not implemented" branches found anywhere. The 12 queries are all in `MyrmCapabilityExecutor.queryHandlers` and all enum-reachable. Of the 26 commands (all in `MyrmActions.dispatch`, all building real `AppEventType[]`), 14 are enum-reachable (`navigate`, `select`, `open-drilldown`, `set-group-by`, `set-map-mode`, `show-insight`, `show-search`, `tune-config`, `set-thresholds`, `retune`, `export-download`, `run-experiment`, `generate-demo`, `set-gen-config`) and 12 are enum-excluded (F-Y-5's list).
- **AppState/AppEvent Myrm-integration cross-check:** the entire Myrm-touching slice of the app FSM — `myrmContextTurns`, `myrmExplainRequest` state fields, and the `MYRM_CONTEXT`/`MYRM_LOAD_CONTEXT`/`MYRM_SAVE_TURN`/`MYRM_CLEAR_CONTEXT`/`MYRM_EXPLAIN`/`CLEAR_MYRM_EXPLAIN` event family (6 events, 2 state fields) — is **fully clean, zero findings**, every dispatch/reducer/read site confirmed live end-to-end. Recorded as a positive: not everything in this subsystem is broken, this specific slice is a model example of correct wiring.

### F-X-27 — `ui.sidebarOpen` / `SET_SIDEBAR` — dead state field and dead event, paired, no consumer on either end
- **Surface:** `src/app/machine/AppStateType.ts:138` (state field), `src/app/machine/AppEvent.ts:115` (event), `src/app/machine/AppMachine.ts:630-632` (reducer branch), `AppMachine.ts:91` (init)
- **Lens:** dead code
- **Severity:** S3
- **Verdict:** CONFIRMED — reducer branch exists and is exercised by nothing; zero dispatch sites anywhere in `src/`; zero read sites of `state.ui.sidebarOpen` anywhere. No collapsible-sidebar UI exists at all.
- **Remediation:** either build the sidebar-collapse toggle this was evidently scaffolded for (a button in `LeftPanel.tsx`'s header reading `state.ui.sidebarOpen` to conditionally collapse the `<aside>` in `App.tsx:37`), or remove the dead field/event/reducer branch if no longer wanted.

### F-X-28 — `ui.commandOpen` / `SET_COMMAND_OPEN` — dead state field and dead event, paired; no command-palette component exists anywhere in the codebase
- **Surface:** `src/app/machine/AppStateType.ts:137`, `src/app/machine/AppEvent.ts:116`, `AppMachine.ts:569-571`
- **Lens:** dead code
- **Severity:** S3
- **Verdict:** CONFIRMED — same dead-on-both-ends pattern as F-X-27; additionally confirmed via grep that no `CommandPalette`-shaped component exists anywhere in the codebase at all — this isn't a wiring gap between existing pieces, a whole intended feature (a Cmd+K-style command palette) was never built.
- **Remediation:** either build the command palette that reads/dispatches this state/event pair, or remove the dead scaffold.

### F-X-29 — `tableViews` state + the dedicated `tableView()` binding helper are fully scaffolded but never called by any panel
- **Surface:** `src/app/machine/AppStateType.ts:122` (`tableViews: Record<string, TableViewStateType>`), `TABLE_VIEW_CHANGED` event (`AppMachine.ts:683-688`), `src/app/react/tableView.ts` (exports `tableView(id, slice, dispatch)`, purpose-built to bind a `TableViewStateType` slice to filter/sort/pagination/selection dispatch handlers)
- **Lens:** dead code — largest single scaffolded-but-unused feature found in this sweep
- **Severity:** S2 — represents real, already-built functionality (filter/sort/pagination state management) sitting completely unused
- **Verdict:** CONFIRMED — the entire feature (event, reducer, state field, AND a dedicated consumer-binding helper) is built, but `tableView(` has zero call sites anywhere outside its own file, confirmed by project-wide grep.
- **Remediation:** wire it into whichever panel renders the largest/most-filterable table — `PocketsPanel.tsx`, `RejectPanel.tsx`, `AnomalyPanel.tsx`, or `DrilldownPanel.tsx` are the candidates — via `tableView(panelId, state.tableViews[panelId] ?? DEFAULT_TABLE_VIEW, dispatch)`.

### F-X-30 — `sourceEval.baselineMax` UI slider does literally nothing; the real series cap is a hardcoded, independent literal
- **Surface:** `src/schemas/config/ConfigEntity.ts:174-179` ("Baseline history size" control, default 50, user-tunable 1–10000) vs. `src/nodes/score/SegmentFoldGather.ts:46` (`SERIES_CAP = 48`, hardcoded literal, used at lines 165 and 340 for both `clickSeries` and `cplSeries`)
- **Lens:** dead config field — user-facing control with zero effect
- **Severity:** S1 — a user-facing, clearly-documented tuning control ("Maximum length of the per-dimension baseline series...") that silently does nothing is worse than most dead code, since it actively misleads whoever adjusts it
- **Verdict:** CONFIRMED, full chain traced: `src/scoring/internal/config.ts`'s `Config.Baseline.Type`/`DEFAULTS` (the only place that would consume `baselineMax`) is itself a zero-importer export — never imported anywhere. The actual consumer, `PatternOfLife.baseline(series, windowSize?)`, accepts an optional cap parameter, but its one call site (`EvaluateBucket.ts:163`) never passes it. The array that actually gets capped is capped by the unrelated hardcoded `SERIES_CAP=48` in `SegmentFoldGather.ts`, completely independent of the config value. Moving the slider changes nothing observable.
- **Remediation:** thread `config.sourceEval.baselineMax` into `SegmentFoldGather`'s constructor/service and replace the `SERIES_CAP` literal with it.

### F-X-31 — `ingest:progress` worker-to-UI protocol message is fully wired on the receiving end but the worker never sends it
- **Surface:** `src/app/worker/protocol.ts:223-226` (`IngestProgressMsgType`), receiving side fully live: `AppRuntime.ts:63-65` → `INGEST_PROGRESS` event (`AppEvent.ts:63`) → `state.ingestProgress` (`AppStateType.ts:80`) → rendered in `UploadPanel.tsx:82-85`
- **Lens:** dead code — one-sided protocol message
- **Severity:** S2
- **Verdict:** CONFIRMED — zero occurrences of `'ingest:progress'` or `IngestProgressMsgType` anywhere in `src/orchestration/` or `src/nodes/` (the sender side). Appears superseded by `load:progress`/`load:complete` (which the worker does post, driving `state.stage`/`StageStatus.tsx`) — a legacy per-upload progress mechanism, replaced but never removed.
- **Remediation:** either delete the entire dead chain (`ingest:progress`/`IngestProgressMsgType`/`INGEST_PROGRESS`/`state.ingestProgress`/the `UploadPanel.tsx` render branch), or wire the worker to actually post it if per-upload accepted/reject/throughput breakdown is still wanted (it currently can never populate).

### F-X-32 — `BusEmbedRunner` is a fully-built, well-documented alternative embed pipeline — sprouted but the orchestrator swap was never completed, and it would silently no-op even if swapped in today
- **Surface:** `src/orchestration/BusEmbedRunner.ts` (new file, exports `RunInputType`/`run()`, zero importers anywhere including tests), `src/orchestration/worker.ts:890` (still calls `EmbedStage.run()` directly), `src/nodes/graphio/VectorSinkNode.ts:116-121` (publishes `entity:settled` with `type:'item'`, singular)
- **Lens:** dead code — incomplete sprout-and-swap (directly relevant to this session's own WELC pattern)
- **Severity:** S2
- **Verdict:** CONFIRMED, with a compounding second bug found in the same trace — `BusEmbedRunner` decouples the embed/vector-upsert step by publishing an `entity:settled` (batch) event on a per-upload `EventBus` and subscribing a handler that runs `EmbedStage.run()`, with a documented correctness guarantee (awaiting the handler's own completion promise rather than relying on `EventBus.drain()` ordering) — genuinely careful, real code. But the live call site never switched to it. AND: `VectorSinkNode.ts` already has a bus-driven publish path, but it publishes `type:'item'` (singular) payloads, while `BusEmbedRunner`'s subscriber explicitly skips non-`'batch'` payloads (`if (payload.type !== 'batch') { return; }`) — and it's the ONLY `entity:settled` subscriber in the entire codebase. So even completing the orchestrator swap today would silently no-op until the item-vs-batch payload-shape mismatch between the two sprouted pieces is also reconciled.
- **Remediation:** reconcile the `item`/`batch` payload-type mismatch between `VectorSinkNode` and `BusEmbedRunner` first, THEN complete the orchestrator swap at `worker.ts:890` — in that order, since swapping first would introduce a silent regression (embeds would stop firing at all).

### F-X-33 — Stale doc comment: `AppStateType.ts` claims a `weights` "convenience sub-view" exists alongside `thresholds`; it does not
- **Surface:** `src/app/machine/AppStateType.ts:53` (doc comment) vs. the actual field list (only `thresholds` at line 125, no `weights` field anywhere)
- **Lens:** documentation accuracy (▣ Present-tense standard)
- **Severity:** S3
- **Verdict:** CONFIRMED — either the `weights` sub-view was planned and never added, or it existed and was removed without updating the comment. `thresholds` itself is a legitimate (if UI-invisible, read only inside `AppMachine.ts`'s own `RETUNE`/`SET_THRESHOLDS` effect construction) mirror field, not dead weight — only the doc comment is stale.
- **Remediation:** trivial doc fix — remove the `weights` reference from the comment, or add the field if it was actually intended.

### F-X-34 — Dead-code sweep positives (fully clean areas, recorded so future work doesn't need to re-check them)
- **Surface:** component-mounting tree, UI→Worker protocol direction, UI primitive library
- **Lens:** completeness record
- **Severity:** — (pass)
- **Verdict:** PASS, exhaustively checked — all 19 files in `src/app/panels/` are mounted (directly or transitively) from `App.tsx`; every feature component under `src/app/graph/`, `src/app/map/`, `src/app/stage/`, `src/app/dpad/`, `src/app/vocab/` is reachable; all ~50 files in `src/app/ui/*.tsx` (the shadcn-style primitive library) have confirmed importers, zero unused. All 21 UI→Worker protocol message types have both a worker-side handler and an app-side send site — fully wired, no gaps (only the Worker→UI direction had the one orphan, F-X-31). `src/nodes/` and `src/orchestration/` combined have only one zero-importer export (`BusEmbedRunner`, F-X-32) out of 53+25 checked exports — everything else genuinely has confirmed importers.

---

## 8. Findings — performance/resource-efficiency audit ("shitty computer" lens)

> Three agents audited main-thread-vs-worker blocking, pipeline compute
> efficiency (N+1/batching), and memory-sharing/FSM-utilization/parallelism,
> per an explicit adversarial lens: a user on a low-end/old machine (4GB RAM,
> integrated GPU) feels every millisecond of main-thread blocking, every MB of
> duplicated memory, and every avoidable N+1 round-trip that a fast machine
> would shrug off. All three explicitly distinguished real, fixable
> inefficiencies from patterns that only look inefficient syntactically but
> are cheap in practice (e.g. an in-memory Map lookup in a loop) — findings
> below are the former only; "checked, confirmed fine" notes are included
> where useful so future audits don't need to re-verify them.

### F-PERF-1 — Reject-row ingestion is O(R²): unbatched per-row postMessage, full-array-copy-per-reject reducer, unbounded accumulation for a panel that only ever shows 50 rows
- **Surface:** `src/orchestration/worker.ts:794-804` (posts one `reject:row` message PER rejected record, unlike the batched `aggregate:delta`), `src/app/machine/AppMachine.ts:459-462` (`'rejects': [...state.rejects, event.row]` — full array copy per reject), `src/app/panels/RejectPanel.tsx:21` (`MAX_ROWS=50`, so unbounded accumulation buys nothing)
- **Lens:** performance — worker-boundary + reducer cost
- **Severity:** S1 — the single highest-value performance fix identified; project memory notes ~40% reject rates on real uploads, meaning R can be a large fraction of total records
- **Verdict:** CONFIRMED — with R rejects, this produces O(R²) array copies inside the reducer, R separate structured-clone `postMessage` round-trips (each one also re-triggering every subscriber of `useAppState()`, see F-PERF-3's note on the lack of a selector), and unbounded growth of `state.rejects` even though `RejectPanel` only ever renders the most recent 50.
- **Remediation:** batch rejects into one array per upload/flush interval on the worker side (mirror `postAggregateDelta`'s batching pattern); cap `state.rejects` at a fixed size (e.g. keep last 500) in the reducer instead of unbounded concat.

### F-PERF-2 — Map/graph layer stack fully rebuilds on every animation frame during trips or timeline playback, recomputing expensive static work ~60x/sec
- **Surface:** `src/app/map/LeadoMap.tsx:158-172` (`layers` `useMemo` depends on `currentTime` at :67, set every rAF tick at :129-134 during trips playback, and `animTimeMs` from `usePlaybackController.ts:70`, also set every rAF tick during timeline playback)
- **Lens:** performance — main-thread render cost
- **Severity:** S1
- **Verdict:** CONFIRMED — either playback mode forces the entire layer stack to rebuild on every frame: `GeoFilter.partition`'s full traversal (`GeoFilter.ts:37-43`), the heatmap's two full `.filter()` passes (`LeadoLayerFactory.ts:201-202`), and the arc layer's O(30×n) brute-force nearest-neighbor computation (`LeadoLayerFactory.ts:359-401`) — none of which actually depend on the per-frame time value; only the `TripsLayer` and timeline-centroid opacity genuinely need it.
- **Remediation:** memoize the static layers separately (keyed on pockets/palette/selection only, NOT time) and drive the per-frame-varying values (trip progress, centroid opacity) through deck.gl's `updateTriggers`/layer props instead of reconstructing the whole layer array every frame.

### F-PERF-3 — Three panels re-derive expensive computations every render with no memoization
- **Surface:** `src/app/panels/PocketsPanel.tsx:77-78` (`Array.from(state.pockets.values()).sort(...)` + `TierCounts.compute(state.pockets)`, unmemoized, compounds with F-PERF-1's high dispatch frequency during ingest), `src/app/panels/RejectPanel.tsx:62-70` (`groupByReason` iterates all of `state.rejects` every render, compounds with F-PERF-1's unbounded growth), `src/app/panels/AnomalyPanel.tsx:82-84` (three `.filter()` passes per render, small list, low priority but a free win)
- **Lens:** performance — unmemoized main-thread work
- **Severity:** S2
- **Verdict:** CONFIRMED — none of the three are wrapped in `useMemo`. `state.pockets`/`state.rejects`/`anomalies` are only new references on genuine changes (`AppMachine.ts:109` for pockets), so a `useMemo(..., [state.pockets])`-style fix is cheap and correct, not just a workaround.
- **Remediation:** wrap each in `useMemo` keyed on its actual dependency array.

### F-PERF-4 — `postAggregateDelta` re-clones the FULL pocket set on every call despite its name, and bulk demo generation multiplies this by file count
- **Surface:** `src/orchestration/worker.ts:538-544` (`postAggregateDelta`, called after every upload/setCap/persistence-restore at worker.ts:781, 1523, 1984), `src/app/runtime/AppRuntime.ts:334-339` (bulk demo generation loops per-platform)
- **Lens:** performance — worker-boundary overhead
- **Severity:** S2
- **Verdict:** CONFIRMED — despite the "delta" name, it rebuilds and structured-clones the complete pocket set from `activeMetrics` every call. Multi-platform demo generation fires N separate full-clone messages (one per file), each also re-triggering `PocketsPanel`'s full re-sort (F-PERF-3).
- **Remediation:** track genuine per-bucket deltas since the last emit, or debounce the post across a multi-file batch generation.

### F-PERF-5 — Performance-audit positives (do not regress)
- **Surface:** `LeadoMap.tsx`, `DrilldownPanel.tsx`
- **Lens:** performance
- **Severity:** — (pass, recorded so future work doesn't regress it)
- **Verdict:** PASS — `LeadoMap.tsx` already correctly memoizes `allPockets`/`pockets`/`view`/`mapController` (`LeadoMap.tsx:71-77,173-176,183-189`). `DrilldownPanel` does not build its tree client-side at all — it walks an already-worker-computed `Protocol.DrilldownGroupNodeType`, so no client-side fix is needed there.

### F-PERF-6 — Severe: `ReifyEntitiesNode`'s inline coref block is a redundant, unguarded O(N²) full-collection scan that duplicates `CorefStage`'s correct, already-fixed work
- **Surface:** `src/nodes/graphio/ReifyEntitiesNode.ts:183-211` (`executeOne`, runs on every row up to `recordClamp`=200k per `StageConfig.ts:37`), `src/semantic/EntityCandidateIndex.ts:56-59` (`connect()` has no early-return guard), `src/semantic/SqliteVecStore.ts:200-205,274` (per-row `INSERT OR IGNORE` SQL exec; brute-force full-table `#fetchAll` scan, no ANN index), `src/orchestration/IngestDag.ts:138-141` (both `ambiguous` and `reified` outputs route to the same next node — the inline block changes no routing)
- **Lens:** performance — pipeline compute efficiency, correctness risk
- **Severity:** S1 — the single most severe performance finding across all three perf audits; a genuine hang-risk on a large dataset, and plausibly causes duplicate `owl:sameAs` writes
- **Verdict:** CONFIRMED — per row, this code path calls `candidateIndex.connect()` (no guard, so `store.createCollection()` fires every single row — a real SQL exec per row against `SqliteVecStore`), then `findCandidates(embText, 5)` which embeds ONE ROW AT A TIME (not batched) and queries via a brute-force full-collection scan (both `InMemoryVecStore.query` and `SqliteVecStore.query` — no ANN index exists in either backend), then writes `addTriples` individually per candidate match (2 calls/match) instead of accumulating, unlike `CorefStage`'s correct `batchTriples` pattern. Since `VectorSinkNode` writes into the same `vectorCollection` later in the same chain, the collection grows across the ingest, making this **O(N²)** over a full run. Critically, this entire secondary block is likely **redundant**: the already-fixed `CorefStage.run` (sequenced after `EmbedStage`, see F-X-16) does the IDENTICAL cosine-candidate + owl:sameAs banding against the complete, already-embedded pool, correctly batched. Both `ReifyEntitiesNode` outputs route to the same downstream node regardless, so the inline block accomplishes nothing routing-wise — it only causes early embedding, a second full-collection scan, and likely duplicate `sameAs` quad writes for auto-threshold matches that `CorefStage` writes again moments later.
- **Remediation:** drop `ReifyEntitiesNode`'s inline coref block entirely and rely solely on the downstream `CorefStage` pass — this removes a full duplicate O(N²) scan+embed pass and the per-row SQL-exec hazard in one change. Flagged as needing a repo-owner confirm before removal since `CorrelationEntity.assert`'s idempotency under duplicate writes wasn't independently verified in this pass.

### F-PERF-7 — `CorefStage`'s per-IRI store round-trips are a smaller instance of the same root architectural gap (no ANN index in either vector store backend)
- **Surface:** `src/orchestration/CorefStage.ts:111` (`findCandidatesById` in a `for` loop), `src/semantic/SqliteVecStore.ts:291-316` (`queryById` + `query`'s full `#fetchAll`, 2 real async WASM round-trips per call)
- **Lens:** performance — pipeline compute efficiency
- **Severity:** S3 — architectural, not a quick call-batching fix
- **Verdict:** CONFIRMED as a real (if smaller) cost, explicitly NOT conflated with F-PERF-6 — this is fine for `InMemoryVecStore` (O(1) Map fetch), but for `SqliteVecStore` each call does 2 real async WASM exec round-trips plus O(current-N) decode/cosine. A genuine fix needs a `VectorStoreInterface.queryByIds(ids[], topK)` batch method that fetches once and scans the table once for all N query vectors — architectural, requires touching the store interface, not just the call site.
- **Remediation:** low priority relative to F-PERF-6; consider alongside any future ANN-index work (`docs/FUTURE.md` already tracks vector-store scale as known future work).

### F-PERF-8 — Pipeline-audit confirmed-fine notes (do not re-investigate these)
- **Surface:** `EmbedStage.ts`, `CorefStage.ts`, `VectorSinkNode.ts`, `BucketScore.derive`, worker.ts stage sequencing, `HybridSearch.query`
- **Lens:** performance
- **Severity:** — (checked, confirmed fine)
- **Verdict:** PASS — `EmbedStage.ts:194` properly uses `embedder.embedBatch(batchTexts)`. `CorefStage`'s triple writes are correctly batched via its `batchTriples` accumulator (`CorefStage.ts:137-141`) — the good pattern that F-PERF-6 recommends extending. `VectorSinkNode`'s bus path is fire-and-forget/off-critical-path (good); its inline no-bus per-record path is explicitly the headless/test fallback, not the production path (worker.ts wires a bus for the live path). **RETUNE is cheap and correct**: `BucketScore.derive` (`src/scoring/BucketScore.ts:48-71`) re-derives from a bucket's already-persisted `counters`/`clickSeries`/`cplSeries`/`attributedSpend` — pure math over already-folded aggregates, not a re-ingest, no N+1. Stage sequencing (load→reify→embed→coref) is a genuine dependency (coref needs embed's upsert to land first, documented at `worker.ts:906-913`), not a false sequential constraint. `HybridSearch.query` re-embeds query text with no cache on repeat queries — minor, low priority, shares the same root full-scan characteristic as F-PERF-6/7, not a separate bug.
- **Bottom line from this audit:** one architectural root cause (brute-force full-collection scan, no ANN index in either vector store backend) manifests at three call sites (F-PERF-6, F-PERF-7, and `HybridSearch`); the highest-value fixable action is deleting the duplicate inline coref pass (F-PERF-6) rather than trying to batch scans that are inherently O(N) per call.

### F-PERF-10 — `useAppState()` has no selector; every dispatch clones and broadcasts the ENTIRE top-level state to every mounted consumer, regardless of relevance — the single biggest finding for the low-RAM/slow-machine lens
- **Surface:** `src/app/react/useAppState.ts:21-24` (`useSyncExternalStore` with no selector — returns the whole state object from `runtime.getState()`), every branch in `AppMachine.ts`'s `REDUCERS` map (each spreads the full top-level state, `{...state, field: x}`), concretely felt via `usePlaybackController.ts:75` (`SEEK` dispatched every 200ms during timeline playback — already throttled from full rAF rate, that part is good) and `:86` (`FLY_TO` on bucket crossing)
- **Lens:** performance — architecture-level, compounds with every other panel-level finding in this audit
- **Severity:** S1 — not a single hotspot but a structural amplifier of every other re-render finding (F-PERF-1, F-PERF-3, F-PERF-4)
- **Verdict:** CONFIRMED — no selector/slice hook exists anywhere in `src/app/react/`. Every dispatch (not just `SEEK`/`FLY_TO`) triggers a full top-level state clone and re-renders every component subscribed via `useAppState()` — `LeftPanel`, `MyrmPanel`, `DrilldownPanel`, `ExperimentsPanel`, etc. — regardless of whether the field that changed is relevant to that component. During timeline playback specifically, this means every mounted panel re-renders 5×/sec even though only the map/timeline actually needs the updated position.
- **Expected:** components subscribe only to the state slice they actually read, via a selector, so an unrelated dispatch (e.g. a timeline seek) doesn't cascade into every panel in the tree re-rendering.
- **Remediation:** adopt `useSyncExternalStoreWithSelector` (`use-sync-external-store/with-selector`, a standard React ecosystem package for exactly this) and migrate panels to select only their needed slice. This is the highest-leverage single performance fix in this audit round — it doesn't just fix one hotspot, it reduces the blast radius of every dispatch app-wide, including several already-flagged individual hotspots (F-PERF-1, F-PERF-3, F-PERF-4).

### F-PERF-11 — `ExperimentsPanel` keeps its own local results Map because the FSM only retains the single latest experiment result — a real, self-documented FSM bypass
- **Surface:** `src/app/panels/ExperimentsPanel.tsx:47` (`results: Map<analysis, rows>`, local `useState`, header comment documents this as deliberate), `src/app/machine/AppStateType.ts:72` (`experimentResult`, single value not a collection), `AppMachine.ts:289-296` (overwrites, doesn't accumulate)
- **Lens:** architecture — FSM-bypass / correctness risk
- **Severity:** S2
- **Verdict:** CONFIRMED, correctly self-documented by the original author rather than accidental — but still a second source of truth for experiment history that's lost on unmount/remount, which the panel's own comment doesn't make clear to a future reader. Ties directly to the exhaustive-UI-sweep's observation (F-PERF-9) that multiple experiment results stack on one page with no per-type separation — if experiment history is meant to persist/be navigable, it belongs in FSM state as a `Map`, not component-local state.
- **Remediation:** needs a decision — if experiment-result history matters (survives navigation/unmount), promote it to FSM state as a `Map`; if the single-latest-result behavior is intentional, the local `Map` should be removed in favor of just using `state.experimentResult` directly, and the panel's stacking-results UI behavior (F-PERF-9) should be reconsidered to match.

### F-PERF-12 — Minor sequential-await findings (real but modest; one flagged as risky to parallelize)
- **Surface:** `src/orchestration/worker.ts` `Upload.handle` (`SampleDetect.detect` at `:1011` and `openCheckpointStore()` at `:1066` — independent, could `Promise.all`), `IngestAndPost.run` (`RejectsGraph.write` at `:826` then `ReifyStage.run` at `:834` — don't consume each other's return values but both mutate the same `graphStore`, so parallelizing risks interleaved writes affecting downstream counts), `AppRuntime.ts` `generateAndIngest` (`:305-341`, loops per-platform sequentially — generation is independent per platform, a real parallelization candidate) and `streamDownload` (`:362-391`, also sequential — flagged as possibly intentional, to avoid popup-blocker issues from simultaneous browser file saves)
- **Lens:** performance — async/parallelism
- **Severity:** S3
- **Verdict:** CONFIRMED as real but modest opportunities, with appropriate caution flagged on the riskier ones (the `graphStore`-mutation case specifically was NOT recommended for blind parallelization).
- **Remediation:** `Promise.all` the two clearly-independent cases (`SampleDetect.detect`/`openCheckpointStore`, and `generateAndIngest`'s per-platform loop); leave `RejectsGraph.write`/`ReifyStage.run` sequential unless a review of `graphStore`'s write semantics confirms concurrent writes are safe; leave `streamDownload` as-is pending confirmation the sequential behavior is intentional.

### F-PERF-13 — Memory/FSM audit confirmed-fine notes (do not re-investigate these)
- **Surface:** `AppMachine.ts:108-123` (`AGGREGATE_DELTA`), `DrilldownPanel.tsx:318`, all `useState` calls across `src/app/panels/*.tsx` except `ExperimentsPanel.tsx:47`, `CorefStage.run`'s sequencing after `EmbedStage.run`, `BackendMatrix.detect()`
- **Lens:** performance / architecture
- **Severity:** — (checked, confirmed fine)
- **Verdict:** PASS — `AGGREGATE_DELTA`'s `new Map(state.pockets)` on every dispatch is a standard immutable-reducer pattern (old Map is GC'd immediately, not a resident duplicate). `DrilldownPanel.tsx` reads FSM state directly with zero local copy. Every other `useState` swept across all panel components is pure UI ephemera (accordion open/closed, pending-clear confirmation, expanded rows, mood/onboarding tracking) — none duplicate FSM-owned data. `CorefStage`'s sequencing after `EmbedStage` is a genuine, explicitly-documented dependency, not a false constraint (see F-PERF-8). `BackendMatrix.detect()`'s 9 provider probes already run via a single `Promise.all` — no finding, this was checked and is correct.
- **Also confirmed, modest, not separately scored:** `MyrmPanel.tsx:868` builds a fresh `Array.from(state.pockets.values())` on every chat submission (even for questions that don't touch pocket data) — a transient per-message allocation, not a resident duplicate, flowing into `MyrmState.create()` which stores the same reference without a further copy. Cheap fix if worth doing: `useMemo` keyed on `state.pockets`, or let capabilities iterate the Map lazily instead of pre-materializing an array every send.

---

## 9. Findings — exhaustive live-UI sweep (raw inventory highlights)

> A full, methodical region-by-region sweep of every screen/tab/accordion/
> control, explicitly designed to gather raw material rather than a sampled
> review. The agent was sharing a dev-server tab with concurrent editing
> agents and explicitly controlled for this — one early observation
> ("clicking an accordion changes the bottom-drawer tab") was retracted after
> retesting on an isolated tab and failing to reproduce; two other apparent
> dead controls (an "Ask" button, a help-icon tooltip) turned out to work
> fine on a precise ref-targeted click after an imprecise raw-coordinate
> click missed the target — both retractions are recorded below as a
> methodology note, not just for completeness, since it demonstrates the
> report's positive findings were held to the same bar.

### F-S-12 — Two redundant, non-syncing vendor-identification UI surfaces exist for one uploaded file, with two different, non-overlapping vendor-name vocabularies
- **Surface:** the unlabeled Source-Confirm row+`<select>` (13 lowercase vendor slugs: unknown, cake, everflow, google, highlevel, hubspot, klaviyo, mailchimp, meta, redtrack, taboola, tiktok, tune) vs. the labeled "File: {filename}" schema-mapping table with its own "Best vendor match" line (Demo Data's vendor picker uses a DIFFERENT 8-item Title-Case list: CAKE, Everflow, Google Ads, GoHighLevel, HubSpot, Klaviyo, Mailchimp, Meta Ads)
- **Lens:** V5 Information architecture
- **Severity:** S1
- **Verdict:** CONFIRMED, live-reproduced with a real injected upload — uploading one unrecognized-format file surfaces BOTH controls stacked in the Upload accordion. Selecting a vendor in the first (unlabeled) surface and clicking its "Confirm" does NOT auto-fill the second surface's mappings, even though the second surface already independently displays "Best vendor match: redtrack" (the exact vendor just picked in the first surface) — the user identifies the vendor twice through two different controls that don't talk to each other. Additionally, the first surface's static label text does not live-update when its own dropdown selection changes (shows "unknown" even after picking "redtrack" from the dropdown, until Confirm is clicked) — and 4 vendors (redtrack, taboola, tiktok, tune) exist ONLY in the Source-Confirm list, absent from Demo Data's list entirely, with no shared naming convention (Title Case vs. lowercase-slug) between the two.
- **Remediation:** unify into one vendor picker used by both flows (or have the Source-Confirm selection auto-populate the schema-mapping table's already-displayed best-match), and reconcile the two vendor-name vocabularies into one canonical list/casing.

### F-S-13 — Confirming a schema mapping with every column set to "skip" silently drops the uploaded file with zero user feedback
- **Surface:** Schema Mapping's "Confirm Mapping" action when all columns are left at their default "— skip —" value
- **Lens:** correctness
- **Severity:** S1 — silent data loss with no trace
- **Verdict:** CONFIRMED, live-reproduced — confirming a mapping where every source column is skipped produces no new Myrm chat message, no change to the Rejects tab ("0 · No rejected rows" stays exactly as-is), and no change to the record-count counter. The uploaded file simply vanishes with no evidence it was ever processed, rejected, or explained.
- **Remediation:** either block "Confirm" when zero columns are mapped (with an inline explanation), or route an all-skipped file to the Rejects/dead-letter mechanism with a real reason, so it's visible and debuggable rather than silently discarded.

### F-Y-11 — Myrm's own guidance text references two UI sections that don't exist under those names
- **Surface:** `MyrmPanel.tsx`'s source-confirm nudge text (F-Y-1's fix location) and the chat fallback text (F-Y-2)
- **Lens:** V6 Jargon / accuracy
- **Severity:** S2 — extends F-Y-1, which fixed the duplicate-message and wrong-button-name defects but did not fix this naming mismatch
- **Verdict:** CONFIRMED — Myrm tells the user to "Open the Sources section in the left panel" — no section literally labeled "Sources" exists anywhere in the current UI (the actual controls are the two unlabeled/labeled surfaces described in F-S-12). Separately, the chat fallback tells the user to "Configure an LLM backend in LLM Settings" — the actual tab is named "Config," not "LLM Settings."
- **Remediation:** update both strings to reference the UI's actual current labels (or, per F-S-12's remediation, name the Upload sub-section something referenceable, e.g. add a real "Sources" heading, and have Myrm's copy match whatever the real label ends up being).

### F-X-35 — Signal-weights section headers "DELAYEDVALUE"/"PLATFORMTRUTH" render with no space, inconsistent with their own sub-labels one line below
- **Surface:** Tuning → Signals accordion, 7 sub-blocks (Cadence, Contamination, DelayedValue, Monetization, PlatformTruth, Suppression, Validity)
- **Lens:** V6 Jargon / consistency
- **Severity:** S3
- **Verdict:** CONFIRMED — the section headers for these two specific signals render as "DELAYEDVALUE"/"PLATFORMTRUTH" (no space), while every other signal's header is a correctly-spaced single word, AND the checkbox labels directly below each of these two headers correctly read "Delayed value enabled"/"Platform truth enabled." Likely a missing word-boundary-insertion step in whatever humanizes multi-word field keys for header text specifically (the label-below path clearly already handles it correctly).
- **Remediation:** apply the same humanization used for the checkbox labels to the section header text.
- **Adjacent observation (not itself a bug, flagged for a product-side sanity check):** the 7 signal weights sum to 1.50, not 1.0 — may be intentional if weights are independent (not required to sum to 1), but worth confirming.

### F-X-36 — "Bucket duration" control shows a human-readable label ("5 min") but the actual editable field displays the raw underlying value unconverted ("300000", milliseconds)
- **Surface:** Tuning → Source Evaluation → Bucket duration
- **Lens:** V1 Visual integrity / V6 Jargon
- **Severity:** S2
- **Verdict:** CONFIRMED — the caption reads "5 min" but the actual number a user would edit shows "300000," requiring the user to already know the field is in milliseconds despite the human-readable label sitting right above it.
- **Remediation:** either display the editable value in minutes (converting to/from ms on dispatch) or drop the misleading "5 min" caption in favor of an explicit "(ms)" unit suffix on the raw value.

### F-PERF-9 — Experiments' "Run Holdout Suggestions" renders ~3,069 result rows fully unvirtualized (~28,000 DOM nodes), a real jank risk on low-end hardware
- **Surface:** `ExperimentsPanel.tsx`'s Holdout Suggestions results table
- **Lens:** performance (ties directly to the F-PERF-* audit round)
- **Severity:** S1
- **Verdict:** CONFIRMED — running the experiment against the loaded demo dataset rendered all 3,069 result rows into the DOM with no pagination or list virtualization; a DOM query after running it counted 28,025 nodes inside `<main>`, and a page-text extraction tool overflowed its own 50,000-character limit trying to read the page. Compounding UX issue: because later-run experiments (Creative Correlation, Landing Page Diff) append their own titled section BELOW earlier ones rather than replacing them or getting a separate tab, a user must scroll past all 3,069 Holdout rows to reach newer results, with no jump-to-section control.
- **Remediation:** virtualize the results table (windowed rendering) and/or paginate; consider replacing the stacked-sections-on-one-page pattern with either a per-experiment-type tab or a "clear previous results" affordance.

### F-S-14 — Exhaustive-sweep corroboration of already-tracked findings (evidence, not new findings)
- **Surface:** various, see below
- **Lens:** corroboration record
- **Severity:** — (evidence only)
- **Verdict:** the sweep independently reproduced, on its own isolated clean tab, several already-tracked issues with sharper evidence: **F-S-11** (100% Poison tiering) — confirmed the exact figure (1590/1590 pockets) matches Myrm's own "Data quality notice: 1590 pockets have missing signals," including pockets with literally 0 leads still tagged "Poison" (semantically impossible under the tier legend's own definition of "losing money"), strengthening the case this is a real branching-logic bug, not a demo-data artifact. **F-S-10** (Drilldown margin contradiction) — reconfirmed the exact symptom (CPL/Spend/Approved-rate show "—", Margin shows a bolded "100.0%") on a pocket with "No records in this pocket." **F-Y-2** (Myrm chat fallback) — reconfirmed the exact canned/malformed response verbatim, now via a genuinely different literal question ("What is my top performing platform?"), on an isolated tab (ruling out any remaining doubt this was session cross-talk). **Also confirmed working correctly** (positive findings, recorded so they aren't re-litigated): the Insights free-text "Ask" box returns real ranked semantic-search results with citable record IRIs and scores; all 9 pre-built Insight query CHIPS trigger real backend round-trips (confirmed via Myrm's "Insight ready" chat confirmation), though "Cheap but Rotten Sources" returned real rows while F-B-1/F-B-2's presets returned 0 — meaning the query infrastructure itself works, only specific presets are broken; 2D/3D/Graph mode switching, Dpad camera controls, and the "?" help-tooltip system (small hit targets, but functionally correct once precisely clicked) all work correctly; the Config tab's per-provider expand/collapse and API-key-input reveal all function correctly; the inline (non-modal) Clear-data confirm/cancel flow works correctly and Cancel safely aborts with no data loss.

---

## 10. Remediation backlog (ranked)

### Closed this session

- **F-RT-1 (luma.gl crash) — FIXED at the root cause.** Downgraded `@deck.gl/*` to `9.2.6` (its natively-compatible version with cosmos.gl's own `~9.2.6` pin) instead of forcing luma.gl up to match deck.gl's newer version — no forced/unnatural override needed, both libraries now run on the version they actually ship against.
- **F-RT-1b (graph-mode hover crash) — RESOLVED as a consequence of F-RT-1's corrected fix.** Was never a separate bug — just a symptom of the first (superseded) fix attempt forcing cosmos.gl outside its supported range. Live-verified with both synthetic and real mouse-driven hover across repeated mode switches: zero errors.
- **F-RT-1c (luma.gl `getMaxDrawingBufferSize` race) — FIXED via `patch-package`.** A genuine upstream luma.gl 9.2.6 bug surfaced during F-RT-1b re-verification; patched both entry points, patch persists across reinstalls (verified via a full clean `npm install`).
- **F-RT-3 (dev-mode double Worker leak) — FIXED.** `AppRuntime` is a module-level singleton; live-verified no duplicate worker/fsm-start lines across repeated fresh loads, in any environment.
- **F-X-3 + F-X-4 (MultiSelect transparent trigger + truncated summary) — FIXED.** Real `<button>` matching `SelectTrigger`'s styling; "N selected" collapse at 3+ items with a full-list summary in the open dropdown.
- **F-X-1 + F-X-2 (theme picker + persistence) — FIXED.** Named `PalettePresets` with swatches, relocated to the top of the left rail, `ThemePreference` persists the pick across reload — live-verified.
- **F-X-10 (dead `TuningPanel.tsx`) — FIXED.** Deleted.
- **F-X-12 (Config tab redesign: active-LLM affordance + per-provider model selection) — FIXED.** Full spec implemented and live-verified — see finding for detail.
- **F-X-13 (redundant accordion-internal headers, site-wide) — FIXED.** Removed from `UploadPanel.tsx`/`DemoDataPanel.tsx`/`SourceConfirmPanel.tsx`/`SchemaMappingPanel.tsx`.
- **F-S-4 (theme switcher orphaned placement) — PARTIAL, theme half FIXED.** Relocated to the top; the Retention Cap half of this finding is unchanged, still open below.
- **F-Y-1 (Myrm duplicate/misleading vendor-format narration) — FIXED.** Live user-reported bug; the two nudges are collapsed into one per upload, "Use" corrected to "Confirm" (`SourceConfirmPanel.tsx`'s real button label).
- **F-M-1 (MapLegend off-screen collision) — FIXED.** Root cause was more precise than originally scoped: the map container's height differs from the full viewport height, so a fixed `70vh` cap could authorize a panel taller than the container had room for even at normal desktop sizes, not just short viewports. Panel now anchors via `position: absolute` against the toggle and clamps to a live-measured available height via `ResizeObserver`. Live-verified across three window sizes.
- **F-M-2 (inert tier-legend toggles) — FIXED.** Explicit `cursor:'default'` wrapper scoped only to the Pocket Tiers section, locking in non-interactivity in code rather than leaving it accidental; Visual Encodings section untouched.
- **F-X-16 (vector coref dead) — FIXED, root cause bigger than originally scoped.** The named collection-mismatch bug was real (fixed at `ReifyEntitiesNode.ts:93`), but the deeper issue was that the entire coref-bearing DAG chain is dead code in production (`worker.ts` always ingests with `graph:false`, bypassing it). Fixed by adding a new `CorefStage.ts`, wired into the real production pipeline right after `EmbedStage`, with a real behavioral test (`coref-stage-e2e.test.ts`) proving duplicates actually get linked via `owl:sameAs`. Visible outcome added: a "N possible duplicate(s)" line on `EvidenceView.tsx`, reusing the existing `LineageQuery`/`trace-lineage` pattern.
- **F-X-14 + F-X-15 (element-type consistency + dual-handle sliders) — FIXED across all 6 pairs and all raw-control instances in the 4 owned panels.** `src/app/ui/DualSlider.tsx` built (Radix `react-slider` wrapper, controlled `value:number[]`, `aria-label` support). Wired into all 6 true min/max pairs (Empty rate/Payout/Revenue in `DemoDataPanel.tsx`; Retention cap/Batch size/coref confidence band in `LeftPanel.tsx`, per the Wave 2a report below). `DemoDataPanel.tsx`'s `weightPct`/`seed` now use `Input`, Gzip now uses `Checkbox`.
- **F-L-1 (SchemaMappingPanel select width/truncation) — FIXED.** Native `<select>` replaced with the styled `Select` stack; `SKIP_VALUE` sentinel introduced since Radix forbids an empty-string item value, consistently threaded through `initial`/`handleConfirm`/the IRI-preview condition — confirmed it never leaks into the `CONFIRM_MAPPING` dispatch payload.
- **F-S-7 (theme picker → right panel with Myrm) — FIXED.** `_ThemeSwitcher`/`_PaletteSwatch` moved verbatim into `MyrmPanel.tsx`, mounted above the Tabs so it's visible across Chat/Config/Reasoning; same `SET_THEME` dispatch, same `ThemePreference.save()` write-through. Diff-reviewed directly, confirmed correct.
- **F-S-8 (data-generation vs. tuning accordion separation, with nesting) — FIXED.** Blank Fill moved into a nested accordion inside Demo Data; "Signals & Blank Fill" special-case deleted (Signals now renders through the generic path). All 7 tuning groups nested inside one parent "Tuning" accordion. F-S-9 preserved (Upload/Demo Data stay outside Tuning).
- **F-S-9 (Upload vs. Demo Data already separate) — PASS, preserved** through the F-S-8 regroup.
- **F-S-6 (left-rail scroll-clip affordance) — FIXED.** Replaced the bare `overflow-y-auto` div with the pre-existing-but-previously-unused `src/app/ui/ScrollArea.tsx` primitive (already a dependency, no new install). Verified via DOM: visible scrollbar, proportionally-sized thumb.
- **F-X-14 (LeftPanel portion — control-type by role) — FIXED.** `_isRateField()` replaces the old `ctrl.max<=1` heuristic, with one explicit override (`sourceEval.driftSigma`). Free-numeric fields now use `Input`; the `performance.vectorStore` enum now uses the styled `Select`.
- **F-X-15 (LeftPanel portion — 3 remaining DualSlider pairs) — FIXED.** `identity.corefAmbiguousMin/corefAutoThreshold`, `performance.batchSizeMin/Max`, `performance.recordClampMin/Max` all wired to `DualSlider`, each dispatching both fields atomically in one `SET_CONFIG` patch. Live drag-tested — Radix structurally prevents thumb-crossing.
- **F-Y-3 (dead help-icon affordance) — FIXED, plus a real shared-component bug found and fixed along the way (see F-X-37).** Extracted into a `Tooltip` block, now a structural sibling of `CollapsibleTrigger`, confirmed not to toggle the section on interaction.
- **F-A-1 (unlabeled range sliders) — PARTIAL, upgraded from the initial partial fix.** All 6 `DualSlider` (min/max-pair) instances app-wide now carry both a group-level `aria-label` and per-thumb `thumbLabels` (added `thumbLabels?: readonly string[]` to `DualSlider.tsx` itself, wired through all 3 `LeftPanel.tsx` pairs and, in a same-session follow-up fix, all 3 `DemoDataPanel.tsx` pairs). Still open: every remaining single-handle `<input type=range>` app-wide (Total Rows, Geo Cluster Prob, Geo Tier Bias, Anchor Jitter, Approval Tier A/B, AI Verification threshold, all 7 Signal weights, Source Evaluation's sliders, Tier Thresholds' 3 floors).

### Needs investigation before a fix can be scoped (correctness/functional defects, beyond this audit's original design/IA mandate — scope with the user before starting)

- **F-Y-2 (Myrm chat doesn't process user input — S0) — ROOT CAUSE NOW FULLY TRACED**, see the F-Y-2 finding entry above for the complete trace. Two precise, scoped fixes identified but NOT YET APPLIED: (1) real shape validation in `LlmCall.structured()` (reject degenerate `action`/`final`-both-null output as unparseable); (2) make `myrmFallback()`'s copy conditional on whether the LLM was actually invoked vs. never configured. Both fixes are confined to `src/app/myrm/LlmCall.ts`/`MyrmAgent.ts`, not touched by any UI wave this session — low-risk to apply once scoped in.
- **F-T-2 (MyrmStep action/final both-nullable, no structural "exactly one" guarantee)** — directly related to F-Y-2's root cause; recommended fix shape: collapse into a discriminated `step: {kind:'action',...} | {kind:'final',...}` union. Should be done together with the F-Y-2 fixes.
- **F-S-11 (zero-data pockets tier as "Poison" instead of "Uncertain"; Anomalies doesn't cross-check — S0)** — undermines the core value proposition; likely a missing sample-size guard in `BucketScore.derive`'s branching, not a threshold miscalibration. Independently confirmed by 3+ persona agents across two rounds.
- **F-B-1 + F-B-2 (pre-built Insights queries return 0 rows against matching data — now confirmed on 2 separate presets)** — plausibly shares a root cause with F-S-11 (query may filter for a tier value the bugged scoring path never actually emits) — investigate together.
- **F-S-10 (Drilldown metrics non-deterministic across repeated navigation to the same pocket)** — likely a stale-closure/race condition or a divide-by-zero default when a pocket has no records. Possibly related to F-T-3 (silently-swallowed reducer exceptions could mask the actual failure).
- **F-T-1 (`variant`/`stage.phase` reachable impossible-state disagreement)** — a live, type-permitted state desync where the UI can believe ingest is "ready" while the pipeline is still mid-flight; needs a decision on whether `variant` should derive from `stage.phase` or the two should unify into one field.
- **F-T-3 (`AppMachine.ts` silently swallows reducer exceptions)** — plausible contributing factor to multiple "silent reset" symptoms reported by personas (dataset resetting to 0/10,000, drilldown state resetting near the help icon); needs investigation into what currently throws in practice before deciding whether the catch should be removed or the throwing case should become an explicit state.
- **F-D-1 (ingest pipeline has zero error-surfacing path — S1)** — a mid-batch failure in the newly-added `CorefStage` would hang the UI forever with no visible error; needs a `.catch()` at the dispatch site plus a real `ingest:error` protocol message.
- **F-D-2 (CorefStage's production wiring has no failure-path test coverage)** — pair with F-D-1's fix.
- **F-X-26 (MultiSelect platform picker has a confirmed, reproducible interaction bug — now 3x independently confirmed)** — selections don't visibly register and the panel reflows between clicks causing mis-hits; needs investigation into what causes the reflow (likely a full re-render reordering the option list, or a missing `key`).
- **F-X-19 (pocketId may contain a stray JSON-object string)** — the direct cause of the malformed-JSON variant of F-Y-2's symptom; needs a dedicated trace of pocketId construction.
- **F-X-30 (`sourceEval.baselineMax` UI control does nothing — real cap is a hardcoded `48`)** — a user-facing control that actively misleads; fix is straightforward (thread the config value into `SegmentFoldGather`) but touches scoring-pipeline code, scope with the user first.
- **F-S-12 (two redundant, non-syncing vendor-identification surfaces with mismatched vocabularies)** — real, live-reproduced IA/correctness defect; needs a design decision (unify the pickers, or have one auto-populate the other) before implementation.
- **F-S-13 (confirming an all-skipped schema mapping silently drops the file with zero feedback)** — silent data loss, needs a decision on whether to block the action or route to Rejects.
- **F-PERF-6 (severe, redundant O(N²) inline coref scan in `ReifyEntitiesNode`, duplicates the already-fixed `CorefStage`)** — the single most severe performance finding this session; recommended fix (delete the inline block) is precise but touches pipeline correctness (`CorrelationEntity.assert` idempotency under duplicate writes not independently verified) — needs a repo-owner confirm before removal.

### Open (ranked) — accessibility (several are S0/S1)

1. **F-A-1 (remaining unlabeled single-handle sliders)** — all 6 `DualSlider` pairs are now done; remaining scope is every single-handle `<input type=range>` app-wide (Total Rows, Geo Cluster Prob/Tier Bias/Anchor Jitter, Approval Tier A/B, AI Verification threshold, all 7 Signal weights, Source Evaluation's sliders, Tier Thresholds' 3 floors).
2. **F-A-2 (near-empty heading structure)** — promote section/panel titles to real semantic headings; can likely be done without visual changes.
3. **F-A-3 (bottom tab bar has no ARIA tab semantics)** — rebuild on the same Radix `Tabs` primitive `MyrmPanel.tsx` already uses correctly; natural to pair with F-S-2's bottom-tab-bar IA rework.
4. **F-X-37 (`Button` not `forwardRef`-wrapped — silently breaks Radix `asChild` anchoring)** — found and worked around locally during F-Y-3's fix; the shared component itself still needs the real fix, plus an app-wide audit for other silently-mispositioned `asChild`+`Button` compositions.
5. **F-A-5 (unlabeled `<aside>` landmarks)** — cheap, add `aria-label` to both.
6. **F-A-4 (theme picker announces only its value, not its purpose)** — cheap, one `aria-label`.
7. **F-A-6 (borderline text contrast, needs precise verification)** — verify exact ratio, adjust if genuinely failing.
8. **F-X-24 (no focus indicator on text inputs)** — accessibility-elevated design finding; apply the `focus-visible:ring` token the app already uses elsewhere.

### Open (ranked) — design/IA scope, proceeding per original mandate

1. **F-X-17 (recharts unused — no data visualizations anywhere but the map)** — explicit mandate item ("the framework supports them!"); three concrete low-effort wire-ins identified (Drilldown sibling comparison, TimelinePanel real chart, Experiments before/after chart).
2. **F-M-3 (graph explorer node-type color coding fully unwired) — now CONFIRMED**, upgraded from UNVERIFIED after re-reproduction on an isolated tab; legend defines 7 colors, every node renders identically red.
3. **F-X-20 (color-authoring fragmentation, 6 formats)** — re-author through the `iridis`/`PalettePresets` token system in one color space.
4. **F-X-22 (three divergent "primary button" specs)** — consolidate to one spec via the shared `Button` component.
5. **F-Y-11 (Myrm's guidance text references two nonexistent UI section names — "Sources," "LLM Settings")** — extends F-Y-1; cheap copy fix, pairs naturally with F-S-12's resolution (name the real section once it's unified).
6. **F-PERF-9 (Experiments' Holdout Suggestions renders ~3,069 rows unvirtualized, ~28k DOM nodes)** — real jank risk on low-end hardware; needs virtualization/pagination.
7. **F-PERF-1 (reject-row O(R²) ingestion)**, **F-PERF-2 (per-frame full map-layer rebuild during playback)** — the two highest-value main-thread performance fixes.
8. **F-X-21 (border-radius outlier)**, **F-X-23 (chat dock height mismatch)**, **F-X-35 (signal-weights header casing)**, **F-X-36 (bucket-duration ms-vs-label mismatch)** — cheap, quick nits.
9. **F-PERF-3 (3 unmemoized panel computations)**, **F-PERF-4 (postAggregateDelta full-clone-per-call)** — cheap memoization/batching wins.
10. **F-S-1 (Demo Data UX) + F-S-2 (Experiments placement)** — the two IA issues named explicitly in the original mandate; not yet started.
11. **F-X-5, F-X-6, F-X-7 (framework-adherence sweep)** — mechanical, low-risk, high-volume; batch by file to avoid churn.
12. **F-X-8, F-X-9 (hardcoded colors, graph canvas theming)** — pair with the graph-explorer work; GraphInspector especially.
13. **F-X-11 (jargon residuals)** — cheap, existing infrastructure just needs to be reused in 7 places.
14. **F-PERF-7 (CorefStage per-IRI store round-trips)** — architectural (needs a batch query-store method), low priority relative to F-PERF-6.
15. **F-RT-2 (Gemini Nano expectedOutputs)** — documented only per explicit user decision; not actionable in this repo (its source lives outside this repo).

### Open (ranked) — Myrm-specific wiring gaps (surfaced by the exhaustive Myrm audit)

1. **F-Y-5 (stale capability enum, 26 of 38)** — cheap, mechanical fix (add 12 names, fix the doc comment) but worth doing before any schema-enforcement tightening makes the gap a hard outage.
2. **F-Y-6 (confirm-source/confirm-mapping built but unreachable in chat)** — needs a decision: make it real (surface pending state in the prompt + fix the enum) or delete the dead scaffold.
3. **F-Y-7 (Reasoning tab never shows args or observations)** — add `scratchpad` to `RunOutputType`, render under each step.
4. **F-Y-8 (`MyrmState.config` never read — tune-config suggestions can't ground in current values)** — add a config summary block to the step prompt.
5. **F-Y-9 (`maxSteps` reads like a knob, is hardcoded)** — clarify or make genuinely configurable.

### Open (ranked) — dead-code cleanup (lower priority, mostly mechanical)

1. **F-X-29 (`tableViews` + `tableView()` helper fully scaffolded, unused)** — largest single scaffolded-but-unused feature; wire into the highest-value table panel (Pockets/Rejects/Anomalies/Drilldown).
2. **F-X-32 (`BusEmbedRunner` sprouted but unswapped, with a compounding item/batch payload mismatch)** — reconcile the payload-type mismatch before completing the orchestrator swap, in that order.
3. **F-X-27 (`ui.sidebarOpen`/`SET_SIDEBAR` dead pair)**, **F-X-28 (`ui.commandOpen`/`SET_COMMAND_OPEN` dead pair)** — either build the features these were scaffolded for, or remove.
4. **F-X-31 (`ingest:progress` worker never sends)** — either delete the dead receiving-side chain or wire the worker to send it.
5. **F-X-33 (stale `weights` sub-view doc comment)** — trivial doc fix.

### Open (ranked) — performance/memory/FSM architecture (final round, `perf-memory-fsm-audit`)

1. **F-PERF-10 (`useAppState()` has no selector — every dispatch broadcasts full state to every consumer)** — the single highest-leverage performance fix identified across all three performance audits; reduces the blast radius of every other dispatch-triggered re-render finding, not just one hotspot. Adopt `useSyncExternalStoreWithSelector`.
2. **F-PERF-11 (`ExperimentsPanel`'s local results Map is a real, self-documented FSM bypass)** — needs a product decision on whether experiment history should persist in FSM state.
3. **F-PERF-12 (minor sequential-await opportunities)** — `Promise.all` the two clearly-independent cases (`SampleDetect.detect`/`openCheckpointStore`, `generateAndIngest`'s per-platform loop); leave the `graphStore`-mutation case and `streamDownload` as-is pending further review.

All three performance-audit agents (main-thread, pipeline, memory/FSM) have now reported and are fully synthesized above (§8) and in this backlog.
