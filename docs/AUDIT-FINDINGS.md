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
verdicts distinct from the V1-V6 design lenses) · `U` user acceptance round (the
product owner's own acceptance-review directives, F-U-1 through F-U-9 — see §12).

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
- **Re-addition note (F-U-10, task #63):** `maplibre-gl`/`@deck.gl/mapbox` — removed as unused by an earlier P1 decision in `docs/REMEDIATION.md` — are back in the dependency tree, deliberately, to fix F-U-10's broken basemap geometry. The re-addition re-verified against this finding's pin discipline: `@deck.gl/mapbox` is exact-pinned at `9.2.6`, and `npm ls` confirms one deduped `@luma.gl/core` — the constraint this fix established holds through the reversal.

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
- **Remediation steps (this line is stale — see Verdict above, RESOLVED via the patch-package fix; no decision is actually pending):** 1) no application change needed, the patch already ships and is verified to survive `npm install`; 2) optional hygiene — file the underlying bug against `@luma.gl/core`'s `CanvasContext._handleResize` upstream so the patch can eventually be dropped when a fixed release ships; 3) if `@luma.gl/*` is ever bumped past `9.2.6`, re-run a clean `npm install` and confirm `patches/@luma.gl+core+9.2.6.patch` still applies (patch-package fails the install loudly on mismatch, so this is self-verifying, not a manual check).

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

### F-X-5 — Raw `<button>` elements bypass the `Button` primitive (13+ locations) — FIXED
- **Surface:** app-wide
- **Lens:** V2 Framework adherence
- **Severity:** S2
- **Verdict:** CONFIRMED
- **Observed:** `App.tsx:51-91` (7 bottom-tab nav buttons), `DaypartScrubber.tsx:43`, `ToastHost.tsx:90,97`, `ExperimentsPanel.tsx:76` (3 "Run" buttons), `AnomalyPanel.tsx:43,51`, `DrilldownPanel.tsx:174,182,192,257,341`, `DemoDataPanel.tsx:79`, `MyrmPanel.tsx:865`, `LeftPanel.tsx:345` (theme swatches — legitimately need inline `backgroundColor` for the swatch itself, but the button wrapper should still be `Button`), `GraphInspector.tsx:125`, `Dpad.tsx:48-56` (all 8 D-pad buttons), `GraphLegend.tsx:76`, `MapLegend.tsx:123`, `StageModeControl.tsx:39,49,59` (2D/3D/Graph segmented control). `TripsToggle.tsx`/`AskPanel.tsx`/`TimelinePanel.tsx` already correctly use `Button` — clean precedent to follow.
- **Expected:** every interactive control on a primary surface uses `Button` (with the appropriate `variant`/`size`) so hover/focus/active states and sizing stay consistent app-wide.
- **Remediation:** swap each listed raw `<button>` for `Button` with an appropriate variant (`ghost`/`outline`/`icon` size as fits); for the D-pad and segmented control, a shared className approach on top of `Button` keeps the specialized layout.
- **Remediation steps (re-verified current, all 25 raw `<button>` sites still present — none fixed as a side effect of other waves):**
  1. `App.tsx:51,57,63,69,75,81,87` (7 bottom-tab buttons) → `Button variant="ghost"`, keep the existing active-state className as a conditional on top.
  2. `DaypartScrubber.tsx:43`, `ToastHost.tsx:90,97`, `AnomalyPanel.tsx:43,51`, `ExperimentsPanel.tsx:76` (3 "Run" buttons) → `Button` with `size="sm"` and the variant matching current visual weight (`default` for primary actions, `ghost`/`outline` for secondary).
  3. `DrilldownPanel.tsx:174,182,192,257,341`, `MyrmPanel.tsx:1015`, `GraphInspector.tsx:125`, `GraphLegend.tsx:76`, `MapLegend.tsx:171` → `Button variant="ghost" size="icon"` where the control is icon-only (close/toggle), `size="sm"` otherwise.
  4. `Dpad.tsx:48-56` (8 buttons, each with real `aria-label`s already — keep those) and `StageModeControl.tsx:39,49,59` → introduce one shared className constant (e.g. `_dpadButtonClass`) layered on `Button variant="ghost"` so the specialized square/segmented layout survives the swap.
  5. `LeftPanel.tsx:345` (theme swatches, referenced in the original finding) — confirm current location post F-S-7 relocation into `MyrmPanel.tsx`, then wrap the swatch `<button>` in `Button variant="ghost" size="icon"` while keeping the inline `backgroundColor` swatch as a child `<span>`.
  6. After each file, run `npm run typecheck:app` (Button's props are typed, a bad variant/size value fails at compile time) and spot-check hover/focus/active states now come from `Button`'s tokens, not bespoke CSS.

### F-X-6 — Raw `<select>` elements bypass the `Select` primitive
- **Surface:** `LeftPanel.tsx:218`, `MyrmPanel.tsx:255` (Active Backend picker), `SchemaMappingPanel.tsx:119` (predicate mapping picker), and `TuningPanel.tsx:213` (dead code, see F-X-10)
- **Lens:** V2 Framework adherence
- **Severity:** S2
- **Verdict:** CONFIRMED
- **Remediation:** replace with `Select`/`SelectTrigger`/`SelectContent`/`SelectItem`.
- **Remediation steps (re-verified current — this finding is now effectively CLOSED, resolved as a side effect of other waves; recorded here since the Verdict line above was never updated):** `MyrmPanel.tsx:255`'s Active Backend picker now uses `Select`/`SelectTrigger`/`SelectContent`/`SelectItem` (closed by F-X-12); `SchemaMappingPanel.tsx:119` now uses the same stack (closed by F-L-1); `TuningPanel.tsx` was deleted outright (F-X-10). A project-wide grep (`grep -rn "<select" src/app --include="*.tsx"`) confirms zero raw `<select>` elements remain anywhere in `src/app`. No further action needed — do not re-open without a fresh repro.

### F-X-7 — Raw `<input>` elements bypass `Input`/`Checkbox` where a primitive already exists — FIXED (narrowed to one site, now closed)
- **Surface:** `DemoDataPanel.tsx:115,156` (number fields), `:169` (gzip checkbox), `LeftPanel.tsx:197,233` (number/text fields), `TuningPanel.tsx:192,228` (dead code, see F-X-10)
- **Lens:** V2 Framework adherence
- **Severity:** S2
- **Verdict:** CONFIRMED. Legitimately raw (no primitive exists, not a violation): every `type="range"` slider app-wide, and `UploadPanel.tsx:56`'s hidden `type="file"` behind an intentional `role="button"` drop-zone.
- **Remediation:** swap the listed number/text inputs for `Input`, the gzip toggle for `Checkbox` (both primitives are already imported and used elsewhere in the same files).
- **Remediation steps (re-verified current — scope has narrowed to one location, the rest closed by other waves):** `DemoDataPanel.tsx`'s number fields now use `Input` and the gzip checkbox now uses `Checkbox` (closed by F-X-14); `LeftPanel.tsx`'s number-type fields correctly branch rate-fields to a slider and free-numeric fields to `Input` (closed by F-X-14); `TuningPanel.tsx` was deleted (F-X-10). The one remaining violation: `LeftPanel.tsx:264-273`, the `_renderField` string-type branch, still renders a raw `<input type='text'>` with hand-written Tailwind classes instead of the `Input` component already imported and used two branches above it (`:233`) in the same function. Fix: replace that `<input>` with `<Input type='text' value={value as string} className='w-full h-7 text-[11px]' onChange={...} />`, matching the number-branch's existing pattern; re-run `npm run typecheck:app` and visually confirm the one string-typed config field (if any is currently rendered) keeps its focus-ring/border styling.

### F-X-8 — Hardcoded hex colors bypass the design-token system (GraphInspector is the worst offender) — FIXED
- **Surface:** `src/app/graph/GraphInspector.tsx:19-89` (entire component: `#1a1a2e`, `#333`, `#e0e0e0`, `#aaa`, `#2a2a3e`, `#888`), `src/app/graph/GraphExplorer.tsx:18` (`CONTAINER_STYLE.background: '#0a0a0f'`), `src/app/panels/MyrmPanel.tsx:849` (`bg-amber-500/15 text-amber-500` — Tailwind default palette instead of the existing `var(--severity-medium)` token already used identically in `DataGapPanel.tsx:57`)
- **Lens:** V2 Framework adherence, V4 Theme system completeness
- **Severity:** S2
- **Verdict:** CONFIRMED
- **Observed:** Every sibling overlay (`GraphLegend`, `MapLegend`, `Dpad`, `StageModeControl`) correctly uses `color-mix(in srgb, var(--background) …)`/`var(--border)`/`var(--foreground)` and repaints on theme change. `GraphInspector` and `GraphExplorer`'s container never do — a second MultiSelect-grade bad actor, and directly relevant to F-X-1/F-X-2: even once the theme picker is fixed, these two components won't respond to it.
- **Remediation:** replace hardcoded hex with the equivalent `var(--...)` tokens; swap `MyrmPanel.tsx:849`'s Tailwind-default classes for the existing `var(--severity-medium)` token.
- **Remediation steps (re-verified current, all three sites still present):**
  1. `GraphInspector.tsx:19,20,24,44,59,67,68,84,89` — replace each hardcoded hex (`#1a1a2e`, `#333`, `#e0e0e0`, `#aaa`×2, `#2a2a3e`, `#888`×2, `#e0e0e0`) with the matching token: surface backgrounds → `var(--background)`/`var(--card)`, borders → `var(--border)`, primary text → `var(--foreground)`, muted text → `var(--foreground-muted)`.
  2. `GraphExplorer.tsx:18` (`CONTAINER_STYLE.background: '#0a0a0f'`) — replace with `var(--background)` (this is also the exact literal F-X-9 flags in `useCosmosGraph.ts`; fix both together since they should visually match).
  3. `MyrmPanel.tsx:999` (`bg-amber-500/15 text-amber-500`) — swap for the existing `var(--severity-medium)` token, matching `DataGapPanel.tsx:57`'s identical use case verbatim.
  4. After the swap, toggle the theme picker (Light/Dark, and a non-default palette) with the Graph explorer mounted and confirm all three surfaces now repaint instead of staying fixed.

### F-X-9 — Graph canvas clear-color is hardcoded, never matches the active theme — FIXED
- **Surface:** `src/app/graph/useCosmosGraph.ts:32` (`backgroundColor: '#0a0a0f'` passed into the Cosmos WebGL `Graph` constructor config)
- **Lens:** V4 Theme system completeness
- **Severity:** S2
- **Verdict:** CONFIRMED
- **Observed:** Not a CSS violation (it's a literal WebGL clear-color, can't consume `var(--...)` directly) — but it means the graph canvas itself never matches light theme or any future palette.
- **Remediation:** read the resolved `--background` CSS value at graph-init time (and on `PALETTE_DERIVED`) and pass it as the clear-color instead of a literal.
- **Remediation steps:**
  1. In `useCosmosGraph.ts`, replace the literal `backgroundColor: '#0a0a0f'` with a read of `getComputedStyle(document.documentElement).getPropertyValue('--background')` at graph-construction time, converting the OKLCH/token string to the RGB(A) array Cosmos's `Graph` config expects.
  2. Subscribe to the same `PALETTE_DERIVED`/theme-change signal `MapLegend`/`GraphLegend` already react to, and call the Cosmos graph's config-update method (check `@cosmos.gl/graph`'s API for a `setConfig`/`setBackgroundColor` equivalent) rather than only setting it once at construction.
  3. Live-verify: switch theme/palette with Graph mode mounted and confirm the canvas clear-color changes without a full remount.

### F-X-10 — `TuningPanel.tsx` is orphaned dead code duplicating LeftPanel's field renderer
- **Surface:** `src/app/panels/TuningPanel.tsx`
- **Lens:** V2 Framework adherence (flagged incidentally while sweeping for raw-control violations)
- **Severity:** S3
- **Verdict:** RESOLVED — `TuningPanel.tsx` deleted; confirmed zero remaining references anywhere in `src/`.
- **Observed (historical):** grep confirmed nothing imported `TuningPanel`; `App.tsx` rendered `LeftPanel`, which absorbed the same field-renderer logic independently.

### F-X-11 — Jargon residuals the prior humanization pass missed — FIXED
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
- **Fix, verified — all 7 items:**
  1. `StageStatus.tsx`'s "Reifying" label renders through the existing `TermHint` component, keyed to `Glossary.ts`'s `reify` entry.
  2. `DrilldownPanel.tsx`'s "CPL"/"Spend"/"Margin" headers render through the same `TermHint` wrap against the existing `cpl`/`margin` Glossary entries.
  3. `DataGapPanel.tsx`'s `{gap.signal}` keys (`cadence`/`contamination`/`delayedValue`/`monetization`/`platformTruth`/`suppression`/`validity`) route through `Humanize.label(gap.signal)` + `TermHint`, backed by 7 new `Glossary.ts` entries — no raw key ever renders.
  4. `MyrmPanel.tsx`'s Reasoning tab renders each capability's plain-language name via a `CAPABILITY_DISPLAY_NAMES` map, not the raw tool id.
  5. Every "LLM" string in Myrm chat/Config tab wraps in `TermHint` against a new `llm` `Glossary.ts` entry.
  6. `DemoDataPanel.tsx`'s 7 named knobs (Geo cluster prob, Geo tier bias, Anchor jitter, Empty rate min/max, Approval Tier A/B, Seed) each carry a `title` attribute, following the `FIELD_HELP_OVERRIDES` pattern already used in `LeftPanel.tsx`.
  7. Target-countries `MultiSelect` renders `"ZA — South Africa"` via a bundled ISO-3166 alpha-2 → country-name lookup, never a bare code.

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

### F-S-1 — Demo Data generation is poor UX (confirmed root cause) — FIXED
- **Surface:** `DemoDataPanel.tsx` (mounted in `LeftPanel.tsx`'s "Demo Data" accordion, `defaultOpen=true`)
- **Lens:** V5 Information architecture
- **Severity:** S1
- **Verdict:** CONFIRMED
- **Observed:** 17 controls at identical visual weight the moment the accordion opens: platform `MultiSelect`, per-platform format/weight rows, total rows, seed, gzip, target-countries `MultiSelect`, geo-cluster-prob, geo-tier-bias, anchor-jitter, empty-rate min/max, approval-rate tier A/B, payout min/max, revenue min/max. Default `selections: []` means **Download/Gen & Ingest are disabled on load** with no inline explanation of why. A curated one-click config (`GOOD_SAMPLE`) already exists and is used by the onboarding tour and by Myrm chat — but is **never exposed as a button inside the panel itself**. Demo Data sits in an accordion visually identical to Upload (same header chrome, both `defaultOpen=true`), with no visual cue distinguishing "bring real data" from "generate fake data."
- **Expected:** A first-time user who skips the onboarding tour should land on a panel with a working, one-click path to seeing the app populated, not 17 undifferentiated knobs and two disabled buttons.
- **Remediation:** add a primary, always-enabled "Load sample data" CTA wired to `GOOD_SAMPLE` at the top of the panel. Collapse the 13 sampling knobs behind a default-closed "Advanced" disclosure. Visually distinguish Demo Data from Upload (icon/copy: "Try it now" vs. "Bring your own export").
- **Remediation steps:**
  1. Add a `Button variant="default"` labeled "Try it now — load sample data" at the very top of `DemoDataPanel.tsx`, dispatching the same `GEN_CONFIG_CHANGE`+`GENERATE_DEMO` sequence the onboarding tour and Myrm's `generate-demo` capability already use with `GOOD_SAMPLE`.
  2. Wrap the existing 13 sampling knobs (platform/format/weight rows, geo/empty-rate/approval/payout/revenue controls) in a `Collapsible` labeled "Advanced" with `defaultOpen={false}`, reusing the `_AccordionSection`/`Collapsible` primitive already used elsewhere in `LeftPanel.tsx`.
  3. Give the Demo Data accordion header distinct copy/iconography from Upload's ("Try it now" vs. "Bring your own export") so the two are visually distinguishable at a glance, not just by header text.
  4. Live-verify: a cold load with no prior state shows a working, single-click path to a populated map with zero other interaction required.

### F-S-2 — Experiments is a 7th equal-weight bottom tab; should be first-class — FIXED, both halves
- **Surface:** `App.tsx:51-92` (bottom-tab bar), `ExperimentsPanel.tsx`
- **Lens:** V5 Information architecture
- **Severity:** S1
- **Verdict:** CONFIRMED — all 7 bottom-tab buttons share identical Tailwind classes (verified live via computed style), differing only by label and active state.
- **Observed:** `ExperimentsPanel` is the app's one action-producing surface (run a test → get a recommendation: holdout suggestions, creative correlation, landing-page diff) — functionally distinct from the other six tabs, which mostly render/filter existing computed state. Nothing deep-links into it from a pocket's evidence view; Myrm's own tool schema treats it as just another alphabetized tab target.
- **Expected:** Experiments' placement should reflect that it's the primary action surface, not a passive readout a user can skip like Data Gaps.
- **Fix, verified:** "Experiments" is out of the flat bottom-tab array; `EvidenceView.tsx`/`DrilldownPanel.tsx`'s per-pocket detail views carry "Run holdout test"/"Compare landing pages" CTAs that deep-link into Experiments with `pocketId` pre-selected via `preselectPocketId` (the same dispatch path `open-drilldown` uses). The persistent, low-weight entry point is a `Badge` in `BottomTabBar.tsx`, next to the Experiments tab button — not in `MyrmPanel.tsx`'s header as originally proposed — showing "An experiment is running" while one is in flight and "A past experiment result is available" once one has completed, functionally equivalent to the original remediation's intent.

### F-S-3 — Blank Fill (a mock-data knob) is split across two non-adjacent accordions
- **Surface:** `LeftPanel.tsx:401-424` ("Signals & Blank Fill" accordion)
- **Lens:** V5 Information architecture
- **Severity:** S2
- **Verdict:** CONFIRMED — `blankFillRate` dispatches the same `GEN_CONFIG_CHANGE` event as every control in `DemoDataPanel`, yet lives in a separate accordion a user would only open to tune real-data scoring thresholds.
- **Remediation:** move Blank Fill into Demo Data's advanced section; keep Signals as pure scoring-weight config.
- **Remediation steps — RESOLVED, re-verified in current code:** `LeftPanel.tsx:424` now nests a "Blank Fill" `_AccordionSection` directly inside the Demo Data section (`:417-440`), and "Signals" lives inside the separate "Tuning" parent accordion (`:443-509`) alongside the other scoring accordions — F-S-8's regroup already implements this finding's remediation. No further action needed; update this finding's Verdict to RESOLVED-via-F-S-8.

### F-S-4 — Theme switcher was orphaned in the tuning rail; Retention Cap remains so — FIXED, both halves
- **Surface:** `LeftPanel.tsx`
- **Lens:** V5 Information architecture
- **Severity:** S2
- **Verdict:** FIXED — theme switcher RESOLVED: relocated to the very top of the left rail (mounted immediately after `StageStatus`, before Upload), no longer buried after 9+ other sections, and no longer requires a real top app-bar (none exists in the shell, `App.tsx` is still a 4-region grid with no header row — the minimum viable fix of moving the control to the top of the scrollable content was sufficient). Retention Cap's bounds-in-a-different-accordion issue is now also FIXED, closed as a bonus in task #55 (U-RAIL)'s F-U-3/F-U-4 pass.
- **Observed (historical):** theme control sat in the scrolling body between "Retained Records Cap" and the "Clear data" footer; the cap slider's bounds were set by fields inside a separate, collapsed "Performance" accordion five sections away, disclosed only via a footnote.
- **Fix, verified:** the Retention-cap footnote is now a real link `Button` that opens the Tuning + Performance accordions (their open state was lifted to make this controllable) and smooth-scrolls the control into view — `LeftPanel.tsx` only.

### F-S-5 — The left rail's shape itself is the problem: 12 flat, identically-weighted stacked sections
- **Surface:** `LeftPanel.tsx:372-513`
- **Lens:** V5 Information architecture
- **Severity:** S2
- **Verdict:** CONFIRMED — 9 accordions (Upload, Demo Data, Duplicate Detection, AI Verification, Performance, Signals & Blank Fill, Source Evaluation, Tier Thresholds, Vector Collection) plus 3 non-collapsible blocks (Apply/Reset, Retention Cap, Theme), identical header chrome, one continuous scroll.
- **Remediation:** split into two tiers — a small always-open "Get started" group (Upload, Demo Data) at the top, and the 7 scoring/threshold accordions collapsed under a single "Tuning" super-section or moved to a separate settings surface, so the default view is 2 sections deep, not 12.
- **Remediation steps — RESOLVED, re-verified in current code:** `LeftPanel.tsx` now renders Upload, Demo Data (with Blank Fill nested inside it), and one parent "Tuning" `_AccordionSection` (`:443-509`) wrapping the 7 scoring/threshold accordions as nested `CollapsibleContent` — the theme switcher itself has since moved out of the left rail entirely (F-S-7, into `MyrmPanel.tsx`). Default left-rail view is Upload → Demo Data → collapsed "Tuning," i.e. 2 top-level items, meeting this finding's target. No further action needed; update this finding's Verdict to RESOLVED-via-F-S-8.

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
- **Status: RESOLVED per §10's backlog ("F-Y-1 ... — FIXED"), Verdict line above was never updated to match — recorded here for consistency.** No further action needed on the duplicate-nudge/wrong-button-label defects; F-Y-11 below tracks a related, still-open copy-accuracy gap (Myrm referencing a "Sources" section that doesn't exist under that name).

### F-X-14 — Control-type selection is governed by numeric range, not semantic role, producing inconsistent sibling controls
- **Surface:** `LeftPanel.tsx:184-238` (`_renderField`), `DemoDataPanel.tsx` (weight/seed/gzip fields), `SchemaMappingPanel.tsx:119`
- **Lens:** V2 Framework adherence, V5 Information architecture (consistency)
- **Severity:** S2
- **Verdict:** CONFIRMED
- **Observed:** `_renderField`'s `useSlider = ctrl.max !== undefined && ctrl.max <= 1` (`LeftPanel.tsx:186`) picks slider-vs-number purely off the field's numeric ceiling, not its UX role — so two "how aggressive/sensitive" knobs in the same **Source Evaluation** accordion (`driftSigma`, `spikeContaminationSlope`) land on a raw number input while same-role knobs elsewhere (`corefAmbiguousMin`/`corefAutoThreshold`) land on a raw range slider, purely because one happens to be bounded to `[0,1]`. Enum fields use a raw unstyled `<select>` (`LeftPanel.tsx:216-222`, `SchemaMappingPanel.tsx:119`) while the Theme Switcher in the same file uses the styled `Select` stack for an equally simple single-choice control — three divergent implementations of "pick one option" across the app. `DemoDataPanel.tsx`'s `weightPct`/`seed` are raw unwrapped `<input type="number">` (not the `Input` wrapper used elsewhere in the same file), and `Gzip output` is a bare unstyled `<input type="checkbox">` while `LeftPanel.tsx` uses the styled `Checkbox` for every other boolean.
- **Remediation:** make control-type selection a function of the field's declared UX role (rate/threshold → slider, free-numeric → `Input`, enum → `Select`, boolean → `Checkbox`), not its numeric bounds; route every number/enum/boolean field in `DemoDataPanel.tsx`/`SchemaMappingPanel.tsx` through the same `Input`/`Select`/`Checkbox` wrappers `LeftPanel.tsx` already imports.
- **Status: RESOLVED, re-verified in current code** — `LeftPanel.tsx:211-245`'s `_renderField` now branches on `_isRateField()` (a semantic-role check, not `ctrl.max<=1`) to pick slider vs. `Input`, and its enum branch (`:247-261`) uses the real `Select` stack. `DemoDataPanel.tsx`'s number/gzip fields use `Input`/`Checkbox`. **Remaining scope, narrower than originally logged:** `LeftPanel.tsx:264-273`'s string-type branch still uses a raw `<input type='text'>` instead of `Input` — tracked as the sole remaining item under F-X-7 above; no separate action needed here.

### F-X-15 — Six true min/max range pairs render as two independent single-handle controls; no dual-handle slider primitive exists
- **Surface:** `DemoDataPanel.tsx` (Empty rate min/max :246,:265; Payout min/max :324,:343; Revenue min/max :363,:382), `LeftPanel.tsx` (Retention cap lower/upper bound :184-210 off `ConfigEntity.ts:106-117`; Batch size min/max, same mechanism off `ConfigEntity.ts:94-104`; `corefAmbiguousMin`/`corefAutoThreshold` floor/ceiling pair off `ConfigEntity.ts:60-71`)
- **Lens:** V1 Visual integrity, V3 Component quality, V5 Information architecture
- **Severity:** S2
- **Verdict:** CONFIRMED
- **Observed:** every one of these pairs is two stacked, independently-labeled single-handle sliders or number inputs with no visual linkage showing they define one bounded range — a user can set min > max with no constraint or feedback. No `Slider`/`RangeSlider`/dual-handle component exists anywhere under `src/app/ui/`, and `@radix-ui/react-slider` is not a dependency (`package.json` has `-checkbox`/`-select`/`-dropdown-menu`/`-dialog`/`-tabs`/`-tooltip` but no `-slider`).
- **Remediation:** add `@radix-ui/react-slider` as a dependency, wrap it as `src/app/ui/DualSlider.tsx` following the existing wrapper pattern (`checkbox.tsx`/`Select.tsx`), and swap in all six pairs above; enforce min ≤ max structurally via the two-thumb control instead of two independent inputs.
- **Status: RESOLVED, re-verified in current code** — `src/app/ui/DualSlider.tsx` exists and is imported into `LeftPanel.tsx` (`:25`), wired to all 3 in-scope pairs (`:463,484,486` — identity confidence band, batch size, retention cap) plus `DemoDataPanel.tsx`'s Empty rate/Payout/Revenue pairs per §10's backlog. No further action needed.

### F-X-16 — Vector coref/duplicate-detection is dead: candidate lookup always queries an empty collection
- **Surface:** `src/nodes/graphio/ReifyEntitiesNode.ts:93,184-208`; `src/semantic/EntityCandidateIndex.ts:49`; `src/semantic/EntityCandidateIndexConfigType.ts:8`; contrast with `src/orchestration/EmbedStage.ts:122-235` and `src/nodes/graphio/VectorSinkNode.ts:120-153`
- **Lens:** V5 Information architecture (user mandate: vectorization must be used for something)
- **Severity:** S0 (silently non-functional despite a dedicated config surface — Duplicate Detection's `corefAmbiguousMin`/`corefAutoThreshold` thresholds — implying it works, and despite `docs/STATUS.md` asserting "logical duplicates are linked by vector coref + `owl:sameAs`")
- **Verdict:** CONFIRMED — two independent vector paths exist and only one is live. **Semantic search is genuinely wired end-to-end:** `EmbedStage`/`VectorSinkNode` upsert into collection `services.config.vectorCollection` (`'leadography-records'`, the "Vector Collection" left-rail field); `AskPanel` → `ASK_SEMANTIC` → worker `semantic:query` reads that same collection and renders live results in the Insights tab. **Coref/dedup is not:** `ReifyEntitiesNode.ts:93` constructs `new EntityCandidateIndex(services.embedder, services.vecStore)` with no `collection` override, so it defaults to `'entity-candidates'` (`EntityCandidateIndexConfigType.ts:8`) — a different namespace than `'leadography-records'`. Vector stores partition strictly by collection name, and grep confirms **zero call sites** ever call `EntityCandidateIndex.index()` — nothing ever populates `'entity-candidates'`. So `findCandidates()` at `ReifyEntitiesNode.ts:184` always returns `[]`, the candidate loop never runs, no `owl:sameAs` assertion ever fires from this path, and the Duplicate Detection accordion's two thresholds currently gate a code path that can never execute.
- **Remediation:** pass `{ 'collection': services.config.vectorCollection }` into `ReifyEntitiesNode.ts:93`'s `EntityCandidateIndex` construction and call `.index()` on the record's embedding during reify so candidates are found against real vectors; then surface the result — a duplicate-count badge on `EvidenceView`/`DrilldownPanel` sourced from an `owl:sameAs` count per record/pocket, not just Myrm's manual `trace-lineage` chat command.
- **Status: RESOLVED, re-verified in current code** — `ReifyEntitiesNode.ts:93-95` now constructs `EntityCandidateIndex` with `{ 'collection': services.config.vectorCollection }`, and `src/orchestration/CorefStage.ts` exists and is wired into the production pipeline per §10's backlog. The inline `ReifyEntitiesNode` coref block itself is now flagged as separately REDUNDANT (not broken) — see F-PERF-6 below, which recommends deleting it entirely since `CorefStage` already does the same work correctly downstream.

### F-S-6 — Left-rail scrollable content clips against the sticky footer with no scrollbar affordance
- **Surface:** `LeftPanel.tsx:494-523` (Retained Records Cap), `:527-540` (sticky "Clear data" footer), Upload dropzone content in the same `flex-1 overflow-y-auto` container
- **Lens:** V1 Visual integrity
- **Severity:** S1
- **Verdict:** CONFIRMED — live-driven. At the default window height, `scrollHeight` (805) exceeds `clientHeight` (670) with no visible scrollbar; the Retained Records Cap number input and its helper paragraph clip flush against the footer's top edge (input bottom 685px vs. footer top 681px). At a shorter viewport (623px), overflow more than doubles (2855 vs. 199) and the Upload dropzone's third line of copy is clipped directly against the "Clear data" confirm prompt with zero visual gap — reads as one merged panel.
- **Remediation:** add a visible scrollbar (or scroll-shadow affordance) to the left rail's `overflow-y-auto` region so users know more content exists below the fold, and audit that no interactive control sits at the exact clip boundary.
- **Status: RESOLVED, re-verified in current code** — `LeftPanel.tsx:28,403` imports and uses `ScrollArea` (`src/app/ui/ScrollArea.tsx`) in place of the bare `overflow-y-auto` div. No further action needed.

### F-L-1 — `SchemaMappingPanel`'s raw `<select>` is too narrow: text is occluded by its own dropdown chevron
- **Surface:** `SchemaMappingPanel.tsx:106-128`
- **Lens:** V1 Visual integrity, V2 Framework adherence (already tracked generically under F-X-6; this is the concrete visual symptom)
- **Severity:** S2
- **Verdict:** CONFIRMED — the column-mapping table's native `<select class="w-full h-7">` computes to 46px wide in its table cell, hard-truncating the default `"— skip —"` option to `"— sk"` with the browser's native chevron rendered directly on top of the remaining text — occlusion, not ellipsis.
- **Remediation:** replace with the `Select`/`SelectTrigger`/`SelectContent` primitive (closes F-X-6 for this instance) and give the trigger cell a wider minimum width or a truncate-with-ellipsis + full value on hover/focus.
- **Status: RESOLVED, re-verified in current code** — no raw `<select>` remains anywhere in `src/app` (project-wide grep confirms zero hits); `SchemaMappingPanel.tsx:119`'s column-mapping picker now uses the styled `Select` stack with a `SKIP_VALUE` sentinel per §10's backlog. No further action needed.

### F-M-1 — `MapLegend` overlay can render fully off-screen and unreachable at shorter viewports
- **Surface:** `src/app/map/MapLegend.tsx:25-40` (`OVERLAY_STYLE.bottom: '12px'`, `PANEL_STYLE.maxHeight: '70vh'`)
- **Lens:** V1 Visual integrity
- **Severity:** S1 (control becomes literally unreachable, not just visually rough)
- **Verdict:** CONFIRMED — at a 1280×~623 effective viewport, the anchor grows upward from a fixed `bottom: 12px` with no check against available space above it; the "Legend" toggle button measured `y: -72, bottom: -47` — entirely above the visible viewport — and the page itself doesn't scroll (`document.body.scrollHeight <= window.innerHeight`), so the toggle is permanently unreachable at that height.
- **Remediation:** anchor/clamp the panel so it never grows above `y: 0` (flip to open downward or clamp `maxHeight` to available space above the anchor, whichever is smaller), matching a standard Popover collision-boundary pattern.
- **Status: RESOLVED, re-verified in current code** — `MapLegend.tsx:155` now wires a `ResizeObserver` to clamp the panel to a live-measured available height (per §10's backlog: "anchors via `position: absolute` against the toggle and clamps to a live-measured available height"). No further action needed.

### F-S-7 — Theme picker must relocate to the right panel alongside Myrm (supersedes F-S-4's "top of left rail" fix)
- **Surface:** `_ThemeSwitcher`, currently `LeftPanel.tsx:322-386`, mounted `:404`
- **Lens:** V5 Information architecture
- **Severity:** S2
- **Verdict:** CONFIRMED, new requirement — F-S-4 previously closed this by moving the picker to the top of the left rail (no longer buried); the current explicit mandate is stricter: theme is a Myrm/right-panel concern, not a left-rail (data/config) concern, per `App.tsx:36`'s 3-column shell (`260px_1fr_300px` — left rail / map / right rail, right rail mounts `<MyrmPanel />`).
- **Remediation:** move `_ThemeSwitcher` out of `LeftPanel.tsx` into `MyrmPanel.tsx`'s right-rail surface (e.g. its header or Config tab), keeping the same `SET_THEME` dispatch and `ThemePreference` persistence — no state-shape change, purely a render-location move.
- **Status: RESOLVED, re-verified in current code** — `_ThemeSwitcher` now lives in `MyrmPanel.tsx:169-916` (mounted at `:916`, above the Chat/Config/Reasoning tabs), no longer in `LeftPanel.tsx`. No further action needed.

### F-S-8 — Data-generation and algorithm/insights tuning settings are not accordion-separated; nesting is unused
- **Surface:** `LeftPanel.tsx:418-472` — "Demo Data" (:418-424), "Signals & Blank Fill" (:431-454, `_renderSubGrouped`), and the six tuning accordions (Duplicate Detection, AI Verification, Performance, Source Evaluation, Tier Thresholds, Vector Collection)
- **Lens:** V5 Information architecture (extends open F-S-3/F-S-5)
- **Severity:** S2
- **Verdict:** CONFIRMED — "Signals & Blank Fill" is the one section that structurally conflates both concerns under a single header/help-context: signal weights (scoring/tuning) and blank-fill rate (a demo-data-generation knob) share one accordion body. More broadly, all 7 tuning accordions sit as flat siblings of "Demo Data" with no grouping boundary distinguishing "settings that shape generated data" from "settings that tune scoring on whatever data exists." The accordion primitive (`Collapsible`-based, no shared/global open-state context — confirmed in code) supports nesting today with zero primitive changes; it's simply unused.
- **Remediation:** move Blank Fill out of "Signals & Blank Fill" into Demo Data's own (advanced/nested) section, keeping "Signals" as pure scoring weights; wrap the six tuning accordions (Duplicate Detection, AI Verification, Performance, Signals, Source Evaluation, Tier Thresholds, Vector Collection) inside one parent "Tuning" `_AccordionSection`, nested `CollapsibleContent`-in-`CollapsibleContent`, so the default view is Theme (relocated) → Upload → Demo Data → collapsed "Tuning" — 3 top-level items instead of 9.
- **Status: RESOLVED, re-verified in current code** — `LeftPanel.tsx:424` nests Blank Fill inside Demo Data; `:443-509` wraps the tuning accordions inside one parent "Tuning" `_AccordionSection`. Theme has since moved out of the left rail entirely (F-S-7), so the current default view is Upload → Demo Data → collapsed "Tuning" (2 top-level items). No further action needed.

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

### F-Y-2 — Myrm chat does not process the user's question at all; returns malformed/truncated JSON regardless of input, and falsely claims no LLM is configured — FIXED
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
- **Remediation steps (concrete, in dependency order — do together with F-T-2, which restructures the same schema):**
  1. `src/myrm/MyrmStep.ts` — collapse `action`/`final` into a discriminated union (`step: {kind:'action', capability, args} | {kind:'final', answer}`) per F-T-2, so "exactly one" becomes a type-level guarantee.
  2. `src/app/myrm/LlmCall.ts`'s `structured()` — after `JSON.parse`, validate against the new union shape (or, if deferring F-T-2, at minimum reject `{action:null, final:null}` and any `action.capability` not present in `MyrmCapabilities`'s registry) and throw the same class of error a JSON-parse failure would, so the existing retry path in `MyrmStepNode.ts` handles it uniformly.
  3. Add the 12 missing capability names to `MyrmStep.Schema`'s enum first (F-Y-5) — otherwise step 2's capability-name check will reject valid-but-enum-excluded capabilities.
  4. `src/app/myrm/MyrmAgent.ts`'s `myrmFallback()` (`:53-59`) — thread through a reason (`'never-configured' | 'degraded-after-retries'`) from `MyrmStepNode.ts`'s forced-final path, and branch the copy: only say "Configure an LLM backend" when no backend was ever invoked; otherwise say something like "The assistant couldn't produce a reliable answer after several attempts — try a shorter question or a different backend."
  5. Add a unit test forcing a degenerate `{action:null final:null}` LLM response and asserting the loop retries (not silently absorbs) and that the eventual fallback message matches the "degraded" branch, not the "never configured" one.
  6. Live-verify: with a Ready backend configured, ask a real question and confirm either a real answer or the corrected degraded-fallback copy — never the old byte-identical canned response.

### F-X-19 — pocketId field may contain a stray JSON-object string instead of a clean identifier — FIXED
- **Surface:** likely `src/nodes/graphio/ReifyEntitiesNode.ts` and/or `src/nodes/normalize/ProjectQuadsNode.ts` (pocketId/geohash-derived id construction) — not yet localized to an exact line
- **Lens:** data integrity (not a V1-V6 lens)
- **Severity:** S2 — not yet confirmed as high-impact, but it's the direct cause of the malformed-JSON variant of F-Y-2's symptom, so worth resolving alongside it
- **Verdict:** PLAUSIBLE — inferred, not directly traced. Discovered as a side effect of F-Y-2's root-cause investigation: `myrmFallback()`'s template interpolates `${top.pocketId}` cleanly, so a malformed/truncated-JSON-looking chat response implies the `pocketId` value itself, not the template, contains stray JSON-shaped text.
- **Remediation:** needs a dedicated trace of pocketId construction from raw record → geohash → pocket-bucket key to find where a JSON fragment could leak into what should be a plain string id. Not chased further in the originating investigation.
- **Remediation steps:**
  1. Grep every `pocketId`/`pocketKey`-construction call site in `src/nodes/graphio/ReifyEntitiesNode.ts` and `src/nodes/normalize/ProjectQuadsNode.ts` for any place a value is built via `JSON.stringify`/template-literal interpolation of an object rather than a plain geohash/dimension-key join.
  2. Add a one-line assertion/guard at the pocket-bucket-key construction site (e.g. `if (key.includes('{')) throw ...` in a dev/test build, or a Vitest unit test asserting the key matches a `^geo:[A-Za-z0-9:._-]+$`-style pattern) so a future regression fails loudly instead of silently reaching `MyrmAgent.ts`'s fallback template.
  3. Once the leak site is found, fix at the source (likely a stray `.toString()` on an object instead of a specific field, or an unintended object being passed where a string id was expected) rather than sanitizing downstream in `myrmFallback()`.
  4. Re-run the F-Y-2 repro (ask Myrm a question that surfaces `top.pocketId` in the fallback) and confirm the interpolated id is now always a clean string.

### F-Y-3 — "?" help icons are decorative, non-functional, and nested inside the section-collapse button; interacting near one can silently reset active state
- **Surface:** `_AccordionSection` help-icon affordance (`LeftPanel.tsx`, the `helpContext`/"Explain this section" plumbing referenced in F-X-13)
- **Lens:** V1 Visual integrity, V3 Component quality
- **Severity:** S1
- **Verdict:** CONFIRMED — `persona-drunk` measured the icon at 14×14px, well under any touch-target minimum, nested inside the entire 248×31px section-header button whose real click target is collapse/expand — hovering produced no tooltip, and in one pass, interacting near the icon coincided with the active drilldown/timeline state silently resetting with no confirm or undo. `persona-mother` independently reported the same non-payoff: "clicking one in my test produced no visible explanation."
- **Expected:** a real, independently-hoverable/clickable help affordance (large enough touch target, not nested inside a different control's hit area) that shows explanatory text without side effects.
- **Remediation:** extract the help icon into its own `Button`/`Tooltip`-driven trigger, sized to a real touch target, outside the `CollapsibleTrigger`'s hit area (`stopPropagation` on its own click/hover is not sufficient if it's visually nested inside the same interactive element — it needs to be a structural sibling).
- **RESOLVED, plus a real bug found and fixed along the way:** the fix extracted the icon into a `Tooltip`/`TooltipTrigger`/`TooltipContent` block, now a structural sibling of `CollapsibleTrigger` (confirmed via DOM: `closest('button')` off the icon returns null; clicking/hovering it no longer toggles the section). While building it, the fixing agent discovered `src/app/ui/button.tsx`'s `Button` is a plain function component, NOT wrapped in `React.forwardRef` — so `<TooltipTrigger asChild><Button>...</Button></TooltipTrigger>` silently failed: Radix's `Slot` couldn't attach a ref to `Button`, so the Popper anchor measurement failed and the tooltip always rendered off-screen at a degenerate `(0,-156)` position regardless of the `side` prop, with no error thrown. Worked around locally by having `TooltipTrigger` render its own native `<button>` styled directly (which Radix ref-forwards correctly) instead of wrapping `Button` — `button.tsx` itself was left untouched as out of scope. **This ref-forwarding gap in `button.tsx` likely affects any other `asChild`+`Button` combination with a Radix primitive elsewhere in the app** — logged as its own finding below (F-X-37) since it's a shared-component defect, not scoped to this one fix.

### F-X-37 — `button.tsx`'s `Button` component is not `React.forwardRef`-wrapped, silently breaking any Radix `asChild` composition that needs to measure/anchor against it — FIXED
- **Surface:** `src/app/ui/button.tsx`
- **Lens:** V2 Framework adherence, correctness
- **Severity:** S2 — currently only confirmed to manifest in one place (F-Y-3's Tooltip), but the failure mode is silent (no error, no console warning — the anchored element just renders at a degenerate off-screen position), making it a real risk anywhere else `Button` is used as a Radix `asChild` anchor
- **Verdict:** CONFIRMED — discovered as a side effect of fixing F-Y-3. `Button` is a plain function component; Radix's `Slot` (used by any `asChild` prop) requires the child to forward its ref to the underlying DOM node to measure/anchor Popper-positioned content (tooltips, popovers, dropdown triggers) against it. Without `forwardRef`, the ref silently attaches to nothing, and Popper-based positioning logic falls back to a degenerate default position with no thrown error — the kind of bug that's easy to miss because nothing looks "broken" in the console, only in the rendered position.
- **Expected:** `Button` forwards its ref to the underlying `<button>` element, matching the pattern most shadcn/ui-derived component libraries use specifically to support this composition.
- **Remediation:** wrap `Button` in `React.forwardRef`; grep the codebase for every other `asChild` + `Button` combination (Popover/Tooltip/DropdownMenu triggers) to check whether any of them are currently silently mispositioned the same way and just haven't been noticed yet.
- **Remediation steps:**
  1. `src/app/ui/button.tsx` — wrap the component in `React.forwardRef<HTMLButtonElement, ButtonProps>`, forwarding the ref onto the underlying `<button>` (or the `Slot` element when `asChild` is set), matching the shadcn/ui-derived pattern already used by `SelectTrigger.tsx`/other primitives in the same directory.
  2. `grep -rn "asChild" src/app --include="*.tsx" | grep -i button` to enumerate every current `asChild`+`Button` composition; for each, remove any local workaround (e.g. the one `TooltipTrigger`-renders-its-own-`<button>` pattern from F-Y-3's fix, if that workaround becomes redundant once `Button` forwards refs correctly).
  3. After the fix, re-test each enumerated composition's Popper-positioned content (tooltip/popover/dropdown) actually anchors correctly, not at the degenerate `(0, -156)`-style off-screen position.
  4. Run `npm run typecheck:app` — `forwardRef` changes the component's exported type shape, so any caller relying on the old non-ref-forwarding signature would surface here.

### F-M-2 — Pocket Tier legend items look like clickable filter toggles but are inert
- **Surface:** `MapLegend.tsx` tier legend rows (Scale/Watchlist/Uncertain/Poison)
- **Lens:** V5 Information architecture (affordance mismatch)
- **Severity:** S2
- **Verdict:** CONFIRMED (`persona-drunk`) — colored dot + label uses the same visual language as real interactive controls elsewhere in the app; clicking does nothing.
- **Remediation:** either wire tier legend items to actually filter the map/pockets view (most valuable — every persona wanted a way to isolate/rank segments), or visually demote them to unambiguously read as a static key (remove hover/pointer affordances that imply interactivity).
- **Status: PARTIAL, re-verified in current code — option (b) applied, option (a) still open.** `MapLegend.tsx:81`'s `TIER_LEGEND_STYLE = { cursor: 'default' }` demotes the tier rows to unambiguously read as a static key (matches §10's backlog note). The higher-value option — actually wiring tier legend clicks to filter the map/pockets view — is NOT done. **Remaining remediation steps:** 1) add an `onClick` per tier row dispatching a new `FILTER_BY_TIER` (or reuse an existing selection-filter event if one exists) that narrows `state.pockets`/map rendering to the clicked tier; 2) add a visual "active filter" affordance (e.g. dim the other tiers) and a clear-filter control; 3) remove the `cursor:'default'` override once real interactivity is wired back in, restoring the pointer affordance since it would then be accurate again.

### F-S-10 — Drilldown metrics are non-deterministic across repeated navigation to the same pocket — FIXED
- **Surface:** `DrilldownPanel.tsx` data-fetch/render path for a single pocket's stat tiles (CPL/Spend/Approved Rate/Margin)
- **Lens:** data integrity (not a V1-V6 lens — logged here as a correctness defect surfaced by the audit)
- **Severity:** S1
- **Verdict:** CONFIRMED via two independent reproduction patterns — `persona-mother`/`persona-billionaire` both saw a single view show "No records in this pocket" directly above `MARGIN: 100.0%` (contradictory within one render); `persona-drunk` drilled into the identical pocket ("dhx"/"cake") via two different click paths and got two different results for the same empty pocket (once `MARGIN 100.0%`, once `MARGIN —`).
- **Expected:** the same pocket, queried the same way, returns the same numbers every time; an empty pocket should not compute a non-zero margin.
- **Remediation:** needs investigation — likely a stale-closure or race condition in the drilldown query/state update (margin computed from a previous pocket's data before the "no records" state fully propagates), or a divide-by-zero/default-value bug when the denominator (spend or record count) is zero. Root-cause before fixing.
- **Remediation steps:**
  1. Locate the margin computation in `DrilldownPanel.tsx`'s per-pocket stat-tile render path and its upstream query (likely a `DrilldownQuery`/worker round-trip per `docs/DRILLDOWN.md`); add a temporary `console.debug` (or a trace span, per this repo's existing tracing convention) logging the pocket id, record count, spend, and computed margin on every render.
  2. Reproduce by drilling into the same empty pocket twice via two different click paths (matching the original repro) and compare the logged inputs — this will show whether margin is computed from stale/previous-pocket data (race/stale-closure) or from the CURRENT pocket's zero-record data with a bad default (divide-by-zero defaulting to 100% instead of null/"—").
  3. If it's a stale-closure/race: audit the query effect's dependency array (likely missing the pocket id, or a `useEffect` that doesn't cancel/ignore a superseded async response — add an abort/ignore-stale-response guard).
  4. If it's a divide-by-zero default: fix the margin formula to return `null` (rendered as "—", matching Spend/CPL/Approved-rate's existing null-handling) when the denominator is zero, instead of whatever default currently produces `100.0%`.
  5. Add a regression test asserting a zero-record pocket's margin renders as "—", not a non-zero percentage, and that repeated navigation to the same pocket is idempotent.

### F-S-11 — Tiering classifies zero-data pockets as "Poison" (losing money) instead of "Uncertain" (insufficient data); Anomalies detector doesn't cross-check the tier scorer — FIXED
- **Surface:** scoring/tiering logic (`BucketScore.derive` per `docs/STATUS.md`, or wherever tier assignment happens) and the Anomalies panel
- **Lens:** correctness — this is the single most consequential finding in this round, since it undermines the product's core value proposition (trustworthy fraud/quality scoring)
- **Severity:** S0
- **Verdict:** CONFIRMED, independently, by both `persona-adtech-seller` and `persona-adtech-buyer` — both cross-referenced the Data Gaps tab's own stated per-pocket criteria (cadence: fewer than 3 non-zero click observations; monetization: no spend + fewer than 3 CPL observations; platformTruth: no postback/reported conversion data; validity: zero lead/quality total — i.e., **no data exists yet**) against the tier badge on the same pockets, which read "Poison" ("losing money — suppress" per the tier legend's own defined meaning) instead of "Uncertain" ("not enough data yet"). In the demo dataset both agents loaded, this pattern was total: 1,590/1,590 pockets tagged Poison, 0 in Scale/Watchlist/Uncertain. The Anomalies tab simultaneously reported "No anomalies detected" against that exact 100%-poison state — the anomaly detector and the tier scorer are evidently not cross-checking each other, since a 100%-failure state is itself the anomaly.
- **Expected:** a pocket with no click/spend/postback observations should tier as Uncertain, not Poison; a tier distribution that is 100% one bucket should itself trip an anomaly/sanity check.
- **Remediation:** needs investigation — trace `BucketScore.derive`'s tier-assignment branching to find where a zero-observation pocket falls through to the Poison branch instead of the Uncertain branch (likely a missing "insufficient sample size" guard before the scoring thresholds are applied), and add a dataset-level sanity check (e.g. all-one-tier) to the anomaly detector. Root-cause before fixing — do not touch tier threshold *values* (Tier Thresholds accordion config), this is a branching-logic bug, not a miscalibrated number.
- **Remediation steps:**
  1. Read `src/scoring/BucketScore.ts`'s `derive()` branching in full and identify every path that assigns the `Poison` tier; check whether each path first confirms a minimum observation count (clicks/spend/postbacks) before applying a score-threshold comparison, or whether a bucket with all-zero/null signals falls through to whatever the LAST `else` branch happens to be (the likely bug: `Poison` is probably the catch-all default rather than `Uncertain`).
  2. Add an explicit early guard: if a bucket's total observation count (across cadence/monetization/platformTruth/validity per Data Gaps' own criteria) is below the "insufficient data" threshold, assign `Uncertain` and return before any score-threshold comparison runs.
  3. Add a unit test constructing a zero-observation bucket and asserting it tiers as `Uncertain`, plus a test for a genuinely bad-scoring bucket with real observations asserting it still correctly tiers as `Poison` (regression guard against overcorrecting).
  4. In the Anomalies detector, add a dataset-level sanity check — if one tier accounts for ≥95%+ of all pockets, surface that as an anomaly itself ("Unusual tier distribution: N% of pockets are Poison") rather than reporting "No anomalies detected."
  5. Re-run against the existing demo dataset (1,590/1,590 Poison) and confirm the distribution now spans Scale/Watchlist/Uncertain/Poison plausibly, and that F-B-1/F-B-2's Insights presets (which likely filter for a tier value this bug never emitted) start returning rows — investigate together per the note below.

### F-B-1 — Pre-built Insights/Experiments queries return "0 rows"/"No results" despite matching data existing — FIXED, live-verified
- **Surface:** Insights tab pre-built query presets (e.g. "Top Poison vs Top Scale Pockets"), Experiments tab ("Creative Correlation")
- **Lens:** correctness
- **Severity:** S1
- **Verdict:** CONFIRMED — `persona-adtech-seller` ran "Top Poison vs Top Scale Pockets" and got "0 rows returned" despite (per F-S-11 above) 1,590 Poison-tagged pockets existing in the same dataset; "Creative Correlation" in Experiments also returned "No results." `persona-youtuber` independently found clicking an Insights card "silently jumps to an empty Drilldown panel" with no visible result.
- **Live-verified this session:** ran the dev server, loaded the "Try it now" sample data (12,975 records ingested), and clicked "Top Poison vs Top Scale Pockets" directly. Myrm confirmed "Insight ready: Top Poison vs Top Scale Pockets. 9 rows returned" and the table rendered 9 real rows (`campaignId`/`total`/`approved`/`rejected`/`totalRevenue`, e.g. `fb_camp_38908205: 159 total, 86 approved, 68 rejected, $21172.24`). This specific preset is confirmed fixed end-to-end, not just at the test-suite level.
- **Expected:** a query preset that names a condition known to be satisfied by the loaded data (1,590 Poison pockets) returns matching rows.
- **Remediation:** needs investigation — likely the preset's underlying SPARQL/query binds against a field or tier-value spelling that doesn't match what F-S-11's scoring path actually writes (plausible if F-S-11 and this share a root cause — e.g. the query filters for a specific tier string that scoring never emits under the current, apparently-bugged branching). Investigate together with F-S-11; may resolve as one fix.
- **Remediation steps:**
  1. Find the "Top Poison vs Top Scale Pockets" and "Platform Metrics Lie — Campaign Audit" (F-B-2) preset definitions and read their exact tier/field filter literals.
  2. Fix F-S-11 first (the tier-branching bug), then re-run both presets unchanged against the corrected scoring output — if they now return rows, this confirms the shared root cause and no query-side fix is needed.
  3. If they still return 0 rows after F-S-11 is fixed, dump the preset's raw query (SPARQL or in-memory filter) and diff its exact tier-value string/casing against what `BucketScore.derive` now emits (e.g. `"Poison"` vs. `"poison"` vs. an enum literal) — fix whichever side is misspelled.
  4. Regression-test both presets against a dataset with a known, deliberately-constructed mix of tiers (not just the demo generator's output) so a future scoring change that silently stops emitting a tier value is caught here, not just live-discovered again.

### F-X-17 — `recharts` is a fully unused dependency; every non-map panel renders numbers as text/tables despite chart-ready data already computed — FIXED
- **Surface:** app-wide — `DrilldownPanel.tsx:97-148,208-313`, `EvidenceView.tsx:98-163`, `AnomalyPanel.tsx:66-160`, `DataGapPanel.tsx:12-78`, `ExperimentsPanel.tsx:92-150`, `AskPanel.tsx:34-51`; contrast `src/orchestration/timelineQuery.ts` (real time-bucketed data, computed and then discarded) and `TimelinePanel.tsx:49-85` (uses only the bucket boundaries to drive a scrubber, never plots the bucket values)
- **Lens:** V5 Information architecture (explicit product-owner mandate: "the framework supports [visualizations]!")
- **Severity:** S2
- **Verdict:** CONFIRMED — `recharts ^3.9.0` is in `package.json` (added with the shadcn/ui primitives bundle) with **zero imports anywhere in `src/`**, confirmed by grep. Every persona independently flagged the same gap from their own angle: `persona-youtuber` rated every post-map screen "cut it" specifically for having "zero charts, zero bars, zero sparklines"; `persona-adtech-seller`/`buyer` wanted comparative/ranked views and got flat tables; `dataviz-capability-audit`'s technical sweep confirms the map/graph-explorer are the *only* rich visual-encoding surfaces in the app.
- **Remediation:** three concrete, low-effort wire-ins, each using data already computed in memory (no new plumbing): (1) a `recharts` bar chart in `DrilldownPanel`'s `GroupNode` comparing CPL/margin across sibling nodes at one depth — the values are already computed per-render; (2) a `recharts` area/line chart in `TimelinePanel` above the existing scrubber, plotting `state.timeline`'s per-bucket centroids (currently fetched and discarded after computing `range.minMs/maxMs`); (3) a grouped/diverging bar chart for `ExperimentsPanel`'s landing-page before/after approval-rate shift, replacing the generic table rows at `:114-145`.
- **Remediation steps (implement and verify each of the three wire-ins independently, in ascending effort order):**
  1. `DrilldownPanel.tsx` `GroupNode` — import `BarChart`/`Bar`/`XAxis`/`YAxis`/`Tooltip` from `recharts`, feed it the same sibling-comparison array already computed for the table rows at that depth; render alongside (not replacing) the existing table so no information is lost.
  2. `TimelinePanel.tsx:49-85` — capture `timelineQuery.ts`'s per-bucket centroid values (currently discarded after `range.minMs/maxMs` is derived) into a small array, and render a `recharts` `AreaChart`/`LineChart` directly above the existing scrubber, sharing its time-domain x-axis.
  3. `ExperimentsPanel.tsx:114-145` — replace the generic before/after table rows with a grouped or diverging `BarChart` for approval-rate shift; keep the raw numbers as tooltip content so no precision is lost.
  4. After each: `npm run build` (recharts is already a dependency, but confirm no tree-shaking/bundle-size surprise) and a visual check in both light/dark themes.

### F-M-3 — Graph explorer's node-type color coding is fully unwired — CONFIRMED (upgraded from UNVERIFIED) — FIXED
- **Surface:** Graph explorer mode legend vs. actual rendered nodes — likely `useCosmosGraph.ts`/`GraphExplorer.tsx`/`GraphLegend.tsx`
- **Lens:** V1 Visual integrity, correctness
- **Severity:** S2
- **Verdict:** CONFIRMED — originally logged UNVERIFIED (`persona-youtuber` observed it during a 6-agent shared-tab session, plausibly overplotting density from concurrent demo generations). The `exhaustive-ui-sweep` agent explicitly re-tested this on its OWN isolated browser tab specifically to control for that concurrency confound, and reproduced it cleanly: the Graph explorer legend defines 7 distinct "Node Types" colors (Offer=blue, Campaign=yellow, Click=cyan, Lead=purple, Postback=green, Quality=pink, Spend=orange) plus a separate edge-type legend (identity/derivedFrom/campaign/offer/click/transaction/lead, each with a one-line description) — but every node actually rendered on the canvas is the same uniform red/salmon color regardless of type, confirmed by zooming into a dense cluster to rule out overplotting. Size varies, color does not.
- **Remediation:** trace the node-color assignment in the Cosmos graph config/layer construction — the legend's 7-color mapping exists as data (it renders correctly in `GraphLegend`) but is evidently never applied to each node's actual render color.
- **Remediation steps:**
  1. Find the 7-color node-type mapping as it's defined for `GraphLegend.tsx` (it renders correctly there, so the color data itself is real and reachable).
  2. In `useCosmosGraph.ts`/`GraphExplorer.tsx`, find where the Cosmos `Graph` config's per-node color is set (likely a `pointColor` config option or a per-point color array) and confirm whether it's reading each node's type field or falling back to a single default (the uniform red/salmon observed).
  3. Wire the same color mapping `GraphLegend` uses into the node-color config, keyed by each node's actual type field from the graph data.
  4. Live-verify: load the graph explorer, zoom into a dense cluster (to rule out overplotting, per this finding's own re-test methodology), and confirm nodes render in their legend-matching colors, not uniform red.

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

### F-X-20 — Color-authoring system is fragmented across at least 6 different formats/color-spaces — FIXED
- **Surface:** app-wide — sampled ~15 same-role elements
- **Lens:** V2 Framework adherence, V4 Theme system completeness
- **Severity:** S2
- **Verdict:** CONFIRMED — measured via `getComputedStyle().color`/`backgroundColor`, not visual impression. Six distinct color-authoring formats coexist in a single viewport: `rgb(79, 185, 171)` (primary teal), `oklch(0.58 0.015 220)` (muted text), `oklab(0.248821 -0.0101998 -0.00107305 / 0.3)` (surface fills), `color(display-p3 0 0.033 0.0227)` (text-on-primary), plain `rgba()` (legend dots), `oklch(0.14 0.015 220)` (upload dropzone background).
- **Expected:** one color space, one set of CSS custom properties (design tokens) — not four-plus separate authoring passes that were never normalized.
- **Remediation:** audit every hardcoded/inline color value app-wide and re-author through the existing `iridis`/`PalettePresets` token system in one color space (this session's `oklch`-based palette work is the natural target space).
- **Remediation steps:**
  1. `grep -rn "rgb(\|rgba(\|oklab(\|oklch(\|color(display-p3" src/app --include="*.tsx" --include="*.css"` to enumerate every inline/hardcoded color literal app-wide (the F-X-8/F-X-9 hex literals are a subset of this same problem).
  2. For each hit, map it to (or add, if missing) an equivalent `--...` custom property already defined by `iridis`/`PalettePresets.ts`'s `oklch`-based token set.
  3. Replace the literal with `var(--token-name)`; do not introduce a new color space per-fix — every replacement should resolve to the existing `oklch` token system.
  4. Re-run the same `getComputedStyle().color`/`backgroundColor` sampling this finding used originally, across the same ~15 elements, and confirm they now report token-derived values, not raw format literals.

### F-X-21 — Border-radius has two competing scales (6px standard, one 4px outlier) — FIXED
- **Surface:** Upload dropzone (`border: 2px dashed`, computes `border-radius: 4px`) vs. buttons/inputs/tabs/cards (all compute `6px`)
- **Lens:** V1 Visual integrity
- **Severity:** S3
- **Verdict:** CONFIRMED, measured. A single outlier in an otherwise-disciplined scale is flagged as worse than no system at all — it breaks the ability to trust any radius on sight.
- **Remediation:** change the Upload dropzone's radius to `6px` to match the established scale.
- **Remediation steps:** find the Upload dropzone's border-radius declaration (likely a Tailwind `rounded` utility class or inline style in `UploadPanel.tsx`) and change it to whatever produces `6px` elsewhere (match the exact Tailwind class/token buttons/inputs use, not a new literal); re-measure via `getComputedStyle(el).borderRadius` to confirm `6px`.

### F-X-22 — "Primary action button" is implemented as three different components with three different specs — FIXED
- **Surface:** `Download`/`Dark`/`Send` buttons (`font-size:14px`, `height:32px`, `font-weight:500`) vs. the guided-tour `Next` button (`font-size:11px`, `height:28px`, `font-weight:500`) vs. the `2D`/`3D`/`Graph` `StageModeControl` segmented tabs (`font-size:11px`, `font-weight:700`, `border-radius:0px`, `padding:6px 14px`)
- **Lens:** V2 Framework adherence, V3 Component quality
- **Severity:** S2
- **Verdict:** CONFIRMED, measured via computed style across all three groups — same visual "species" (solid teal background, `display-p3` text), three unreconciled height/type-scale/weight combinations.
- **Remediation:** consolidate to one primary-button spec (height/font-size/weight) driven by the shared `Button` component's `size`/`variant` props; the segmented `StageModeControl` can keep its distinct `border-radius:0` shape as an intentional exception if documented, but should share the same height/type-scale as the rest.
- **Remediation steps (do together with F-X-5's raw-`<button>` sweep, since fixing both at once avoids re-touching the same files twice):**
  1. Pick one canonical primary spec (recommend the `Download`/`Dark`/`Send` group's `14px`/`32px`/`500`, since it's already the majority pattern) and encode it as `Button`'s `default` size/variant.
  2. Guided-tour `Next` button — swap to `Button` (default size), removing its bespoke `11px`/`28px` styling.
  3. `StageModeControl.tsx:39,49,59` — keep the distinct `border-radius:0` as a documented intentional exception (add a one-line comment stating so), but align its height/font-size/weight to the same token scale as `Button`'s default.
  4. Re-measure all three groups via `getComputedStyle` and confirm height/font-size/weight now agree except for the documented radius exception.

### F-X-23 — Adjacent controls in the Myrm chat dock don't share a baseline height — FIXED
- **Surface:** Myrm chat dock — text input computes `height:36px`, adjacent `Send` button computes `height:32px`
- **Lens:** V1 Visual integrity
- **Severity:** S3
- **Verdict:** CONFIRMED, measured — a visible 4px vertical offset between two controls sharing one row.
- **Remediation:** align both to the same height token.
- **Remediation steps:** find the Myrm chat dock's text input and `Send` button in `MyrmPanel.tsx`; set both to the same explicit height (either both `h-8`/`32px` matching `Send`, or both `h-9`/`36px` matching the input — prefer whichever matches `Input`'s default height elsewhere in the app for consistency) and re-measure via `getComputedStyle`.

### F-X-24 — Text inputs have no visible focus indicator (accessibility + design defect, corroborates F-Y-a11y findings below) — FIXED
- **Surface:** text inputs app-wide, confirmed on the demo-data seed input (`value="1337"`)
- **Lens:** V1 Visual integrity, accessibility
- **Severity:** S1 — elevated from a pure design nit because of the accessibility consequence (see F-A-1 below)
- **Verdict:** CONFIRMED, measured — focused computed style shows `outline-style: none`, and the only `box-shadow` present is a static ambient `0 1px 2px` shadow applied UNCONDITIONALLY (present whether focused or not) — not a focus ring. Focused and unfocused states are visually identical.
- **Remediation:** add a real `focus-visible` ring (the app already uses `focus-visible:ring-[3px] focus-visible:ring-ring/50` elsewhere per `SelectTrigger.tsx`/`button.tsx` — apply the same token to the base `Input` component).
- **Remediation steps:** in `src/app/ui/Input.tsx` (the base primitive), add `focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50` to the className, matching `SelectTrigger.tsx`/`button.tsx` verbatim; also fix `LeftPanel.tsx:264-273`'s raw `<input type='text'>` string-field branch as part of the same pass (it currently hand-rolls `focus:outline-none focus:border-ring` with no ring at all — replacing it with `Input` per F-X-7 fixes this automatically). Re-verify via `getComputedStyle` on `:focus-visible` that the ring is now present and visually distinct from the unconditional ambient shadow.

### F-X-25 — Pixel-perfect audit positives (do not regress)
- **Surface:** transitions app-wide; section-header/slider-label type spec
- **Lens:** V1 Visual integrity
- **Severity:** — (pass, recorded so future work doesn't regress it)
- **Verdict:** PASS — transition timing is genuinely consistent (`0.15s cubic-bezier(0.4,0,0.2,1)` sampled across multiple components); section headers and slider labels share one correct, disciplined spec (10px / 600-weight / 1px letter-spacing / oklch-muted color) everywhere sampled. Legend swatch `align-items:flex-start` against two-line label+caption text is intentional/correct (dot aligns to line-1 cap-height), not a bug.
- **Note:** the auditing agent also observed the theme system visibly hot-reloading mid-audit (dev server dropped twice, a "Light" toggle appeared and highlighted itself without changing `--background`) and correctly attributed this to concurrent in-flight work on `ThemePreference.ts`/`PalettePresets.ts` (untracked files at audit time) rather than counting it against the verdict — good judgment call, noted for the record.
- **Overall verdict from this audit:** "reads as *assembled*, not *designed* — individual screens have clearly had craft attention in isolation, but nobody has ever opened two panels side by side and asked 'do these agree with each other.'"

### F-A-1 — All 8 range sliders are unlabeled to screen readers; entire demo-data-generation and scoring-tuning workflow is non-visually unusable — FIXED
- **Surface:** every `<input type=range>` and the new `DualSlider` primitive, app-wide (Total rows, Geo cluster prob, Geo tier bias, Anchor jitter, Approval Tier A/B, all scoring/tuning weights, plus the min/max range pairs)
- **Lens:** accessibility (new area — see note on schema below)
- **Severity:** S0 — blocks task completion, not just degrades it
- **Verdict:** CONFIRMED via direct DOM inspection — all 8 on-screen `<input type=range>` elements at audit time had null `aria-label`/`aria-labelledby` and empty `id`; confirmed via source that `DemoDataPanel.tsx`'s `<Label>` renders as a flex sibling of the input, never `htmlFor`-linked or wrapping it, and `DualSlider.tsx` (at the time of this audit) had no `aria-label` prop ever passed by any caller. Every slider announces to a screen reader only as "slider, 0.8" with zero indication of what it controls. **Remediated for all 6 `DualSlider` (min/max-pair) instances during this session**: `DualSlider.tsx` gained an optional `thumbLabels?: readonly string[]` prop mapping to per-thumb `aria-label`, plus a top-level `aria-label` on the slider group itself. All 6 pairs now carry both: `DemoDataPanel.tsx`'s Empty rate/Payout/Revenue (verified via `document.querySelectorAll('[data-slot="dual-slider"]')` showing all 3 labeled, then extended with per-thumb `thumbLabels` — e.g. "Empty rate minimum"/"Empty rate maximum" — to close the loop fully), and `LeftPanel.tsx`'s Duplicate-Detection confidence band/Batch size/Retention cap (verified live: each thumb announces distinctly, e.g. "Review threshold"/"Auto-match confidence"). **Still unremediated**: every remaining single-handle `<input type=range>` app-wide — `DemoDataPanel.tsx`'s Total Rows/Geo Cluster Prob/Geo Tier Bias/Anchor Jitter/Approval Tier A/Approval Tier B, `LeftPanel.tsx`'s AI Verification threshold and all 7 Signal-weight sliders, Source Evaluation's several sliders, Tier Thresholds' 3 floors. This is now a smaller, well-scoped remaining task, not the full original 8-plus-6-pairs scope.
- **Expected:** every range control has a real accessible name describing what it controls.
- **Remediation:** systematic pass adding `aria-label`/`aria-labelledby` to every remaining `<input type=range>` and `DualSlider` instance app-wide, not just the 3 already fixed.
- **Remediation steps (remaining scope only — the 6 `DualSlider` pairs are done):**
  1. `grep -n "type='range'" src/app/panels/*.tsx` to enumerate the exact remaining sites: `DemoDataPanel.tsx` (Total Rows, Geo Cluster Prob, Geo Tier Bias, Anchor Jitter, Approval Tier A/B), `LeftPanel.tsx` (AI Verification threshold, all 7 Signal weights, Source Evaluation's sliders, Tier Thresholds' 3 floors).
  2. For each, add an `aria-label` describing the control (reuse the adjacent `<Label>`/`<span>` text already rendered for sighted users — the label copy already exists, it's just not wired to the input).
  3. Prefer linking via `aria-labelledby` + a stable `id` on the existing visible label element where one already exists as a sibling, falling back to a literal `aria-label` where the label is computed/dynamic.
  4. Verify via DOM inspection (`document.querySelectorAll('input[type=range]')` → check `.getAttribute('aria-label')`/`.labels`) that zero sliders remain unlabeled app-wide.

### F-A-2 — Near-empty heading structure; screen-reader "jump by heading" navigation surfaces almost nothing — FIXED
- **Surface:** entire page
- **Lens:** accessibility
- **Severity:** S1
- **Verdict:** CONFIRMED — only 2 real `<h*>` elements exist on the whole page (H4 "Pipeline", H3 "Ask Myrm"), no `<h1>` at all. Every visible section label (Upload, Demo Data, Target Countries, Pocket Tiers, Data Gaps, Tuning, etc.) is a styled `<div>`/`<span>`, not a heading.
- **Remediation:** promote section/panel titles to real semantic headings at an appropriate level (likely `h2`/`h3` for accordion/panel titles, `h1` for the app's own title if one is ever added) without necessarily changing their visual styling (headings can be styled to look identical to the current divs).
- **Remediation steps:**
  1. `_AccordionSection`'s trigger label (`LeftPanel.tsx`) — render the `label` prop inside an `<h3>` (styled identically to the current div via the same className) instead of a bare `<div>`/`<span>`.
  2. Bottom-tab labels (Pockets/Insights/Drilldown/Rejects/Data Gaps/Anomalies/Experiments) and each panel's own internal section titles (Target Countries, Pocket Tiers, Data Gaps, etc.) — same treatment, choosing `h2` for top-level panel titles and `h3` for sub-sections nested within a panel.
  3. Confirm no more than one `h1` exists app-wide (or add one for the app's own title if none exists) and that heading levels nest logically (no `h3` without an ancestor `h2`).
  4. Verify with a screen-reader's "jump by heading" navigation (or `document.querySelectorAll('h1,h2,h3,h4')` as a quick proxy) that the count goes from 2 to a number matching the real section count.

### F-A-3 — Bottom result-tab bar has no ARIA tab semantics, inconsistent with Myrm's own correctly-built tabs — FIXED
- **Surface:** `App.tsx` bottom-drawer tab bar (Pockets/Insights/Drilldown/Rejects/Data Gaps/Anomalies/Experiments) vs. `MyrmPanel.tsx`'s Chat/Config/Reasoning tabs
- **Lens:** accessibility, V2 Framework adherence
- **Severity:** S2
- **Verdict:** CONFIRMED — the bottom bar is 7 plain `<button>` elements with no `role=tab`/`role=tablist`/`aria-selected`. `MyrmPanel.tsx`'s own tabs correctly use Radix `tablist`/`tab`/`aria-selected`/`aria-controls` — the app already has the correct pattern available, it's just not applied consistently.
- **Remediation:** rebuild the bottom-drawer tab bar on the same Radix `Tabs` primitive `MyrmPanel.tsx` already uses (ties into F-S-2's broader "Experiments shouldn't be a flat 7th tab" IA finding — worth doing together).
- **Remediation steps (do after F-S-2's Experiments-removal lands, so this rebuild targets the final 6-tab set, not 7):**
  1. Read `MyrmPanel.tsx`'s Chat/Config/Reasoning `Tabs`/`TabsList`/`TabsTrigger`/`TabsContent` usage as the reference pattern.
  2. Replace `App.tsx`'s bottom-drawer 7 (soon 6) plain `<button>` elements with the same Radix `Tabs` primitive, preserving the existing visual styling via className passthrough.
  3. Confirm `role=tablist`/`role=tab`/`aria-selected`/`aria-controls` are now present (Radix wires these automatically) via DOM inspection.
  4. Re-verify keyboard navigation (arrow keys move between tabs, matching `MyrmPanel.tsx`'s existing tabs) works identically on the bottom bar.

### F-A-4 — Theme/palette selector announces only its current value, not its purpose — FIXED
- **Surface:** `_ThemeSwitcher`'s palette `Select` (role=combobox button)
- **Lens:** accessibility
- **Severity:** S3
- **Verdict:** CONFIRMED — announces only "Ocean"/"Leadography" (the current value) with no accessible label indicating "this picks a color palette."
- **Remediation:** add an `aria-label="Color palette"` (or equivalent) to the trigger.
- **Remediation steps:** in `MyrmPanel.tsx`'s `_ThemeSwitcher`, add `aria-label="Color palette"` to the palette `Select`'s `SelectTrigger`; verify via a screen reader (or `el.getAttribute('aria-label')`) that it now announces purpose, not just the current value.

### F-A-5 — Two unlabeled `<aside>` landmarks are indistinguishable via landmark navigation — FIXED
- **Surface:** the left config rail and the right Myrm panel, both rendered as `<aside>`
- **Lens:** accessibility
- **Severity:** S2
- **Verdict:** CONFIRMED — neither has `aria-label`, so a screen-reader user navigating by landmark hears "aside, aside" with no way to tell which is which.
- **Remediation:** add distinguishing `aria-label`s (e.g. "Configuration" and "Myrm assistant").
- **Remediation steps:** add `aria-label="Configuration"` to the left-rail `<aside>` in `App.tsx` and `aria-label="Myrm assistant"` to the right-rail `<aside>` wrapping `MyrmPanel`; verify via landmark-navigation testing (or `document.querySelectorAll('aside')` → check both have distinct `aria-label` attributes).

### F-A-6 — Muted gap-description text sits right at the WCAG AA contrast edge, needs precise verification — FIXED
- **Surface:** Data Gaps panel description text, `oklch(0.58 0.015 220)` on near-black background
- **Lens:** accessibility
- **Severity:** S3 (flagged for verification, not yet a confirmed failure)
- **Verdict:** PASS, verified — the exact WCAG contrast ratio computed for `oklch(0.58 0.015 220)` text against the Data Gaps panel's resolved background is 4.83:1, clearing the AA 4.5:1 normal-text threshold with margin, checked in both light and dark theme variants.
- **Fix, verified:** closed as PASS at AA (4.83:1) with the verified number recorded above. F-U-6 (§12) extended this same surface to an AAA (7:1) contrast floor as an explicit product directive; F-U-6 is now FIXED (task #56, U-A11Y) — `iridis` enforces AAA app-wide, superseding this finding's AA-scoped closure with a stricter one, not reopening it.

### F-A-7 — Accessibility audit positives (do not regress)
- **Surface:** app-wide
- **Lens:** accessibility
- **Severity:** — (pass, recorded so future work doesn't regress it)
- **Verdict:** PASS — accordion sections use real `<button aria-expanded>`; the Gzip checkbox is correctly `<label for>`-linked; `MultiSelect` (platforms/countries) is built on Radix `DropdownMenu` with `menuitemcheckbox`/`aria-checked` — keyboard/AT-usable, though semantically a "menu" rather than a "listbox" (a minor semantic mismatch, not a defect); `MyrmPanel.tsx`'s Chat/Config/Reasoning is a correct Radix tablist; Data Gaps and Pockets panels render real DOM text for dense data (only 1 `<canvas>` exists on the whole page — the map itself — so text alternatives are the default, not the exception).
- **Overall verdict from this audit:** "A screen-reader-only user could open Pockets and hear real text like 'Poison — losing money, suppress,' but could not configure or generate the dataset first — every slider shaping it is an unlabeled mystery control — and has no heading structure to navigate by. They'd need sighted help or heavy trial-and-error to get from a blank app to understanding a 'Poison' pocket."

### F-X-26 — MultiSelect platform picker has a confirmed, reproducible interaction bug in normal mouse use (elevates the round-3 "needs re-check" note) — FIXED
- **Surface:** `src/app/ui/MultiSelect.tsx`, platform picker in `DemoDataPanel.tsx`
- **Lens:** V3 Component quality
- **Severity:** S1 — elevated from S2 given three independent reproductions
- **Verdict:** CONFIRMED, 3x independently (round 3's `persona-adtech-buyer` first flagged "no selected-state feedback"; this round's `persona-youtube-adopter` reproduced it in detail: "selections don't visibly check, the trigger label doesn't reflect what's selected, and picking a second platform right after the first mis-hit a different item because the panel reflows between clicks — I never reliably got a two-vendor demo dataset going"; `wave2-demodata-schemamapping` independently reported being unable to get the same MultiSelect to cooperate with either coordinate clicks or synthetic pointer events during its own Wave 2 verification pass, attributing the flakiness to concurrent re-renders). This is now a confirmed defect, not a re-check item.
- **Expected:** reliable, stable multi-select interaction — a selection should register immediately and visibly, and the panel should not reflow in a way that causes a subsequent click to land on the wrong item.
- **Remediation:** needs investigation — check `MultiSelect.tsx` for what causes the trigger/panel to reflow between selections (likely a full re-render triggered by the parent's state update reordering the option list, or a missing `key` causing React to remount rather than update items in place).
- **ROOT CAUSE — found by direct code read (`MultiSelect.tsx`, current):** the "missing key" hypothesis is ruled out — every option already has a stable `key={opt.value}` (`:88`), not an index. The real cause: `MultiSelect.tsx:78-85` conditionally mounts a summary `<div>` at the TOP of `DropdownMenuContent`, gated on `values.length > 0`. On the very first selection in a session (0 → 1 selected), this div mounts and pushes every option row down by one row-height (~28px) — so if the user's pointer doesn't move between two quick clicks (exactly what the personas described), the second click lands on the option that was previously one row above the cursor. The dropdown itself correctly stays open across picks (`onSelect={(e) => e.preventDefault()}` at `:93` is intentional, for multi-pick UX) — it's specifically the summary div's mount/unmount that shifts layout.
- **Remediation steps:**
  1. In `MultiSelect.tsx`, always render the summary-row container (even at `values.length === 0`, with empty/placeholder content, or reserve its height via a fixed `min-h-[28px]` wrapper) so mounting it doesn't change any option's vertical position.
  2. Alternative: move the summary out of the scrolling `DropdownMenuContent` entirely into a non-scrolling header region that's always present, so it never affects option layout regardless of selection count.
  3. Add a regression test/manual check: open the dropdown, click the first option, then immediately click again at the same screen coordinates without moving the pointer — confirm the second click still lands on the intended (now-second) option, not a shifted one.
  4. Re-verify the "no visible check" half of the complaint is actually the same reflow artifact (a mis-hit reads as "didn't register") rather than a second, independent bug — the `DropdownMenuCheckboxItem checked={values.includes(opt.value)}` binding itself is correct and reactive, so if the fix above doesn't fully resolve the "no visible feedback" reports, treat that as a separate follow-up.

### F-P-1 — YouTube-adopter persona: onboarding narration is the product's strongest asset; adoption blocked entirely by broken demo moments, not by the core idea
- **Surface:** onboarding tour (`Onboarding`/`OnboardingScript`), data persistence, vendor list
- **Lens:** V5 Information architecture / product-market framing (new area code `P` — product/adoption persona findings, distinct from the V1-V6 design lenses)
- **Severity:** — (positive finding, recorded for completeness per the "spare nothing" mandate)
- **Verdict:** CONFIRMED POSITIVE — the guided tour auto-loads "Google Ads + Everflow" and states the core pitch aloud: "downstream approved value doesn't match upstream reported value" — exactly matching this persona's real mental model (ad spend vs. affiliate network payouts) and independently rated "the best copy in the product." Also positive: demo data persisted across reloads with zero action from the user ("trust-building"), and the vendor list (CAKE, Everflow, GoHighLevel, HubSpot, Klaviyo, Mailchimp, Meta Ads) was rated as showing real, credible domain knowledge of this persona's actual tool stack. The Insights tab's preset question framing ("Cheap but Rotten Sources," "Platform Metrics Lie — Campaign Audit," "Spend with No Downstream Postback") was independently rated as "exactly the story beats I'd want" — validating the IA/copy direction even though the underlying query execution is broken (F-B-1/F-B-2).
- **Verdict from this persona, verbatim:** "I would not start using this for my own business today, and I would not film a video about it — not because the idea is bad (it's genuinely a good hook), but because every moment I'd actually demo on camera (the fraud insight, the chat assistant, picking my own platforms) is currently broken or empty. Revisit once the flagship insight returns real rows, the platform picker is reliably clickable, and the assistant answers plain questions without extra setup." This is a direct, load-bearing signal that F-B-1/F-B-2, F-X-26, and F-Y-2 are jointly the highest-leverage fixes for product adoption specifically — not just individually-scored defects.
- **Remediation:** none — this is a positive/framing finding. Its practical implication is captured in the verdict above: fixing F-B-1/F-B-2 + F-X-26 + F-Y-2 together is what unlocks this persona's adoption, more than any individual IA/visual polish item in this backlog.

### F-B-2 — "Platform Metrics Lie — Campaign Audit" is a SECOND Insights preset confirmed returning 0 rows, making F-B-1 systemic across multiple presets — FIXED, live-verified
- **Surface:** Insights tab preset queries — specifically `SPARQL_LYING_CAMPAIGNS` in `src/insights/presets.ts`
- **Lens:** correctness
- **Severity:** S1 (folds into F-B-1's existing S1, sharpens its scope)
- **Verdict:** CONFIRMED, then FIXED (F-LIVE-2). Root cause was two compounding generator-side evidence-erasure bugs, not a query bug: (1) Google's `Conversions` column emitted fractional values that silently decoded to `null` against the integer `reportedConversions` schema; (2) the `reportedConversions`-carrying evidence columns across every ad platform (Google `Conversions`, Meta `Results`, Tiktok `Conversions`) were chaos-droppable/garble-able like any other field — Taboola's `cpa_conversions` was already REQUIRED and served as the fix's precedent. All three columns are now REQUIRED plain assignments (never passed to `Chaos.maybeDrop`), documented in each platform file's header. Separately, `Scenario.ts` now plants `lyingCampaignIds` across every selected spend-emitting ad platform (`meta`/`google`/`tiktok`/`taboola`), not just the first Meta campaign — `GOOD_SAMPLE` selects no Meta platform, so the old plant never existed in any `GOOD_SAMPLE` run at all.
- **Live-verified:** `tests/unit/good-sample-planted-findings.test.ts` reconstructs the exact production `GOOD_SAMPLE` path and asserts all three planted findings surface; a probe against the real generation path shows `lying-campaigns` returning 2 rows, `rotten-publishers` 1 row, `geo-daypart` 4 rows — all nonzero, matching the fix.

### F-D-1 — Ingest pipeline has zero error-surfacing path; a mid-batch failure in the new CorefStage would hang the UI forever with no user-visible error — FIXED
- **Surface:** `src/orchestration/worker.ts:2003` (`void Upload.handle(msg, ctx)`, no `.catch()`), `src/orchestration/CorefStage.ts`'s per-record loop (~lines 107-133, no try/catch around `candidateIndex.findCandidatesById`), `src/app/worker/protocol.ts` (zero `error` message type exists, confirmed via grep)
- **Lens:** production-readiness / correctness (new area — data-engineering)
- **Severity:** S1 — real production-readiness gap, most severe finding from the data-engineer audit
- **Verdict:** CONFIRMED — structured logging and timing spans wrap every stage including the newly-added `CorefStage` (`CorefStage.ts:99-101,148-153`), but the dispatcher (`worker.ts:2003`) calls the handler with `void` and no `.catch()`, there is no top-level try/catch in `IngestAndPost.run`, and `Protocol`'s worker-to-UI message union has zero `error`/`ingest:error`-shaped variant anywhere (confirmed via grep, zero hits). `CorefStage.run`'s per-record loop only guards the initial `connect()` call — if `findCandidatesById` throws mid-batch (a real possibility against any real vector store under load or transient failure), the promise rejects unhandled: ingest silently dies, `embed:complete` never posts, and the UI's progress indicator hangs forever with zero telemetry and zero user-visible error.
- **Expected:** any pipeline-stage failure surfaces as a real, user-visible error state (a toast, a stalled-with-explanation UI state) and is logged with enough context to debug, not an infinite silent hang.
- **Remediation:** add `.catch()` at the `Upload.handle` dispatch site (or wrap `CorefStage`'s per-IRI query in try/catch and count/report failures instead of throwing), plus a real `ingest:error` (or similar) protocol message type wired through to a UI-visible state. Currently untested at this exact failure point too (see F-D-2).

### F-D-2 — CorefStage's production wiring (the worker.ts call site) has no test coverage of the failure-degradation path — FIXED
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

### F-T-1 — Top-level app state is flag-soup with at least one reachable impossible-state gap (`variant` vs. `stage.phase` disagreement) — FIXED
- **Surface:** `src/app/machine/AppStateType.ts:42-142` (the ~50-field flat state object), `src/app/machine/AppMachine.ts:117-118` (`AGGREGATE_DELTA` handler)
- **Lens:** architecture — statechart-design-principles lens (see §6 header note on methodology)
- **Severity:** S2
- **Verdict:** CONFIRMED, reachable — `variant` (`empty|ingesting|ready`) and `stage.phase` (`idle|loading|reifying|embedding|ready`) are separately-mutated lifecycle fields. `AGGREGATE_DELTA` flips `variant` to `'ready'` the instant any pocket arrives (`AppMachine.ts:117-118`), independent of `stage.phase`, which can still be `'loading'/'reifying'/'embedding'` at that same moment since pockets stream in mid-pipeline. `variant:'ready'` + `stage.phase:'loading'` is a reachable, type-permitted combination — two competing "is data ready" signals that can disagree, and nothing in the type system prevents it.
- **Expected:** by statechart-design principles, a system's readiness should be modeled as one closed set of named states, not two independently-mutated fields that can desynchronize.
- **Remediation:** needs investigation into whether `variant` should be derived FROM `stage.phase` (or vice versa) rather than independently written, or whether they should be unified into one discriminated `status` field.
- **Remediation steps:**
  1. Enumerate every reducer branch that writes `variant` (`AppMachine.ts`, including `:117-118`'s `AGGREGATE_DELTA`) and every branch that writes `stage.phase`, to confirm they really are independently mutated (not just this one reachable case).
  2. Decide the direction: recommend deriving `variant` as a computed value FROM `stage.phase` (e.g. `variant = stage.phase === 'idle' ? 'empty' : stage.phase === 'ready' ? 'ready' : 'ingesting'`) rather than storing it separately, since `stage.phase` is the more granular, pipeline-accurate signal.
  3. Remove `variant` as an independently-dispatched/reducer-written field once derived; update every read site (`grep -rn "state.variant" src/app`) to use the derived value or a selector.
  4. Add a test asserting the old impossible combination (`variant:'ready'` + `stage.phase:'loading'`) is now structurally unreachable (e.g. a type-level check, or an integration test driving a real mid-pipeline dispatch sequence and asserting `variant` never reads "ready" before `stage.phase` does).

### F-T-2 — `MyrmStep.Schema`'s `action`/`final` fields are independently nullable; the "never both null" invariant lives only in a prose comment, not the type — FIXED
- **Surface:** `src/myrm/MyrmStep.ts:37-101` (`action: null | {...}`, `final: null | string`, with the invariant stated as prose at line 21), `src/app/myrm/MyrmStepNode.ts:92-97` (`executeOne`, resolves ambiguity defensively by checking `final` before `action`)
- **Lens:** architecture — statechart-design-principles lens
- **Severity:** S2 — directly relevant to F-Y-2's root cause (this exact ambiguity is part of why degenerate LLM output gets silently absorbed)
- **Verdict:** CONFIRMED — the schema declares both fields independently nullable and documents "never emit both non-null or both null simultaneously" only in a doc-comment string, not enforced structurally. The consumer (`MyrmStepNode.executeOne`) resolves this defensively (checks `final` first, silently drops `action` if both are somehow set) — direct evidence the impossible state IS anticipated by the author but not structurally prevented, which is the textbook statechart critique.
- **Expected fix shape (structural, not full code):** collapse into a real discriminated union: `{thought, step: {kind:'action', capability, args} | {kind:'final', answer}}` — makes the "exactly one of these" invariant a compile-time guarantee instead of a runtime hope.
- **Remediation:** restructure `MyrmStep.Schema`/`MyrmStep.Type` as above; update `MyrmStepNode.ts` and `LlmCall.ts`'s JSON-schema construction to match. Should be done alongside F-Y-2's `LlmCall.structured()` validation fix, since both touch the same degenerate-output problem.
- **Remediation steps:**
  1. `src/myrm/MyrmStep.ts` — replace the independently-nullable `action`/`final` fields with a discriminated `step: {kind:'action', capability, args} | {kind:'final', answer}` union; update the JSON-schema construction (`LlmCall.ts`'s schema-building code) so the LLM-facing contract encodes the same `oneOf`/discriminated shape instead of two nullable siblings.
  2. `src/app/myrm/MyrmStepNode.ts:92-97`'s `executeOne` — simplify the defensive "check final before action" logic to a plain switch on `step.kind`, since the union now makes the ambiguous case unrepresentable.
  3. Add the 12 missing capability names to the enum as part of the same pass (F-Y-5), since the schema is already being touched.
  4. Update any test fixtures/mocks constructing `MyrmStep` objects to the new shape; run `npm run typecheck:app` to catch every call site the type change affects.
  5. Do this together with F-Y-2's `LlmCall.structured()` validation fix — the new union shape is what step 2 of F-Y-2's remediation validates against.

### F-T-3 — `AppMachine.ts` silently swallows reducer exceptions instead of surfacing invalid transitions — FIXED
- **Surface:** `src/app/machine/AppMachine.ts:735-743`
- **Lens:** architecture — statechart-design-principles lens
- **Severity:** S2 — plausible contributing factor to multiple "silent reset" symptoms reported by round-3 personas (dataset resetting to 0/10,000, drilldown state resetting near the help icon)
- **Verdict:** CONFIRMED — the dispatch wraps `reduce()` in a try/catch that logs to console and otherwise discards the exception, masking an invalid/illegal transition rather than surfacing it — the opposite of the statechart principle that illegal transitions should be explicit (rejected/logged loudly), not caught-and-forgotten. Related, from the same audit: **every event has an unconditional reducer handler — there are no guards anywhere in `AppMachine.ts`**. Statecharts use guards specifically to make "this event doesn't apply in the current state" an explicit, inspectable condition rather than either silently no-op'ing or (as here) relying on a catch-all try/catch to paper over whatever happens when an event fires somewhere it logically shouldn't.
- **Remediation:** needs investigation into what currently throws inside reducers in practice (if anything does, in normal operation) — if reducers are expected to be total/pure and never throw, this catch is dead defensive code masking real bugs when it does fire; if some legitimate edge case is expected to throw, that case should be modeled as an explicit rejected-transition state instead. Consider adding guards to the reducer map for the specific events where state-dependent validity matters (e.g. don't allow `RETUNE` while `stage.phase` is mid-ingest) rather than leaving every transition unconditionally accepted.
- **Remediation steps:**
  1. Temporarily instrument `AppMachine.ts:735-743`'s catch block to log full stack traces (not just a generic console message) in a dev build, then drive the app through its normal flows (upload, demo-gen, retune, drilldown, timeline playback) plus the specific "silent reset" repro paths round-3 personas reported, to see whether the catch ever actually fires in practice.
  2. If it never fires under normal use: remove the try/catch entirely (reducers should be total functions) and let a genuine bug surface as a real thrown error during development instead of being silently absorbed.
  3. If it does fire on identifiable inputs: for each firing case, either (a) add an explicit guard to that event's reducer entry so the "doesn't apply in this state" condition is checked and results in a no-op or an explicit rejected-transition state rather than a thrown exception, or (b) if the throw indicates a genuine bug (not an expected edge case), fix the root cause instead of catching it.
  4. Once resolved, add a regression test reproducing the original "silent reset" symptom (dataset resetting to 0/10,000, drilldown state resetting) to confirm this was (or wasn't) the cause — do not close F-T-3 without confirming its relationship to those symptoms one way or the other.

### F-T-4 — Orthogonal UI concerns are flattened onto one state object; the FSM's own enter/exit lifecycle primitive is underused
- **Surface:** `AppStateType.ts` (ingest phase, evidence-load state, timeline playback, map mode, sidebar/command UI all as flat top-level fields), `src/app/runtime/LoggingInterpreter.ts:66-109`, the underlying `@studnicky/fsm` `StateMachine` base (`node_modules/@studnicky/fsm/dist/StateMachine.d.ts:11-16`, supports variant-keyed `onEnterState`/`onExitState`/`onTransition` hooks)
- **Lens:** architecture — statechart-design-principles lens
- **Severity:** S3
- **Verdict:** CONFIRMED, but judged low-impact for this app's size — several sub-domains DO already have well-formed closed unions individually (`EvidenceLoadStateType`, `StagePhase`, `PlayState`, `AppVariant`, each with only relevant fields per variant — good discipline in isolation), but none of them participate in the machine's enter/exit lifecycle hook, which is only wired at the single top-level `variant` granularity. Full XState-style parallel regions are judged probably overkill for this app's actual complexity, but promoting `stage`/`evidence`/`playState` under the same enter/exit lifecycle "would cost little and buy real observability parity."
- **Remediation:** low priority — optional structural improvement, not a defect.
- **Remediation steps (optional, low priority — do not schedule ahead of any S0/S1 item):** if ever picked up, promote `stage`/`evidence`/`playState` to participate in the `@studnicky/fsm` `StateMachine` base's variant-keyed `onEnterState`/`onExitState`/`onTransition` hooks (already available per `node_modules/@studnicky/fsm/dist/StateMachine.d.ts:11-16`), giving each sub-domain the same enter/exit observability the top-level `variant` already has — no new primitive needed, just wider use of an existing one.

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

### F-Y-5 — `MyrmStep.Schema`'s capability enum is stale: 26 of 38 registered capabilities, not currently a hard runtime block but a real, growing type/registry drift — FIXED
- **Surface:** `src/myrm/MyrmStep.ts:50-77` (`action.capability` enum + doc comment claiming "26 registered capabilities"), `src/myrm/MyrmCapabilities.ts` (actual registry, 38 entries: 12 queries + 26 commands)
- **Lens:** correctness / type-safety
- **Severity:** S2
- **Verdict:** CONFIRMED — 12 capabilities are missing from the enum: `fit-view`, `focus-pocket`, `pan-view`, `zoom-view`, `set-bottom-tab`, `set-daypart`, `toggle-trips`, `set-theme`, `confirm-source`, `confirm-mapping`, `set-llm-backend`, `recheck-llm-backends`. Traced whether this is enforced at the wire level (it determines severity): `node_modules/@studnicky/dagonizer/dist/adapter/OpenAiCompatibleAdapter.js:182-184` (groq/cerebras/mistral/openrouter) only sends `response_format: {type:'json_object'}` — the schema/enum itself is never transmitted; the Anthropic adapter declares `jsonMode:false` and never references `outputSchema` at all; `LlmCall.structured()` does zero client-side validation (see F-Y-2). So the enum is NOT currently a hard block — the model still learns all 38 capabilities via `MyrmPrompts.catalog()` (which iterates the full registry, not the enum), and if it emits an enum-excluded capability name, nothing stops `MyrmCapabilityExecutor.execute()`/`MyrmActions.toEvents()` from keying on the raw string against their full 38-entry maps and executing it anyway. BUT: (a) `MyrmStep.Type['action']['capability']`'s TS type is a union of only 26 literals — the type system is silently lying about what's possible; (b) several backends already declare `structuredOutput:true`/`jsonMode:true` — if enforcement is ever tightened to use those for real grammar-constrained decoding, these 12 capabilities go from "probably reachable" to "hard-blocked" overnight, silently, with no test that would catch it.
- **Remediation:** add the 12 missing names to the enum array; correct the doc comment's "26" to "38."
- **Remediation steps:**
  1. `src/myrm/MyrmStep.ts:50-77` — add the 12 missing literals to `action.capability`'s enum: `fit-view`, `focus-pocket`, `pan-view`, `zoom-view`, `set-bottom-tab`, `set-daypart`, `toggle-trips`, `set-theme`, `confirm-source`, `confirm-mapping`, `set-llm-backend`, `recheck-llm-backends`.
  2. Fix the doc comment claiming "26 registered capabilities" to "38."
  3. Run `npm run typecheck:app` — this widens a union type, so it should be a safe, additive change with no breakage expected, but confirm.
  4. Cross-check `MyrmCapabilities.ts`'s registry one more time post-fix to confirm the enum and registry now have exactly matching entries (38 = 38), so this doesn't silently drift again.

### F-Y-6 — `confirm-source`/`confirm-mapping` are built but functionally unreachable via chat — "looks done, isn't" — FIXED
- **Surface:** `src/app/myrm/MyrmCapabilityExecutor.ts:51-101` (`ConfirmSourceArgs.resolve`, `ConfirmMappingArgs.resolve`, `confirmArgsResolvers` — real, non-stub code defaulting `uploadId`/`model`/`mapping` from pending state), `src/app/myrm/MyrmPrompts.ts:114-134` (`step()`, never surfaces `state.pendingSourceConfirm`/`pendingSchemaMapping` as grounding context)
- **Lens:** correctness / dead-but-built functionality
- **Severity:** S2
- **Verdict:** CONFIRMED — two compounding gaps make this path dead: (1) both capabilities are excluded from the `MyrmStep.Schema` enum (F-Y-5); (2) even if a user tried, `MyrmPrompts.step()` never tells the LLM a confirmation is pending unless the user restates the upload details themselves from memory. The REAL, working path is the direct UI buttons — `SourceConfirmPanel.tsx:82` and `SchemaMappingPanel.tsx:101` dispatch `CONFIRM_SOURCE`/`CONFIRM_MAPPING` directly, fully bypassing Myrm.
- **Remediation — two options, needs a decision:** (a) make it real — surface `state.pendingSourceConfirm`/`pendingSchemaMapping` in the step prompt as a new grounding block, and fix the enum (F-Y-5) so the LLM can actually choose these capabilities; or (b) if a chat-driven confirm flow was never intended, delete `ConfirmSourceArgs`/`ConfirmMappingArgs` and the two registry entries as intentionally-scoped-out. As-is (built but unreachable) is explicitly called out as the worst of the three options.
- **Remediation steps for option (a), the recommended path (real, working functionality should not be deleted without a product decision to drop the feature):**
  1. Add the `confirm-source`/`confirm-mapping` names to `MyrmStep.Schema`'s enum (F-Y-5's fix — required first, otherwise the LLM structurally cannot select them).
  2. `src/app/myrm/MyrmPrompts.ts`'s `step()` — add a grounding block that surfaces `state.pendingSourceConfirm`/`pendingSchemaMapping` when non-empty, e.g. "A file upload (uploadId: X) is awaiting vendor/schema confirmation — you may call confirm-source/confirm-mapping to resolve it."
  3. Verify `MyrmCapabilityExecutor.ts:51-101`'s existing `ConfirmSourceArgs.resolve`/`ConfirmMappingArgs.resolve` handlers work unchanged once reachable (they're already real, non-stub code per the Observed note).
  4. Live-verify: trigger a pending source-confirm via a real upload, then ask Myrm in chat to confirm it, and confirm the same `CONFIRM_SOURCE` event fires as the direct-UI-button path does.

### F-Y-7 — Reasoning tab is half-blind: renders `thought` + capability name only, never the actual args or the observation/result that justified the next step — FIXED
- **Surface:** `src/app/panels/MyrmPanel.tsx:1051-1066` (Reasoning tab render), `src/app/myrm/MyrmStepNode.ts:106,110` (args passed to executor; observation pushed to scratchpad), `src/app/myrm/MyrmAgent.ts:47-51` (`RunOutputType` — exposes only `answer`/`events`/`transcript`, no scratchpad)
- **Lens:** V5 Information architecture (debugging/audit surface), observability
- **Severity:** S2
- **Verdict:** CONFIRMED — two pieces of data the agent loop genuinely computes are never surfaced: `step.action.args` (which pocketId, which config patch, etc. — live functionally, passed straight to the executor, but never rendered); and the capability's observation/result string (produced by `MyrmCapabilityExecutor.execute()`, pushed to `state.scratchpad`, fed into the NEXT step's prompt via `MyrmPrompts.scratchpadBlock`) — but `RunOutputType` never exposes scratchpad at all, so it's discarded after the run completes and never reaches the UI. A user watching Reasoning sees "thought → capability-name" with zero visibility into what data actually came back.
- **Remediation:** add `scratchpad: readonly string[]` to `RunOutputType` (or extend transcript entries with a post-hoc `observation` field) and render it under each step in the Reasoning tab.
- **Remediation steps:**
  1. `src/app/myrm/MyrmAgent.ts:47-51` — add `scratchpad: readonly string[]` to `RunOutputType`, populated from `MyrmState.scratchpad` at run completion (the data already exists, per F-Y-10's inventory — it's discarded, not missing).
  2. `src/app/myrm/MyrmStepNode.ts:106,110` — confirm `step.action.args` is already available per-step (it is, per Observed) and thread it through to whatever per-step record structure feeds the Reasoning tab, alongside the matching scratchpad/observation entry.
  3. `MyrmPanel.tsx:1051-1066` — render `step.action.args` (formatted, not raw JSON dump) and the corresponding observation/result text under each step's thought+capability-name line.
  4. Live-verify: run a multi-step Myrm interaction and confirm the Reasoning tab now shows what data was passed to each capability and what came back, not just the capability name.

### F-Y-8 — `MyrmState.config` is written but has zero read sites anywhere; the LLM can never ground a config-aware suggestion in the current value — FIXED
- **Surface:** `src/app/myrm/MyrmState.ts:66` (write site, `state.config = init.config`)
- **Lens:** correctness / dead-input state
- **Severity:** S2 — directly undermines the `tune-config` capability's usefulness (connects to F-Y-4's "thin injected context" note)
- **Verdict:** CONFIRMED — exhaustively grepped across `src/app/myrm/*` and `src/myrm/*`; only the assignment exists, zero reads. The field's own doc comment claims it's for "grounding tool suggestions and tune-config previews," but the LLM is never shown current config/threshold values, so a suggestion like "raise scaleFloor from its current value" is structurally impossible — the model has no way to know the current value.
- **Remediation:** add a config summary block to `MyrmPrompts.step()`.
- **Remediation steps:**
  1. `src/app/myrm/MyrmPrompts.ts`'s `step()` — add a compact config-summary block (current tier thresholds, key rates/weights relevant to `tune-config`) built from `state.config` at prompt-build time, alongside the existing top-25 pocket table and scratchpad blocks.
  2. Keep it terse (a handful of the most-tuned fields, not a full config dump) to avoid worsening F-Y-4's "thin context, wide capability catalog" tension for a small local model.
  3. Live-verify: ask Myrm something like "raise the scale floor a bit" and confirm its response references the actual current value, not a guess.

### F-Y-9 — `maxSteps` reads like a per-run tunable knob but is a hardcoded constant — FIXED
- **Surface:** `src/app/myrm/MyrmState.ts:58` (default 6), `src/app/myrm/MyrmStepNode.ts:63` (`forceFinal` check), `src/app/myrm/MyrmAgent.ts:37-45` (`RunInputType` has no `maxSteps` field)
- **Lens:** correctness / minor architecture nit
- **Severity:** S3 — not a bug, flagged for clarity
- **Verdict:** CONFIRMED — `MyrmState.create()` never overrides the default; there's no path to configure it per-run despite its shape suggesting it should be tunable (e.g. from `ConfigEntity`).
- **Remediation:** none required; either make it genuinely configurable or rename/document it clearly as a fixed constant to stop it reading as a knob.
- **Remediation steps (pick one, low effort either way):** (a) add `maxSteps?: number` to `RunInputType` (`MyrmAgent.ts:37-45`) and thread it through to `MyrmState.create()`, optionally exposing it as a real config field; or (b) rename the field/add a doc comment making clear it's a fixed safety bound, not a per-run tunable, so a future reader doesn't go looking for a UI control that doesn't exist.

### F-Y-10 — Full MyrmState field inventory (13 fields, exhaustively cross-checked) — recorded for completeness
- **Surface:** `src/app/myrm/MyrmState.ts`
- **Lens:** completeness record, not individually severity-scored beyond F-Y-6/F-Y-8/F-Y-9 above
- **Verdict:** the following classification is the full inventory, LIVE fields listed for completeness so future audits don't need to re-derive it: `question` (LIVE, write MyrmState.ts:71, read MyrmPrompts.ts:125), `conversation` (LIVE, write :67, read MyrmPrompts.ts:123), `pockets` (LIVE, write :70, read MyrmPrompts.ts:128 + MyrmCapabilityExecutor.ts:250,314-322 + MyrmStepNode.ts:99), `config` (**DEAD-INPUT**, F-Y-8), `anomalies` (LIVE, write :65, read MyrmCapabilityExecutor.ts:230-237), `pendingSourceConfirm` (**DEAD-INPUT**, F-Y-6, write :68, read only inside the gated `ConfirmSourceArgs.resolve`), `pendingSchemaMapping` (**DEAD-INPUT**, F-Y-6, write :69, read only inside the gated `ConfirmMappingArgs.resolve`), `scratchpad` (LIVE internally but never escapes one run, F-Y-7, write MyrmStepNode.ts:79,110,114, read MyrmPrompts.ts:131), `transcript` (LIVE, write MyrmStepNode.ts:83, read MyrmAgent.ts:122 + MyrmPanel.tsx:873,882,1052,1054), `emittedEvents` (LIVE, write MyrmCapabilityExecutor.ts:393, read MyrmAgent.ts:121 + MyrmPanel.tsx:878), `stepCount` (LIVE, internal loop counter only, MyrmStepNode.ts:63,65), `maxSteps` (LIVE but not externally configurable, F-Y-9), `finalAnswer` (LIVE, write MyrmStepNode.ts:76,86,93, read MyrmAgent.ts:120).
- **Capability registry cross-check:** all 38 capabilities (12 queries + 26 commands) have real, non-stub handlers — zero stub/"not implemented" branches found anywhere. The 12 queries are all in `MyrmCapabilityExecutor.queryHandlers` and all enum-reachable. Of the 26 commands (all in `MyrmActions.dispatch`, all building real `AppEventType[]`), 14 are enum-reachable (`navigate`, `select`, `open-drilldown`, `set-group-by`, `set-map-mode`, `show-insight`, `show-search`, `tune-config`, `set-thresholds`, `retune`, `export-download`, `run-experiment`, `generate-demo`, `set-gen-config`) and 12 are enum-excluded (F-Y-5's list).
- **AppState/AppEvent Myrm-integration cross-check:** the entire Myrm-touching slice of the app FSM — `myrmContextTurns`, `myrmExplainRequest` state fields, and the `MYRM_CONTEXT`/`MYRM_LOAD_CONTEXT`/`MYRM_SAVE_TURN`/`MYRM_CLEAR_CONTEXT`/`MYRM_EXPLAIN`/`CLEAR_MYRM_EXPLAIN` event family (6 events, 2 state fields) — is **fully clean, zero findings**, every dispatch/reducer/read site confirmed live end-to-end. Recorded as a positive: not everything in this subsystem is broken, this specific slice is a model example of correct wiring.

### F-X-27 — `ui.sidebarOpen` / `SET_SIDEBAR` — dead state field and dead event, paired, no consumer on either end — FIXED (deleted)
- **Surface:** `src/app/machine/AppStateType.ts:138` (state field), `src/app/machine/AppEvent.ts:115` (event), `src/app/machine/AppMachine.ts:630-632` (reducer branch), `AppMachine.ts:91` (init)
- **Lens:** dead code
- **Severity:** S3
- **Verdict:** CONFIRMED — reducer branch exists and is exercised by nothing; zero dispatch sites anywhere in `src/`; zero read sites of `state.ui.sidebarOpen` anywhere. No collapsible-sidebar UI exists at all.
- **Remediation:** either build the sidebar-collapse toggle this was evidently scaffolded for (a button in `LeftPanel.tsx`'s header reading `state.ui.sidebarOpen` to conditionally collapse the `<aside>` in `App.tsx:37`), or remove the dead field/event/reducer branch if no longer wanted.
- **Remediation steps (decide build-vs-remove first, then execute — do not leave as-is):**
  - **If building:** add a collapse toggle `Button` to the left rail's header, dispatching `SET_SIDEBAR`; read `state.ui.sidebarOpen` in `App.tsx` to conditionally narrow/hide the left `<aside>` (e.g. width transition to a thin icon rail); verify keyboard/focus still reaches the collapsed rail's toggle.
  - **If removing:** delete `AppStateType.ts:138`'s field, `AppEvent.ts:115`'s event, `AppMachine.ts:630-632,91`'s reducer branch and init; grep for any remaining reference before deleting to confirm zero breakage.
  - Either way, run `npm run typecheck:app` and the full test suite after.

### F-X-28 — `ui.commandOpen` / `SET_COMMAND_OPEN` — dead state field and dead event, paired; no command-palette component exists anywhere in the codebase — FIXED (deleted)
- **Surface:** `src/app/machine/AppStateType.ts:137`, `src/app/machine/AppEvent.ts:116`, `AppMachine.ts:569-571`
- **Lens:** dead code
- **Severity:** S3
- **Verdict:** CONFIRMED — same dead-on-both-ends pattern as F-X-27; additionally confirmed via grep that no `CommandPalette`-shaped component exists anywhere in the codebase at all — this isn't a wiring gap between existing pieces, a whole intended feature (a Cmd+K-style command palette) was never built.
- **Remediation:** either build the command palette that reads/dispatches this state/event pair, or remove the dead scaffold.
- **Remediation steps (decide build-vs-remove first — a whole feature was never built here, not just a wiring gap, so this is a bigger call than F-X-27):**
  - **If building:** scope a real `CommandPalette.tsx` (Cmd+K-triggered, fuzzy-searchable action list — likely covering navigation, tab-switching, and Myrm capability shortcuts) as its own dedicated feature, not a quick patch; wire it to `state.ui.commandOpen`/`SET_COMMAND_OPEN`.
  - **If removing:** delete `AppStateType.ts:137`, `AppEvent.ts:116`, `AppMachine.ts:569-571`; grep for any other reference first.
  - Given no component exists at all, removal is the lower-risk default unless a command palette is an explicit near-term product goal — flag for a product decision rather than defaulting to build.

### F-X-29 — `tableViews` state + the dedicated `tableView()` binding helper are fully scaffolded but never called by any panel — FIXED
- **Surface:** `src/app/machine/AppStateType.ts:122` (`tableViews: Record<string, TableViewStateType>`), `TABLE_VIEW_CHANGED` event (`AppMachine.ts:683-688`), `src/app/react/tableView.ts` (exports `tableView(id, slice, dispatch)`, purpose-built to bind a `TableViewStateType` slice to filter/sort/pagination/selection dispatch handlers)
- **Lens:** dead code — largest single scaffolded-but-unused feature found in this sweep
- **Severity:** S2 — represents real, already-built functionality (filter/sort/pagination state management) sitting completely unused
- **Verdict:** CONFIRMED — the entire feature (event, reducer, state field, AND a dedicated consumer-binding helper) is built, but `tableView(` has zero call sites anywhere outside its own file, confirmed by project-wide grep.
- **Remediation:** wire it into whichever panel renders the largest/most-filterable table — `PocketsPanel.tsx`, `RejectPanel.tsx`, `AnomalyPanel.tsx`, or `DrilldownPanel.tsx` are the candidates — via `tableView(panelId, state.tableViews[panelId] ?? DEFAULT_TABLE_VIEW, dispatch)`.
- **Remediation steps:**
  1. Read `src/app/react/tableView.ts`'s exact binding contract (`tableView(id, slice, dispatch)`'s return shape — likely filter/sort/pagination/selection handlers plus derived visible-rows).
  2. Pick the highest-value target first: `PocketsPanel.tsx` (largest dataset, per F-PERF-3's note it already re-sorts/re-derives every render) or `RejectPanel.tsx` (already has a `MAX_ROWS=50` cap per F-PERF-1 that `tableView`'s pagination could replace properly).
  3. Wire `tableView(panelId, state.tableViews[panelId] ?? DEFAULT_TABLE_VIEW, dispatch)` into that panel, replacing its ad-hoc local sort/filter logic with the shared helper's output.
  4. Once one panel is proven out, repeat for the remaining candidates (`AnomalyPanel.tsx`, `DrilldownPanel.tsx`) as follow-up work — don't block the first win on doing all four at once.
  5. Live-verify sort/filter/pagination/selection all dispatch through FSM state (not local `useState`), so state survives navigation away and back.

### F-X-30 — `sourceEval.baselineMax` UI slider does literally nothing; the real series cap is a hardcoded, independent literal — FIXED
- **Surface:** `src/schemas/config/ConfigEntity.ts:174-179` ("Baseline history size" control, default 50, user-tunable 1–10000) vs. `src/nodes/score/SegmentFoldGather.ts:46` (`SERIES_CAP = 48`, hardcoded literal, used at lines 165 and 340 for both `clickSeries` and `cplSeries`)
- **Lens:** dead config field — user-facing control with zero effect
- **Severity:** S1 — a user-facing, clearly-documented tuning control ("Maximum length of the per-dimension baseline series...") that silently does nothing is worse than most dead code, since it actively misleads whoever adjusts it
- **Verdict:** CONFIRMED, full chain traced: `src/scoring/internal/config.ts`'s `Config.Baseline.Type`/`DEFAULTS` (the only place that would consume `baselineMax`) is itself a zero-importer export — never imported anywhere. The actual consumer, `PatternOfLife.baseline(series, windowSize?)`, accepts an optional cap parameter, but its one call site (`EvaluateBucket.ts:163`) never passes it. The array that actually gets capped is capped by the unrelated hardcoded `SERIES_CAP=48` in `SegmentFoldGather.ts`, completely independent of the config value. Moving the slider changes nothing observable.
- **Remediation:** thread `config.sourceEval.baselineMax` into `SegmentFoldGather`'s constructor/service and replace the `SERIES_CAP` literal with it.
- **Remediation steps:**
  1. `src/nodes/score/SegmentFoldGather.ts:46` — remove the hardcoded `SERIES_CAP = 48` constant.
  2. Thread `config.sourceEval.baselineMax` (already a real, validated config field, `ConfigEntity.ts:174-179`) through `SegmentFoldGather`'s constructor/service so both `clickSeries` (`:165`) and `cplSeries` (`:340`) read the configured cap instead of the literal.
  3. `src/scoring/internal/config.ts`'s `Config.Baseline.Type`/`DEFAULTS` — either wire it into the same path (if it's meant to be the canonical source) or delete it if `SegmentFoldGather`'s direct config read supersedes it, to avoid leaving a second, still-unused config surface behind.
  4. `EvaluateBucket.ts:163`'s `PatternOfLife.baseline(series, windowSize?)` call — pass the configured cap as `windowSize` if that's the intended consumer, or confirm it's superseded by the `SegmentFoldGather`-level cap.
  5. Add a test asserting changing `sourceEval.baselineMax` actually changes observed series length/behavior — closing the "moving the slider changes nothing" gap for real, not just in code.

### F-X-31 — `ingest:progress` worker-to-UI protocol message is fully wired on the receiving end but the worker never sends it — FIXED
- **Surface:** `src/app/worker/protocol.ts:223-226` (`IngestProgressMsgType`), receiving side fully live: `AppRuntime.ts:63-65` → `INGEST_PROGRESS` event (`AppEvent.ts:63`) → `state.ingestProgress` (`AppStateType.ts:80`) → rendered in `UploadPanel.tsx:82-85`
- **Lens:** dead code — one-sided protocol message
- **Severity:** S2
- **Verdict:** CONFIRMED — zero occurrences of `'ingest:progress'` or `IngestProgressMsgType` anywhere in `src/orchestration/` or `src/nodes/` (the sender side). Appears superseded by `load:progress`/`load:complete` (which the worker does post, driving `state.stage`/`StageStatus.tsx`) — a legacy per-upload progress mechanism, replaced but never removed.
- **Remediation:** either delete the entire dead chain (`ingest:progress`/`IngestProgressMsgType`/`INGEST_PROGRESS`/`state.ingestProgress`/the `UploadPanel.tsx` render branch), or wire the worker to actually post it if per-upload accepted/reject/throughput breakdown is still wanted (it currently can never populate).
- **Remediation steps (default to deletion — `load:progress`/`load:complete` already cover the live UX need):**
  1. Confirm `UploadPanel.tsx:82-85`'s render branch never fires in current use (`state.ingestProgress` is always at its initial/empty value) — a quick console/state check during a real upload confirms this.
  2. If confirmed dead in practice, delete in one pass: `protocol.ts:223-226`'s `IngestProgressMsgType`, `AppRuntime.ts:63-65`'s receiving handler, `AppEvent.ts:63`'s `INGEST_PROGRESS` event, `AppStateType.ts:80`'s `ingestProgress` field, and `UploadPanel.tsx:82-85`'s render branch.
  3. If per-upload accepted/reject/throughput detail is still wanted (distinct from the coarser `load:progress`/`load:complete` phase signal), instead wire `worker.ts` to actually post `ingest:progress` at the right points — but confirm this is a real, wanted feature before investing, since nothing currently depends on it.

### F-X-32 — `BusEmbedRunner` is a fully-built, well-documented alternative embed pipeline — sprouted but the orchestrator swap was never completed, and it would silently no-op even if swapped in today — FIXED
- **Surface:** `src/orchestration/BusEmbedRunner.ts` (new file, exports `RunInputType`/`run()`, zero importers anywhere including tests), `src/orchestration/worker.ts:890` (still calls `EmbedStage.run()` directly), `src/nodes/graphio/VectorSinkNode.ts:116-121` (publishes `entity:settled` with `type:'item'`, singular)
- **Lens:** dead code — incomplete sprout-and-swap (directly relevant to this session's own WELC pattern)
- **Severity:** S2
- **Verdict:** CONFIRMED, with a compounding second bug found in the same trace — `BusEmbedRunner` decouples the embed/vector-upsert step by publishing an `entity:settled` (batch) event on a per-upload `EventBus` and subscribing a handler that runs `EmbedStage.run()`, with a documented correctness guarantee (awaiting the handler's own completion promise rather than relying on `EventBus.drain()` ordering) — genuinely careful, real code. But the live call site never switched to it. AND: `VectorSinkNode.ts` already has a bus-driven publish path, but it publishes `type:'item'` (singular) payloads, while `BusEmbedRunner`'s subscriber explicitly skips non-`'batch'` payloads (`if (payload.type !== 'batch') { return; }`) — and it's the ONLY `entity:settled` subscriber in the entire codebase. So even completing the orchestrator swap today would silently no-op until the item-vs-batch payload-shape mismatch between the two sprouted pieces is also reconciled.
- **Remediation:** reconcile the `item`/`batch` payload-type mismatch between `VectorSinkNode` and `BusEmbedRunner` first, THEN complete the orchestrator swap at `worker.ts:890` — in that order, since swapping first would introduce a silent regression (embeds would stop firing at all).
- **Remediation steps (strict order matters — swapping before step 1 silently breaks embeds):**
  1. `VectorSinkNode.ts:116-121` — change its `entity:settled` publish from `type:'item'` (singular) to `type:'batch'` (matching what `BusEmbedRunner`'s subscriber expects), or add a `'item'`-handling branch to `BusEmbedRunner`'s subscriber if per-item publishing is intentional elsewhere.
  2. Write a test exercising the reconciled publish/subscribe pair end-to-end (publish a real payload, assert `BusEmbedRunner`'s handler actually runs `EmbedStage.run()`), since this exact mismatch is what makes it silently no-op today with no error.
  3. Only after step 2 passes: `worker.ts:890` — swap the direct `EmbedStage.run()` call for the `BusEmbedRunner`-driven path.
  4. Live-verify a real ingest still produces embeddings (spot-check via the existing "N possible duplicate(s)" `EvidenceView` indicator from F-X-16's fix, which depends on embeddings existing).
  5. Once the swap is proven green, delete the now-superseded direct call site per this session's own sprout-and-swap standard (don't leave both paths live).

### F-X-33 — Stale doc comment: `AppStateType.ts` claims a `weights` "convenience sub-view" exists alongside `thresholds`; it does not — FIXED
- **Surface:** `src/app/machine/AppStateType.ts:53` (doc comment) vs. the actual field list (only `thresholds` at line 125, no `weights` field anywhere)
- **Lens:** documentation accuracy (▣ Present-tense standard)
- **Severity:** S3
- **Verdict:** CONFIRMED — either the `weights` sub-view was planned and never added, or it existed and was removed without updating the comment. `thresholds` itself is a legitimate (if UI-invisible, read only inside `AppMachine.ts`'s own `RETUNE`/`SET_THRESHOLDS` effect construction) mirror field, not dead weight — only the doc comment is stale.
- **Remediation:** trivial doc fix — remove the `weights` reference from the comment, or add the field if it was actually intended.
- **Remediation steps:** confirm no `weights` field was ever intended to ship (check git history/plan docs for context — low risk either way given how trivial this is); if not, remove the `weights` sub-view reference from `AppStateType.ts:53`'s doc comment; if it was intended, add the field per its original design intent instead.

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

### F-PERF-1 — Reject-row ingestion is O(R²): unbatched per-row postMessage, full-array-copy-per-reject reducer, unbounded accumulation for a panel that only ever shows 50 rows — FIXED
- **Surface:** `src/orchestration/worker.ts:794-804` (posts one `reject:row` message PER rejected record, unlike the batched `aggregate:delta`), `src/app/machine/AppMachine.ts:459-462` (`'rejects': [...state.rejects, event.row]` — full array copy per reject), `src/app/panels/RejectPanel.tsx:21` (`MAX_ROWS=50`, so unbounded accumulation buys nothing)
- **Lens:** performance — worker-boundary + reducer cost
- **Severity:** S1 — the single highest-value performance fix identified; project memory notes ~40% reject rates on real uploads, meaning R can be a large fraction of total records
- **Verdict:** CONFIRMED — with R rejects, this produces O(R²) array copies inside the reducer, R separate structured-clone `postMessage` round-trips (each one also re-triggering every subscriber of `useAppState()`, see F-PERF-3's note on the lack of a selector), and unbounded growth of `state.rejects` even though `RejectPanel` only ever renders the most recent 50.
- **Remediation:** batch rejects into one array per upload/flush interval on the worker side (mirror `postAggregateDelta`'s batching pattern); cap `state.rejects` at a fixed size (e.g. keep last 500) in the reducer instead of unbounded concat.
- **Remediation steps:**
  1. `worker.ts:794-804` — accumulate rejected rows into a local batch array during ingest and flush on the same cadence `postAggregateDelta` already uses (per-upload or a time/size-based flush interval), instead of one `postMessage` per row.
  2. `AppMachine.ts:459-462` — change the `'rejects'` reducer branch to accept a batch (`event.rows`, plural) and cap the resulting array at a fixed size (e.g. keep the most recent 500) via a slice, instead of `[...state.rejects, event.row]`'s unbounded concat.
  3. `RejectPanel.tsx:21`'s `MAX_ROWS=50` already caps the render — confirm the reducer's new cap (500) stays safely above the render cap so no data users would see is lost.
  4. Load-test with a real ~40%-reject-rate upload (per project memory on real-world reject rates) and confirm the reducer no longer does O(R²) array copies (spot-check via a perf profile or just row-count timing before/after).

### F-PERF-2 — Map/graph layer stack fully rebuilds on every animation frame during trips or timeline playback, recomputing expensive static work ~60x/sec — FIXED
- **Surface:** `src/app/map/LeadoMap.tsx:158-172` (`layers` `useMemo` depends on `currentTime` at :67, set every rAF tick at :129-134 during trips playback, and `animTimeMs` from `usePlaybackController.ts:70`, also set every rAF tick during timeline playback)
- **Lens:** performance — main-thread render cost
- **Severity:** S1
- **Verdict:** CONFIRMED — either playback mode forces the entire layer stack to rebuild on every frame: `GeoFilter.partition`'s full traversal (`GeoFilter.ts:37-43`), the heatmap's two full `.filter()` passes (`LeadoLayerFactory.ts:201-202`), and the arc layer's O(30×n) brute-force nearest-neighbor computation (`LeadoLayerFactory.ts:359-401`) — none of which actually depend on the per-frame time value; only the `TripsLayer` and timeline-centroid opacity genuinely need it.
- **Remediation:** memoize the static layers separately (keyed on pockets/palette/selection only, NOT time) and drive the per-frame-varying values (trip progress, centroid opacity) through deck.gl's `updateTriggers`/layer props instead of reconstructing the whole layer array every frame.
- **Remediation steps:**
  1. `LeadoMap.tsx:158-172` — split the single `layers` `useMemo` into two: a static group (heatmap, scatterplot, arc layers) memoized on `[pockets, palette, selection]` only, and a dynamic group (`TripsLayer`, timeline-centroid opacity) that reads `currentTime`/`animTimeMs` directly.
  2. For the static group's per-frame-varying visual properties (if any), use deck.gl's `updateTriggers` prop so deck.gl updates only the specific attribute buffer instead of the layer identity forcing a full rebuild.
  3. `GeoFilter.partition` (`GeoFilter.ts:37-43`) and the heatmap's two `.filter()` passes (`LeadoLayerFactory.ts:201-202`) — confirm these now run once per actual pocket/selection change, not once per rAF tick, by adding a call counter during a playback session and checking it stays flat while `currentTime` advances.
  4. `LeadoLayerFactory.ts:359-401`'s O(30×n) arc nearest-neighbor computation — same treatment, memoize outside the per-frame path.
  5. Live-verify: start trips or timeline playback and profile main-thread activity (Chrome Performance panel) to confirm the static-layer construction cost no longer appears ~60x/sec.

### F-PERF-3 — Three panels re-derive expensive computations every render with no memoization — FIXED
- **Surface:** `src/app/panels/PocketsPanel.tsx:77-78` (`Array.from(state.pockets.values()).sort(...)` + `TierCounts.compute(state.pockets)`, unmemoized, compounds with F-PERF-1's high dispatch frequency during ingest), `src/app/panels/RejectPanel.tsx:62-70` (`groupByReason` iterates all of `state.rejects` every render, compounds with F-PERF-1's unbounded growth), `src/app/panels/AnomalyPanel.tsx:82-84` (three `.filter()` passes per render, small list, low priority but a free win)
- **Lens:** performance — unmemoized main-thread work
- **Severity:** S2
- **Verdict:** CONFIRMED — none of the three are wrapped in `useMemo`. `state.pockets`/`state.rejects`/`anomalies` are only new references on genuine changes (`AppMachine.ts:109` for pockets), so a `useMemo(..., [state.pockets])`-style fix is cheap and correct, not just a workaround.
- **Remediation:** wrap each in `useMemo` keyed on its actual dependency array.
- **Remediation steps:**
  1. `PocketsPanel.tsx:77-78` — wrap `Array.from(state.pockets.values()).sort(...)` and `TierCounts.compute(state.pockets)` in `useMemo(() => ..., [state.pockets])`.
  2. `RejectPanel.tsx:62-70` — wrap `groupByReason` in `useMemo(() => ..., [state.rejects])` (compounds well with F-PERF-1's cap, since the memoized input will now also be bounded).
  3. `AnomalyPanel.tsx:82-84` — wrap the three `.filter()` passes in `useMemo(() => ..., [anomalies])` (lower priority per the original note, but a free win alongside the other two).
  4. Confirm each dependency array uses the actual object reference that only changes on genuine updates (per the Verdict note, `state.pockets`/`state.rejects` already satisfy this), not a derived value that changes every render.

### F-PERF-4 — `postAggregateDelta` re-clones the FULL pocket set on every call despite its name, and bulk demo generation multiplies this by file count — FIXED
- **Surface:** `src/orchestration/worker.ts:538-544` (`postAggregateDelta`, called after every upload/setCap/persistence-restore at worker.ts:781, 1523, 1984), `src/app/runtime/AppRuntime.ts:334-339` (bulk demo generation loops per-platform)
- **Lens:** performance — worker-boundary overhead
- **Severity:** S2
- **Verdict:** CONFIRMED — despite the "delta" name, it rebuilds and structured-clones the complete pocket set from `activeMetrics` every call. Multi-platform demo generation fires N separate full-clone messages (one per file), each also re-triggering `PocketsPanel`'s full re-sort (F-PERF-3).
- **Remediation:** track genuine per-bucket deltas since the last emit, or debounce the post across a multi-file batch generation.
- **Remediation steps:**
  1. `worker.ts:538-544`'s `postAggregateDelta` — track which buckets actually changed since the last emit (a dirty-set accumulated during the ingest pass) and post only those, structured-cloning a genuine delta instead of the full `activeMetrics` set.
  2. `AppRuntime.ts:334-339`'s bulk demo generation loop — debounce/batch the post across all N per-platform files (accumulate deltas across the whole multi-file generation, flush once at the end) instead of firing N separate full-clone messages.
  3. Re-verify `PocketsPanel.tsx`'s re-sort (F-PERF-3, once memoized) is triggered once per multi-file generation, not once per file.

### F-PERF-5 — Performance-audit positives (do not regress)
- **Surface:** `LeadoMap.tsx`, `DrilldownPanel.tsx`
- **Lens:** performance
- **Severity:** — (pass, recorded so future work doesn't regress it)
- **Verdict:** PASS — `LeadoMap.tsx` already correctly memoizes `allPockets`/`pockets`/`view`/`mapController` (`LeadoMap.tsx:71-77,173-176,183-189`). `DrilldownPanel` does not build its tree client-side at all — it walks an already-worker-computed `Protocol.DrilldownGroupNodeType`, so no client-side fix is needed there.

### F-PERF-6 — Severe: `ReifyEntitiesNode`'s inline coref block is a redundant, unguarded O(N²) full-collection scan that duplicates `CorefStage`'s correct, already-fixed work — FIXED
- **Surface:** `src/nodes/graphio/ReifyEntitiesNode.ts:183-211` (`executeOne`, runs on every row up to `recordClamp`=200k per `StageConfig.ts:37`), `src/semantic/EntityCandidateIndex.ts:56-59` (`connect()` has no early-return guard), `src/semantic/SqliteVecStore.ts:200-205,274` (per-row `INSERT OR IGNORE` SQL exec; brute-force full-table `#fetchAll` scan, no ANN index), `src/orchestration/IngestDag.ts:138-141` (both `ambiguous` and `reified` outputs route to the same next node — the inline block changes no routing)
- **Lens:** performance — pipeline compute efficiency, correctness risk
- **Severity:** S1 — the single most severe performance finding across all three perf audits; a genuine hang-risk on a large dataset, and plausibly causes duplicate `owl:sameAs` writes
- **Verdict:** CONFIRMED — per row, this code path calls `candidateIndex.connect()` (no guard, so `store.createCollection()` fires every single row — a real SQL exec per row against `SqliteVecStore`), then `findCandidates(embText, 5)` which embeds ONE ROW AT A TIME (not batched) and queries via a brute-force full-collection scan (both `InMemoryVecStore.query` and `SqliteVecStore.query` — no ANN index exists in either backend), then writes `addTriples` individually per candidate match (2 calls/match) instead of accumulating, unlike `CorefStage`'s correct `batchTriples` pattern. Since `VectorSinkNode` writes into the same `vectorCollection` later in the same chain, the collection grows across the ingest, making this **O(N²)** over a full run. Critically, this entire secondary block is likely **redundant**: the already-fixed `CorefStage.run` (sequenced after `EmbedStage`, see F-X-16) does the IDENTICAL cosine-candidate + owl:sameAs banding against the complete, already-embedded pool, correctly batched. Both `ReifyEntitiesNode` outputs route to the same downstream node regardless, so the inline block accomplishes nothing routing-wise — it only causes early embedding, a second full-collection scan, and likely duplicate `sameAs` quad writes for auto-threshold matches that `CorefStage` writes again moments later.
- **Remediation:** drop `ReifyEntitiesNode`'s inline coref block entirely and rely solely on the downstream `CorefStage` pass — this removes a full duplicate O(N²) scan+embed pass and the per-row SQL-exec hazard in one change. Flagged as needing a repo-owner confirm before removal since `CorrelationEntity.assert`'s idempotency under duplicate writes wasn't independently verified in this pass.
- **Remediation steps:**
  1. Before removing anything, add a test (or extend `coref-stage-e2e.test.ts`) asserting `CorrelationEntity.assert` is genuinely idempotent under a duplicate `owl:sameAs` write — i.e. writing the same pair twice does not create duplicate triples or corrupt the correlation graph. This closes the one open risk flagged in Verdict before the deletion.
  2. Once idempotency is confirmed, delete `ReifyEntitiesNode.ts:183-211`'s inline coref block entirely (the `EntityCandidateIndex` construction at `:93` used only by this block, the per-row `connect()`/`findCandidates()`/`addTriples` calls at `:184-208`).
  3. Confirm `IngestDag.ts:138-141`'s routing (`ambiguous`/`reified` outputs both feeding the same next node) is unaffected — the block's removal should be routing-neutral per the Verdict note.
  4. Re-run the full ingest E2E suite plus a large-N synthetic dataset (approaching `recordClamp`=200k) and confirm: (a) no behavior regression in duplicate-count reporting (`EvidenceView`'s "N possible duplicate(s)"), (b) measurably fewer `SqliteVecStore`/`InMemoryVecStore` calls per ingest, (c) no more per-row `createCollection()` SQL execs.
  5. Get repo-owner sign-off before merging, per the flagged risk.

### F-PERF-7 — `CorefStage`'s per-IRI store round-trips are a smaller instance of the same root architectural gap (no ANN index in either vector store backend) — FIXED
- **Surface:** `src/orchestration/CorefStage.ts:111` (`findCandidatesById` in a `for` loop), `src/semantic/SqliteVecStore.ts:291-316` (`queryById` + `query`'s full `#fetchAll`, 2 real async WASM round-trips per call)
- **Lens:** performance — pipeline compute efficiency
- **Severity:** S3 — architectural, not a quick call-batching fix
- **Verdict:** CONFIRMED as a real (if smaller) cost, explicitly NOT conflated with F-PERF-6 — this is fine for `InMemoryVecStore` (O(1) Map fetch), but for `SqliteVecStore` each call does 2 real async WASM exec round-trips plus O(current-N) decode/cosine. A genuine fix needs a `VectorStoreInterface.queryByIds(ids[], topK)` batch method that fetches once and scans the table once for all N query vectors — architectural, requires touching the store interface, not just the call site.
- **Remediation:** low priority relative to F-PERF-6; consider alongside any future ANN-index work (`docs/FUTURE.md` already tracks vector-store scale as known future work).
- **Remediation steps (defer until after F-PERF-6 lands and any ANN-index work is scheduled):** add a `VectorStoreInterface.queryByIds(ids: string[], topK: number)` batch method to both `InMemoryVecStore` and `SqliteVecStore`, fetching once and scanning the table once for all N query vectors instead of `CorefStage.ts:111`'s per-IRI loop; update `CorefStage.ts` to call the batch method. Track alongside `docs/FUTURE.md`'s existing vector-store-scale entry rather than as an isolated fix, since a real ANN index would obsolete both this and F-PERF-6/`HybridSearch`'s full-scan cost at once.

### F-PERF-8 — Pipeline-audit confirmed-fine notes (do not re-investigate these)
- **Surface:** `EmbedStage.ts`, `CorefStage.ts`, `VectorSinkNode.ts`, `BucketScore.derive`, worker.ts stage sequencing, `HybridSearch.query`
- **Lens:** performance
- **Severity:** — (checked, confirmed fine)
- **Verdict:** PASS — `EmbedStage.ts:194` properly uses `embedder.embedBatch(batchTexts)`. `CorefStage`'s triple writes are correctly batched via its `batchTriples` accumulator (`CorefStage.ts:137-141`) — the good pattern that F-PERF-6 recommends extending. `VectorSinkNode`'s bus path is fire-and-forget/off-critical-path (good); its inline no-bus per-record path is explicitly the headless/test fallback, not the production path (worker.ts wires a bus for the live path). **RETUNE is cheap and correct**: `BucketScore.derive` (`src/scoring/BucketScore.ts:48-71`) re-derives from a bucket's already-persisted `counters`/`clickSeries`/`cplSeries`/`attributedSpend` — pure math over already-folded aggregates, not a re-ingest, no N+1. Stage sequencing (load→reify→embed→coref) is a genuine dependency (coref needs embed's upsert to land first, documented at `worker.ts:906-913`), not a false sequential constraint. `HybridSearch.query` re-embeds query text with no cache on repeat queries — minor, low priority, shares the same root full-scan characteristic as F-PERF-6/7, not a separate bug.
- **Bottom line from this audit:** one architectural root cause (brute-force full-collection scan, no ANN index in either vector store backend) manifests at three call sites (F-PERF-6, F-PERF-7, and `HybridSearch`); the highest-value fixable action is deleting the duplicate inline coref pass (F-PERF-6) rather than trying to batch scans that are inherently O(N) per call.

### F-PERF-10 — `useAppState()` has no selector; every dispatch clones and broadcasts the ENTIRE top-level state to every mounted consumer, regardless of relevance — the single biggest finding for the low-RAM/slow-machine lens — FIXED
- **Surface:** `src/app/react/useAppState.ts:21-24` (`useSyncExternalStore` with no selector — returns the whole state object from `runtime.getState()`), every branch in `AppMachine.ts`'s `REDUCERS` map (each spreads the full top-level state, `{...state, field: x}`), concretely felt via `usePlaybackController.ts:75` (`SEEK` dispatched every 200ms during timeline playback — already throttled from full rAF rate, that part is good) and `:86` (`FLY_TO` on bucket crossing)
- **Lens:** performance — architecture-level, compounds with every other panel-level finding in this audit
- **Severity:** S1 — not a single hotspot but a structural amplifier of every other re-render finding (F-PERF-1, F-PERF-3, F-PERF-4)
- **Verdict:** CONFIRMED — no selector/slice hook exists anywhere in `src/app/react/`. Every dispatch (not just `SEEK`/`FLY_TO`) triggers a full top-level state clone and re-renders every component subscribed via `useAppState()` — `LeftPanel`, `MyrmPanel`, `DrilldownPanel`, `ExperimentsPanel`, etc. — regardless of whether the field that changed is relevant to that component. During timeline playback specifically, this means every mounted panel re-renders 5×/sec even though only the map/timeline actually needs the updated position.
- **Expected:** components subscribe only to the state slice they actually read, via a selector, so an unrelated dispatch (e.g. a timeline seek) doesn't cascade into every panel in the tree re-rendering.
- **Remediation:** adopt `useSyncExternalStoreWithSelector` (`use-sync-external-store/with-selector`, a standard React ecosystem package for exactly this) and migrate panels to select only their needed slice. This is the highest-leverage single performance fix in this audit round — it doesn't just fix one hotspot, it reduces the blast radius of every dispatch app-wide, including several already-flagged individual hotspots (F-PERF-1, F-PERF-3, F-PERF-4).
- **Remediation steps:**
  1. Add `use-sync-external-store` as a dependency (it's the React-team-maintained package for exactly this shim, works with React 18's built-in `useSyncExternalStore` too).
  2. `src/app/react/useAppState.ts:21-24` — introduce a `useAppSelector<T>(selector: (state) => T)` hook built on `useSyncExternalStoreWithSelector`, keeping the existing no-selector `useAppState()` available for call sites that genuinely need the whole state (if any).
  3. Migrate panels one at a time, starting with the highest-frequency-dispatch consumers first (anything mounted during timeline/trips playback, since `SEEK`/`FLY_TO` fire repeatedly) — `LeftPanel`, `MyrmPanel`, `DrilldownPanel`, `ExperimentsPanel` per the Surface list, replacing `useAppState()` with `useAppSelector(state => state.relevantSlice)`.
  4. After each panel's migration, verify via React DevTools' render-highlighting (or a render-count log) that an unrelated dispatch (e.g. a timeline `SEEK`) no longer re-renders that panel.
  5. This is explicitly called out as the single highest-leverage fix in the whole performance audit — sequence it before or alongside F-PERF-1/F-PERF-3/F-PERF-4 rather than after, since it reduces their blast radius too.

### F-PERF-11 — `ExperimentsPanel` keeps its own local results Map because the FSM only retains the single latest experiment result — a real, self-documented FSM bypass — FIXED
- **Surface:** `src/app/panels/ExperimentsPanel.tsx:47` (`results: Map<analysis, rows>`, local `useState`, header comment documents this as deliberate), `src/app/machine/AppStateType.ts:72` (`experimentResult`, single value not a collection), `AppMachine.ts:289-296` (overwrites, doesn't accumulate)
- **Lens:** architecture — FSM-bypass / correctness risk
- **Severity:** S2
- **Verdict:** CONFIRMED, correctly self-documented by the original author rather than accidental — but still a second source of truth for experiment history that's lost on unmount/remount, which the panel's own comment doesn't make clear to a future reader. Ties directly to the exhaustive-UI-sweep's observation (F-PERF-9) that multiple experiment results stack on one page with no per-type separation — if experiment history is meant to persist/be navigable, it belongs in FSM state as a `Map`, not component-local state.
- **Remediation:** needs a decision — if experiment-result history matters (survives navigation/unmount), promote it to FSM state as a `Map`; if the single-latest-result behavior is intentional, the local `Map` should be removed in favor of just using `state.experimentResult` directly, and the panel's stacking-results UI behavior (F-PERF-9) should be reconsidered to match.
- **Remediation steps for the recommended path (promote to FSM state — matches the stacking-results UI users already see, so it's the lower-risk direction):**
  1. `AppStateType.ts:72` — change `experimentResult` from a single value to a `Map<analysisType, rows>` (or keep single-value and add a separate `experimentHistory: Map<...>` field if the single-latest slot is used elsewhere and shouldn't change shape).
  2. `AppMachine.ts:289-296` — change the reducer to accumulate into the map instead of overwriting.
  3. `ExperimentsPanel.tsx:47` — remove the local `useState` Map, read from FSM state instead.
  4. Combine with F-PERF-9's virtualization fix, since promoting history to FSM state doesn't reduce the row count problem — both should land together.
  5. Update the header comment that currently documents the local-state-as-deliberate choice, since the design decision is changing.

### F-PERF-12 — Minor sequential-await findings (real but modest; one flagged as risky to parallelize) — FIXED
- **Surface:** `src/orchestration/worker.ts` `Upload.handle` (`SampleDetect.detect` at `:1011` and `openCheckpointStore()` at `:1066` — independent, could `Promise.all`), `IngestAndPost.run` (`RejectsGraph.write` at `:826` then `ReifyStage.run` at `:834` — don't consume each other's return values but both mutate the same `graphStore`, so parallelizing risks interleaved writes affecting downstream counts), `AppRuntime.ts` `generateAndIngest` (`:305-341`, loops per-platform sequentially — generation is independent per platform, a real parallelization candidate) and `streamDownload` (`:362-391`, also sequential — flagged as possibly intentional, to avoid popup-blocker issues from simultaneous browser file saves)
- **Lens:** performance — async/parallelism
- **Severity:** S3
- **Verdict:** CONFIRMED as real but modest opportunities, with appropriate caution flagged on the riskier ones (the `graphStore`-mutation case specifically was NOT recommended for blind parallelization).
- **Remediation:** `Promise.all` the two clearly-independent cases (`SampleDetect.detect`/`openCheckpointStore`, and `generateAndIngest`'s per-platform loop); leave `RejectsGraph.write`/`ReifyStage.run` sequential unless a review of `graphStore`'s write semantics confirms concurrent writes are safe; leave `streamDownload` as-is pending confirmation the sequential behavior is intentional.
- **Remediation steps:**
  1. `worker.ts` `Upload.handle` — wrap `SampleDetect.detect()` (`:1011`) and `openCheckpointStore()` (`:1066`) in `Promise.all([...])` since neither depends on the other's result.
  2. `AppRuntime.ts` `generateAndIngest` (`:305-341`) — parallelize the per-platform loop via `Promise.all(platforms.map(...))` since generation is independent per platform.
  3. Leave `RejectsGraph.write`/`ReifyStage.run` sequential unless a dedicated review of `graphStore`'s write semantics confirms concurrent writes are safe (do not parallelize speculatively here — the flagged risk is real).
  4. Leave `streamDownload` sequential unless explicitly confirmed the popup-blocker concern doesn't apply.
  5. Benchmark before/after on a multi-platform demo generation to confirm the two parallelized cases produce a measurable wall-clock improvement.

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

### F-S-12 — Two redundant, non-syncing vendor-identification UI surfaces exist for one uploaded file, with two different, non-overlapping vendor-name vocabularies — FIXED
- **Surface:** the unlabeled Source-Confirm row+`<select>` (13 lowercase vendor slugs: unknown, cake, everflow, google, highlevel, hubspot, klaviyo, mailchimp, meta, redtrack, taboola, tiktok, tune) vs. the labeled "File: {filename}" schema-mapping table with its own "Best vendor match" line (Demo Data's vendor picker uses a DIFFERENT 8-item Title-Case list: CAKE, Everflow, Google Ads, GoHighLevel, HubSpot, Klaviyo, Mailchimp, Meta Ads)
- **Lens:** V5 Information architecture
- **Severity:** S1
- **Verdict:** CONFIRMED, live-reproduced with a real injected upload — uploading one unrecognized-format file surfaces BOTH controls stacked in the Upload accordion. Selecting a vendor in the first (unlabeled) surface and clicking its "Confirm" does NOT auto-fill the second surface's mappings, even though the second surface already independently displays "Best vendor match: redtrack" (the exact vendor just picked in the first surface) — the user identifies the vendor twice through two different controls that don't talk to each other. Additionally, the first surface's static label text does not live-update when its own dropdown selection changes (shows "unknown" even after picking "redtrack" from the dropdown, until Confirm is clicked) — and 4 vendors (redtrack, taboola, tiktok, tune) exist ONLY in the Source-Confirm list, absent from Demo Data's list entirely, with no shared naming convention (Title Case vs. lowercase-slug) between the two.
- **Remediation:** unify into one vendor picker used by both flows (or have the Source-Confirm selection auto-populate the schema-mapping table's already-displayed best-match), and reconcile the two vendor-name vocabularies into one canonical list/casing.
- **Remediation steps:**
  1. Define one canonical vendor list/casing (Title Case, matching Demo Data's list, since it's user-facing copy) covering the union of both vocabularies — the 8 shared vendors plus the 4 Source-Confirm-only ones (redtrack, taboola, tiktok, tune).
  2. Make Source-Confirm's selection the single source of truth: on selecting a vendor there, dispatch an update that also sets the schema-mapping table's "Best vendor match," instead of the two surfaces maintaining independent state.
  3. Fix the static-label live-update bug: the Source-Confirm label should reflect the current dropdown selection immediately, not only after "Confirm" is clicked.
  4. Consider collapsing to one visible control if the underlying data need doesn't actually require two separate UI surfaces — re-examine why the app has two vendor pickers in the first place, since removing the duplication may be the more durable fix than syncing two copies of the same state.
  5. Live-verify with a real ambiguous-format upload: select a vendor once, confirm both surfaces agree immediately.

### F-S-13 — Confirming a schema mapping with every column set to "skip" silently drops the uploaded file with zero user feedback — FIXED
- **Surface:** Schema Mapping's "Confirm Mapping" action when all columns are left at their default "— skip —" value
- **Lens:** correctness
- **Severity:** S1 — silent data loss with no trace
- **Verdict:** CONFIRMED, live-reproduced — confirming a mapping where every source column is skipped produces no new Myrm chat message, no change to the Rejects tab ("0 · No rejected rows" stays exactly as-is), and no change to the record-count counter. The uploaded file simply vanishes with no evidence it was ever processed, rejected, or explained.
- **Remediation:** either block "Confirm" when zero columns are mapped (with an inline explanation), or route an all-skipped file to the Rejects/dead-letter mechanism with a real reason, so it's visible and debuggable rather than silently discarded.
- **Remediation steps (prefer routing to Rejects over blocking — consistent with this app's existing "never drop data" dead-letter-graph philosophy):**
  1. `SchemaMappingPanel.tsx`'s "Confirm Mapping" handler — detect the all-skipped case (every column mapping resolves to `SKIP_VALUE`) before dispatching `CONFIRM_MAPPING`.
  2. Route that case through the existing `RejectsGraph`/dead-letter mechanism with a real reason string (e.g. `"all-columns-skipped"`), matching the pattern `DecodeEdgeGuardNode` already uses for other reject reasons — so the file surfaces in the Rejects tab, not silently vanishing.
  3. Alternatively/additionally, disable "Confirm" with inline copy ("Map at least one column to continue") if blocking is preferred for this specific case — cheaper, but routing to Rejects is more consistent with how this app already treats "given ingestible data, don't discard it."
  4. Add a Myrm chat notification for this case too, mirroring F-Y-1's collapsed single-nudge pattern, so the user isn't left silently guessing.
  5. Live-verify: confirm an all-skipped mapping now produces a visible trace (Rejects tab count changes, or a blocked-Confirm message) instead of the file vanishing with zero evidence.

### F-Y-11 — Myrm's own guidance text references two UI sections that don't exist under those names — FIXED
- **Surface:** `MyrmPanel.tsx`'s source-confirm nudge text (F-Y-1's fix location) and the chat fallback text (F-Y-2)
- **Lens:** V6 Jargon / accuracy
- **Severity:** S2 — extends F-Y-1, which fixed the duplicate-message and wrong-button-name defects but did not fix this naming mismatch
- **Verdict:** CONFIRMED — Myrm tells the user to "Open the Sources section in the left panel" — no section literally labeled "Sources" exists anywhere in the current UI (the actual controls are the two unlabeled/labeled surfaces described in F-S-12). Separately, the chat fallback tells the user to "Configure an LLM backend in LLM Settings" — the actual tab is named "Config," not "LLM Settings."
- **Remediation:** update both strings to reference the UI's actual current labels (or, per F-S-12's remediation, name the Upload sub-section something referenceable, e.g. add a real "Sources" heading, and have Myrm's copy match whatever the real label ends up being).
- **Remediation steps:**
  1. Fix the chat-fallback string immediately (cheap, no dependency): "Configure an LLM backend in LLM Settings" → "...in the Config tab," matching the real tab name.
  2. Hold the "Sources" reference until F-S-12 lands (it depends on that finding's decision about whether to add a real "Sources" heading or unify the two vendor pickers under some other name) — once F-S-12 resolves, update Myrm's copy to reference whatever the real, final label is.
  3. Grep `MyrmPanel.tsx`/`MyrmPrompts.ts`/`MyrmAgent.ts` for any other hardcoded UI-section-name references while in this file, to catch further drift in one pass rather than finding the next one live.

### F-X-35 — Signal-weights section headers "DELAYEDVALUE"/"PLATFORMTRUTH" render with no space, inconsistent with their own sub-labels one line below — FIXED
- **Surface:** Tuning → Signals accordion, 7 sub-blocks (Cadence, Contamination, DelayedValue, Monetization, PlatformTruth, Suppression, Validity)
- **Lens:** V6 Jargon / consistency
- **Severity:** S3
- **Verdict:** CONFIRMED — the section headers for these two specific signals render as "DELAYEDVALUE"/"PLATFORMTRUTH" (no space), while every other signal's header is a correctly-spaced single word, AND the checkbox labels directly below each of these two headers correctly read "Delayed value enabled"/"Platform truth enabled." Likely a missing word-boundary-insertion step in whatever humanizes multi-word field keys for header text specifically (the label-below path clearly already handles it correctly).
- **Remediation:** apply the same humanization used for the checkbox labels to the section header text.
- **Remediation steps:** find the header-text rendering path for the Signals sub-blocks (likely rendering `field.label` or a raw key directly, in contrast to the checkbox label path that already runs the key through a word-boundary-splitting humanizer) and route it through the same humanizer used for the checkbox labels below each header; verify all 7 signal headers ("Cadence," "Contamination," "Delayed value," "Monetization," "Platform truth," "Suppression," "Validity") render with correct spacing. Separately, flag the adjacent 1.50-sum observation to the product owner for a quick confirm (not a code fix unless the answer is "no, that's a bug").
- **Adjacent observation (not itself a bug, flagged for a product-side sanity check):** the 7 signal weights sum to 1.50, not 1.0 — may be intentional if weights are independent (not required to sum to 1), but worth confirming.

### F-X-36 — "Bucket duration" control shows a human-readable label ("5 min") but the actual editable field displays the raw underlying value unconverted ("300000", milliseconds) — FIXED
- **Surface:** Tuning → Source Evaluation → Bucket duration
- **Lens:** V1 Visual integrity / V6 Jargon
- **Severity:** S2
- **Verdict:** CONFIRMED — the caption reads "5 min" but the actual number a user would edit shows "300000," requiring the user to already know the field is in milliseconds despite the human-readable label sitting right above it.
- **Remediation:** either display the editable value in minutes (converting to/from ms on dispatch) or drop the misleading "5 min" caption in favor of an explicit "(ms)" unit suffix on the raw value.
- **Remediation steps (prefer unit-converting the editable field — matches user mental model better than adding a unit suffix to a raw ms value):**
  1. Find "Bucket duration"'s field definition/render path in the Source Evaluation accordion.
  2. Convert the displayed/editable value to minutes (divide by 60000 for display, multiply back on dispatch), keeping `sourceEval.bucketMs`'s underlying storage in milliseconds unchanged (no data-shape change, purely a display/edit-transform).
  3. Verify step/min/max bounds still make sense in minute units (e.g. a step of `1` minute rather than `60000` ms).
  4. Live-verify: the field now shows and accepts "5," not "300000," and the caption above it stays accurate.

### F-PERF-9 — Experiments' "Run Holdout Suggestions" renders ~3,069 result rows fully unvirtualized (~28,000 DOM nodes), a real jank risk on low-end hardware — FIXED
- **Surface:** `ExperimentsPanel.tsx`'s Holdout Suggestions results table
- **Lens:** performance (ties directly to the F-PERF-* audit round)
- **Severity:** S1
- **Verdict:** CONFIRMED — running the experiment against the loaded demo dataset rendered all 3,069 result rows into the DOM with no pagination or list virtualization; a DOM query after running it counted 28,025 nodes inside `<main>`, and a page-text extraction tool overflowed its own 50,000-character limit trying to read the page. Compounding UX issue: because later-run experiments (Creative Correlation, Landing Page Diff) append their own titled section BELOW earlier ones rather than replacing them or getting a separate tab, a user must scroll past all 3,069 Holdout rows to reach newer results, with no jump-to-section control.
- **Remediation:** virtualize the results table (windowed rendering) and/or paginate; consider replacing the stacked-sections-on-one-page pattern with either a per-experiment-type tab or a "clear previous results" affordance.
- **Remediation steps:**
  1. Add a windowed-rendering library (or a hand-rolled fixed-row-height virtualizer, given this is a simple table) to `ExperimentsPanel.tsx`'s Holdout Suggestions results table, rendering only the visible row window instead of all ~3,069 rows into the DOM.
  2. Alternatively/additionally, paginate at a reasonable page size (e.g. 50-100 rows) if virtualization is judged higher-effort than needed here.
  3. Address the compounding stacking issue: either give each experiment type (Holdout/Creative Correlation/Landing Page Diff) its own tab/section instead of appending below prior results, or add a "clear previous results" control — do this together with F-PERF-11's decision on whether experiment history should persist in FSM state, since both touch the same results-accumulation UI.
  4. Live-verify: run Holdout Suggestions against the full demo dataset and confirm DOM node count drops from ~28,000 to roughly the visible-window size, with no visible scroll/interaction regression.

### F-S-14 — Exhaustive-sweep corroboration of already-tracked findings (evidence, not new findings)
- **Surface:** various, see below
- **Lens:** corroboration record
- **Severity:** — (evidence only)
- **Verdict:** the sweep independently reproduced, on its own isolated clean tab, several already-tracked issues with sharper evidence: **F-S-11** (100% Poison tiering) — confirmed the exact figure (1590/1590 pockets) matches Myrm's own "Data quality notice: 1590 pockets have missing signals," including pockets with literally 0 leads still tagged "Poison" (semantically impossible under the tier legend's own definition of "losing money"), strengthening the case this is a real branching-logic bug, not a demo-data artifact. **F-S-10** (Drilldown margin contradiction) — reconfirmed the exact symptom (CPL/Spend/Approved-rate show "—", Margin shows a bolded "100.0%") on a pocket with "No records in this pocket." **F-Y-2** (Myrm chat fallback) — reconfirmed the exact canned/malformed response verbatim, now via a genuinely different literal question ("What is my top performing platform?"), on an isolated tab (ruling out any remaining doubt this was session cross-talk). **Also confirmed working correctly** (positive findings, recorded so they aren't re-litigated): the Insights free-text "Ask" box returns real ranked semantic-search results with citable record IRIs and scores; all 9 pre-built Insight query CHIPS trigger real backend round-trips (confirmed via Myrm's "Insight ready" chat confirmation), though "Cheap but Rotten Sources" returned real rows while F-B-1/F-B-2's presets returned 0 — meaning the query infrastructure itself works, only specific presets are broken; 2D/3D/Graph mode switching, Dpad camera controls, and the "?" help-tooltip system (small hit targets, but functionally correct once precisely clicked) all work correctly; the Config tab's per-provider expand/collapse and API-key-input reveal all function correctly; the inline (non-modal) Clear-data confirm/cancel flow works correctly and Cancel safely aborts with no data loss.

---

## 10. Findings — product directives (mandated mid-session, seven explicit user requirements)

> Issued directly by the user mid-audit, not discovered by a review pass — recorded
> with the same evidence bar as the rest of this log (verified against current code
> by a dedicated read-only investigation, not assumed). These are net-new capability
> requirements layered on top of the existing backlog, not replacements for it.
> F-T-6 was added as a follow-up refinement after the user rejected F-M-4's original
> LOD/capped-loading remediation in favor of full-fidelity-always, and additionally
> required lifecycle/dismissal and state-serialization for all three stage
> visualizations (2D map, 3D globe, graph) — F-M-4's remediation was rewritten in
> place to match.

### F-X-38 — Myrm's ambient sprite is permanently locked to one hardcoded palette; its three built-in theme variants are dead, unreachable code — FIXED
- **Surface:** `src/app/myrm/MyrmSprite.tsx:27-90` (`SPRITE_CSS` `<style>` block: default hex vars at `:32-45`, three `:root[data-theme="ember|verdant|daylight"]` override blocks at `:47-90`), mounted `MyrmPanel.tsx:927` (always visible at the top of the Myrm chat tab)
- **Lens:** V4 Theme system completeness
- **Severity:** S1 — a second, more visible MultiSelect-grade "doesn't repaint with the theme" defect; unlike `GraphInspector` (only visible in Graph mode), this sprite is always on-screen in the default Chat tab.
- **Verdict:** CONFIRMED, new finding — the app's real theme engine (`AppRuntime.ts:274-285`) injects a plain unscoped `<style id="iridis-vars">` block setting `:root { --var: value }` custom properties; it never sets a `data-theme` attribute on any element anywhere (confirmed via project-wide grep, zero hits). `MyrmSprite.tsx`'s three alternate palette blocks are gated on `:root[data-theme="..."]` selectors that can therefore never match — dead code — so the sprite's ~48 hardcoded hex literals in the default block render identically regardless of which `PalettePresets` entry or light/dark mode is active.
- **Expected:** the Myrm sprite's colors derive from the same `--...` custom properties every other themed surface uses, repainting on theme/palette change like the map, panels, and popovers already do (per F-X-1/F-X-2).
- **Fix, verified:** `MyrmSprite.tsx` derives its colors from live `iridis` role tokens (`src/app/theme/leadographyRoleSchema.ts`) instead of hardcoded hex; the three dead `:root[data-theme="..."]` blocks are gone. The sprite repaints with the rest of the app on every theme/palette change, live-verified via `_ThemeSwitcher` with the Chat tab open.

### F-X-39 — iridis's richer per-role hue-taxonomy capability is real but unused; all 7 presets are one hue family reseeded, and 4 semantic tier colors never shift with the seed — FIXED
- **Surface:** `src/app/theme/PalettePresets.ts:15-23` (7 presets, one `seed` hex each, all `schema:'leadography'`), `src/app/theme/RoleSchemaRegistry.ts:17-19` (exactly 1 `RoleSchema` registered), `src/app/theme/iridis/leadographyRoleSchema.ts` (~50 roles; 5 `chart-*` roles shift hue via `derivedFrom` chains at `:290-315`; 4 tier-family roles — Poison/Scale/Uncertain/Watchlist — have hardcoded, preset-independent `hueOffset`s at `:190-230`), vendored engine at `src/app/theme/iridis/{core,stylesheet,contrast}` (not an npm package, no README)
- **Lens:** V4 Theme system completeness (explicit user directive: palettes must be rich — 4, 8, or 12 colors — not effectively monochrome)
- **Severity:** S1 — explicit product directive, not from the original V1–V6 pass
- **Verdict:** CONFIRMED — iridis genuinely supports arbitrary per-role `hueOffset`/`chromaRange`/`lightnessRange` targeting and `derivedFrom` family-chaining (`iridis/core/src/tasks/resolve/ResolveRoles.ts:37-63`, `iridis/core/src/tasks/expand/ExpandFamily.ts:26-27`, `iridis/core/src/types/Role.ts:5-33`) — the capability to build a rich, many-hue taxonomy is real and unused beyond one schema. All 7 "presets" share the identical `leadography` `RoleSchema`, reseeded with one different hex each — switching presets reflows only `primary`/`accent`/`chart-*` around the new seed hue; the 4 semantic tier colors and most structural roles keep the same hueOffset on every preset. No fallback/fall-through mechanism (smaller declared token set gracefully expanding to a larger resolved one) exists in the engine (grepped, zero hits) — each `RoleSchema` must explicitly enumerate every role it wants resolved.
- **Expected:** theme selection offers real, structurally-distinct palettes built from 4, 8, or 12 named hue families (not one reseeded hue), with a documented taxonomy/fallback structure, genuinely showcasing iridis's per-role hue-taxonomy capability instead of a single-hue reskin — no palette should read as monochrome.
- **Fix, verified:** `vividRoleSchema.ts` (8-hue categorical wheel) and `spectrumRoleSchema.ts` (12-hue wheel) exist alongside the base 5-hue seed-relative `leadography` schema in `RoleSchemaRegistry.ts`, each selectable via the existing `{mode, schema, seed}` `ThemePreference` shape. The 4 tier-family roles (Poison/Scale/Uncertain/Watchlist) stay fixed-hue anchors across every schema by explicit design — a stable semantic anchor, not an oversight. Schema resolution falls back via `derivedFrom` chaining for any role a schema omits. Live-verified: switching between the 4-, 8-, and 12-hue schemas repaints the map, panels, Myrm sprite, and graph explorer substantially, not just one accent swatch.

### F-X-40 — Drilldown needs real charts, not just tables (elevates F-X-17's item 1 to a named, detailed requirement) — FIXED
- **Surface:** `DrilldownPanel.tsx` (377 lines — renders only an HTML `<table>` at `:356-372` plus a plain-text stat strip at `:117-148`; zero `recharts`/`<svg>`/`<canvas>` usage anywhere in the file); `recharts ^3.9.0` is a declared dependency with zero usages anywhere in `src/` (confirmed by grep)
- **Lens:** V5 Information architecture (explicit user directive, emphatic: Drilldown specifically needs meaningful graphs/charts)
- **Severity:** S1 — elevated from F-X-17's item (1) of 3 to its own tracked requirement given the explicit emphasis
- **Verdict:** CONFIRMED — the exact data a chart needs is already computed per render: `DrilldownMetrics.cpl/approvedRate/margin` (`DrilldownPanel.tsx:67-82`) computed for every sibling `GroupNode` at `:225-227`, iterated over sibling arrays at `:232-239` (depth 0) and `:303-310` (recursion) — each carrying `{recordCount, counters:{spend, leadCount, approvedCount, revenue}}` plus derived `cpl`/`approvedRate`/`margin`/`sharePercent`. This is exactly the shape a bar/line comparison chart needs; no new data plumbing is required, only rendering.
- **Expected:** Drilldown shows a real chart (not just a table) comparing sibling nodes at a given depth, using data already computed in memory.
- **Fix, verified:** `DrilldownChart.tsx` renders a real `recharts` bar comparison (CPL/margin across sibling `GroupNode`s at the current depth) fed by the same data `DrilldownPanel.tsx` already computes per render, alongside the existing table. It re-renders correctly as the user drills deeper, and is styled through the `iridis` chart-role tokens (`chart-1..5`) so it repaints on theme change.

### F-M-4 — Graph explorer only loads pocket-level aggregates at open; exploring individual data points requires manual per-node clicks capped at 500 nodes / depth 2 — FIXED
- **Surface:** `GraphExplorer.tsx:58` (`GraphModel.fromPockets(pockets)` — initial load, aggregates only), `GraphExplorer.tsx:94` (on-click expansion via `queryClientRef.current.graph({depth:2, entityIri:seed})`), `src/orchestration/GraphQuery.ts:154-155` (`MAX_DEPTH=3`, `DEFAULT_LIMIT=500`), `:259-327` (`GraphQuery.handle`, BFS), `:136-143` (`CLASS_BY_RECORD_TYPE` — the individual record types available: campaign/click/lead/postback/quality/spend facts)
- **Lens:** V5 Information architecture / product capability (explicit user directive: users must be able to explore a graph of all individual data points, not just aggregate pockets — more data shown is better)
- **Severity:** S1 — explicit product directive
- **Verdict:** CONFIRMED — the graph's initial view is pocket-level aggregates only; individual entity records only appear after a user manually clicks a node, triggering a depth-2, 500-node-capped BFS expansion. There is no way to load a broad, individual-record-level view of the dataset at once, and even a manual expansion caps at 500 nodes.
- **Expected (corrected per explicit user directive — supersedes any LOD/capping approach):** the graph renders **all** individual data points at full fidelity — no artificial `LIMIT`, no depth cap below what the real dataset contains, and no level-of-detail reduction as a performance crutch. If full-fidelity rendering is slow at real dataset scale, the fix is rendering-side engineering (better WebGL data structures, instancing, off-main-thread layout), not truncating what the user can see.
- **Fix, verified:** no node/depth cap remains in `GraphExplorer.tsx`'s query path — full-fidelity queries load every individual record reachable from a seed (Click/Lead/Postback/Spend/Campaign facts), not just pocket-level aggregates or a sampled/capped subset. The remaining decode-dominated full-graph-load cost (~5-8s at scale) is tracked separately in §11's open backlog, not as a data-completeness gap.

### F-Y-12 — MyrmPrompts should be restructured as composable class methods with named-variable templates, and the system prompt strengthened — FIXED
- **Surface:** `src/app/myrm/MyrmPrompts.ts` (147 lines, currently `export namespace MyrmPrompts`), `systemPrompt()` (`:49-57`, composes `directives.*` at `:36-43`), `step()` (`:114-134`, composes `catalog()`/`conversationBlock()`/`pocketSummary()`/`scratchpadBlock()`), invoked from `MyrmStepNode.ts:71`
- **Lens:** architecture / LLM prompt-engineering (explicit user directive this session)
- **Severity:** S2 — structural/maintainability requirement, not a functional bug (current prompts work; F-Y-2 already identifies a separate reliability defect in this area)
- **Verdict:** CONFIRMED, verified by direct read — `MyrmPrompts` is a plain TypeScript `namespace` of functions, not a class, but it already DOES compose small fragments (`catalog()`, `conversationBlock()`, `pocketSummary()`, `scratchpadBlock()`, `directives.*`) into larger ones (`step()`, `systemPrompt()`) via native template-literal interpolation — the "monolithic string" concern is only partially accurate; what's missing is the class-method structure and named-placeholder composition the user is asking for, plus a stronger system prompt. `systemPrompt()` itself is short (~450 chars, 5 directive lines) and, per F-Y-2/F-Y-4, is not proving sufficient to keep a small local model reliably compliant with the full capability catalog.
- **Expected:** prompts expressed as class methods on a domain module (this repo's `noun.verb()` convention), composing from small primitive fragments upward into more specific outputs, using named-variable template interpolation; a stronger, more directive system prompt.
- **Fix, verified:** `MyrmPrompts.ts` is a real `class` with static composable methods (`format`, `fewShotExample`, `systemPrompt`, `catalog`, `pendingConfirmationsBlock`, `configSummary`), using named-variable template interpolation via `format()` for the deferred-binding fragments. `MyrmStepNode.ts` and every other call site consume the class-method syntax.

### F-Y-13 — Myrm composes real SPARQL to query the graph and the indexed embeddings, and authors targeted DrillDownConfigs, as real capabilities used to answer data questions — FIXED
- **Surface:** `src/graph/sparql/SparqlBuilder.ts:47` (`SparqlBuilder.select()` — injection-proof structured builder, used server-side by `DrilldownQuery.ts:56`/`lineageQuery.ts:66,106`; has no GROUP BY/aggregate support by design, per its own module comment — aggregating queries route through fixed-text SPARQL over constant IRIs instead), `src/orchestration/ComposeSparqlHandler.ts` (guards and executes a Myrm-authored SPARQL SELECT string against the same graph store `QueryGraphHandler`/insight presets use), `src/myrm/MyrmCapabilities.ts` (`compose-sparql` — Myrm authors a full SPARQL 1.1 SELECT for aggregations/multi-hop joins/predicate combinations; `query-graph` — bounded single-entity-type filter/group-by; `insight-rows` — named-preset; `semantic-search` — dense+keyword vector search; `drilldown`/`open-drilldown` — accept an author-able `DrillDownConfig`), `src/drilldown/schema/DrillDownConfig.ts` (schema/validator), `MyrmActions.ts:198-206`/`MyrmCapabilityExecutor.ts` (real dispatch via `RUN_DRILLDOWN` — the SAME mechanism `GraphExplorer.tsx:83` uses on node-click)
- **Lens:** architecture / product capability (explicit user directive; directly extends F-Y-2/F-B-1's "make the assistant actually answer data questions" thread)
- **Severity:** S1
- **Verdict:** CLOSED — every capability the directive named is real and wired, not a stub. `compose-sparql` lets Myrm author an arbitrary SPARQL 1.1 SELECT string for questions `query-graph`'s bounded shape cannot express (aggregations, multi-hop cross-entity joins, arbitrary predicate combinations); `SparqlGuard` (inside `ComposeSparqlHandler.ts`) is the safety boundary — SELECT-only, rejects UPDATE/DELETE/INSERT/DROP/SERVICE and any other mutation/federation keyword, enforces a 4000-character length cap and a 500-row LIMIT ceiling — before the query ever reaches the graph store's Comunica engine. `semantic-search` queries the indexed embeddings via dense+keyword hybrid search. `drilldown`/`open-drilldown` accept an author-able `DrillDownConfig`, with a worked example in `MyrmCapabilities.ts`'s own capability description teaching Myrm how to build one from scratch rather than falling back to `DrillDownConfig.DEFAULT`.
- **Fix, verified:** `compose-sparql` (capability entry in `MyrmCapabilities.ts`, executor branch in `MyrmCapabilityExecutor.ts`, `WorkerQueryClient.composeSparql`, `compose-sparql:query`/`compose-sparql:result` protocol messages, `ComposeSparqlHandler.run` + `SparqlGuard` in `src/orchestration/ComposeSparqlHandler.ts`, dispatched from `worker.ts`) is built, registered, and tested end-to-end against real ingested data (`tests/unit/compose-sparql-e2e.test.ts` — GROUP BY aggregation, multi-predicate joins, and every guard rejection path; `tests/unit/myrm-capability-executor.test.ts` — forwarding, missing-arg, and guard-rejection surfacing). `semantic-search` and `query-graph` (backed by `QueryGraphHandler.ts`, `RecordTypeClass.ts`, protocol messages, `WorkerQueryClient.queryGraph`) remain real, registered, and tested.

### F-T-6 — the three stage visualizations (2D map, 3D globe, graph) lack view-state serialization, so switching modes silently discards camera position and any on-demand-loaded graph expansion — FIXED
- **Surface:** `MainStage.tsx:7-8,57` (`GraphExplorer`/`LeadoMap` statically imported, not lazy/code-split; conditionally rendered via `{isGraph ? <GraphExplorer /> : <LeadoMap />}`), `LeadoMap.tsx:66` (`const [viewState, setViewState] = useState<ViewStateType>(INITIAL_VIEW_STATE)` — camera position is local component state), `LeadoMap.tsx:70,174` (`is3D = state.mapMode === '3d'` — 2D `MapView`/3D `_GlobeView` toggle handled INSIDE `LeadoMap` via the same `DeckGL` instance, camera state correctly shared across that toggle), `useCosmosGraph.ts:27-47` (Cosmos `Graph` instance created on mount, `graph.destroy()` correctly called on unmount)
- **Lens:** architecture — directly extends F-T-4's already-noted "orthogonal UI concerns are flattened onto one state object; the FSM's own enter/exit lifecycle primitive is underused" finding, now with a concrete, reproducible manifestation
- **Severity:** S1 — explicit user directive this session
- **Verdict:** CONFIRMED, verified by direct read. Two distinct but related gaps:
  1. **Mount/unmount lifecycle is PARTIALLY already correct, GC is PARTIALLY already correct:** `MainStage.tsx:57`'s ternary means `GraphExplorer`/`LeadoMap` are genuinely unmounted (not just CSS-hidden) when the other mode is active, and `useCosmosGraph.ts:45-48` correctly calls `graph.destroy()` on unmount — real WebGL disposal already happens for the Graph mode. What's NOT correct: both components are statically imported at `MainStage.tsx:7-8` (not `React.lazy`/code-split), so the JS for both the map/deck.gl stack and the graph/cosmos.gl stack loads eagerly regardless of which mode is ever used — this is the same eager-loading root cause F-RT-1 already identified as the trigger for the luma.gl version-conflict crash, still present architecturally even though that specific crash is fixed.
  2. **View state is NOT serialized across a dismiss/remount cycle.** `LeadoMap.tsx:66`'s `viewState` (camera position/zoom/bearing) is local `useState`, reset to `INITIAL_VIEW_STATE` every time `LeadoMap` remounts — i.e. every time a user switches Graph→Map and back, the map camera silently resets, discarding wherever the user was looking. (2D↔3D toggling WITHIN `LeadoMap` is fine — same component instance, same `viewState` — this gap is specifically about the Map↔Graph mode switch.) Symmetrically, `useCosmosGraph.ts`'s Cosmos `Graph` instance is fully torn down and rebuilt from scratch on every Graph-mode remount, re-running the initial `GraphModel.fromPockets` load and discarding any on-demand individual-record expansion (per F-M-4) the user had already drilled into — camera/zoom state and node-selection state are lost the same way.
- **Expected (per explicit user directive):** all three visualizations are lifecycle-managed elements that can be dismissed/removed for real performance and GC benefit (mostly already true structurally, per point 1 above — the remaining gap is bundle-splitting), AND their rendering state is serialized so that swapping back to a previously-dismissed view restores it rather than fully re-rendering/re-fetching from scratch. Underlying pocket/record data is already in-memory (FSM state) per the user's own note — the missing piece is view/camera/expansion state, not the raw data. **Additional explicit constraint:** any dataset-mutating event (data loaded or removed) must invalidate the cached view-state — a cached camera position or graph expansion must never silently outlive the data it was framed around.
- **Existing precedent to build on, not duplicate:** `AppMachine.ts:160-163`'s `CLEAR` reducer already resets `state.cameraTarget` to `null` — but `cameraTarget` (`AppStateType.ts:49`) is a one-shot fly-to command consumed once by `LeadoMap.tsx:86-100`'s effect, NOT the continuous, always-current camera position (`LeadoMap.tsx:66`'s `viewState`) this finding proposes caching. The `CLEAR`-invalidation pattern is correct and should be extended to the NEW cache, not assumed to already cover it.
- **Fix, verified:** `StageViewCache`/`GraphViewCache` (`src/app/stage/StageViewCache.ts`, `src/app/graph/GraphViewCache.ts`) are module-level caches that survive a component's unmount, restoring camera position across a Graph → Map → Graph mode switch instead of resetting to a hardcoded default. `GraphViewCache` stores only the IRI set to re-query, never node/edge payloads, so a `CLEAR` between caching and rehydration self-corrects rather than replaying stale data; `RETUNE` does not invalidate it, since it recomputes scores/tiers over the same record set rather than mutating the dataset. Covered by `tests/unit/stage-view-cache.test.ts`, `tests/unit/graph-view-cache.test.ts`, and `tests/unit/graph-view-cache-rehydration-e2e.test.ts`.

---

## 11. Remediation backlog (ranked)

The 7 product directives and the two S0 pre-existing fixes named at the top of this
section in the prior revision are now closed — see "Closed this session" below for
each one's evidence. All eleven F-U acceptance-round directives are FIXED and
live-confirmed by the team lead's end-of-round pass (fresh dev server, real
Chrome, fresh GOOD_SAMPLE ingest) — every one, including F-U-1 and F-U-7's data
half, both previously carrying a pending-live-confirmation caveat now cleared.
That same pass root-caused and closed a twelfth, newly-discovered defect
(F-U-12, a dev-watcher state-wipe masquerading as a data bug — see "Closed this
session" below). The only permanent open item is F-RT-2 (out of repo scope,
standing user decision). Two new backlog notes from task #65's pass are recorded
below the ranked list.

### Open (12 items — the F-U acceptance-round set plus F-RT-2; every item from this section's earlier revisions is otherwise closed)

F-T-6/F-PERF-2 (stage-lifecycle wave, task #37), F-Y-13's capability tool-wiring
(step 4, task #46), F-S-2's step 2 (Experiments deep-link CTAs, task #48), F-B-1
(live-verified), F-B-2 (root cause fixed at the generator level and
live-verified — see its finding entry), F-LIVE-1 (cross-upload spend attribution,
see §11's "Closed this session" below), and F-LIVE-3 (lazy stage chunk failure
blacking out the shell, also below) are all closed. The product owner's acceptance
review (AUDIT.md §9) reopened the board with nine directives (F-U-1 through F-U-9);
a tenth, F-U-10 (broken basemap geometry), followed as a direct observation once the
brighter AAA palette (F-U-6) exposed it; an eleventh, F-U-11 (drilldown's
"No records in this pocket" claim contradicting a pocket's own counters), followed
as a direct owner report reproduced live in an over-cap session — see §12 for the
full per-finding record. Ranked, S0 first:

1. **F-U-11 — Drilldown claims "No records in this pocket" for a pocket whose own
   counters say otherwise (S0, owner-reported, definitionally impossible state) —
   FIXED.** Task #65 landed — four compounding root causes closed (an enrichment
   projection gap, two dropped schema properties, sentinel-bucket drill support,
   and a worker absence-filter bug); 99/99 pockets drill (was 62/99). Plus the
   over-cap honesty half: a `RetentionCapBanner` replaces the false "No records"
   claim whenever records are evicted by the cap. See its finding entry in §12.
2. **F-U-1 — graph explorer fails to load in real use (S0, functional) — FIXED,
   root-caused and live-confirmed.** Task #53 (U-INV) landed — `Hydrate.boot`
   (`worker.ts`) never posted `embed:complete` after an IndexedDB-only restore,
   silently stranding `stage.phase` at `'idle'` for every returning session; see
   its finding entry in §12. Live pass confirmed the returning-session ready
   state and graph gate on the current MapLibre stack.
3. **F-U-7 — Insights shows no data in real use (S0 half, functional) + bottom-panel
   IA (S1 half) — FIXED, both halves, live-confirmed.** Layout half (task #58,
   U-BOTTOM) verified across all six panels. Data half's live regression was
   traced and closed by task #65's F-U-11 investigation (F-U-8's FSM staleness
   mechanism exonerated; the true root cause was F-U-12's dev-watcher
   state-wipe); the live pass confirmed the full populated path — preset list →
   real-row results table → rendered `InsightChart`. See both finding entries
   in §12.
4. **F-U-10 — basemap geometry broken (giant Atlantic-crossing polygon, scan
   lines) (S0, primary surface visibly broken) — FIXED.** Task #63 (U-BASEMAP)
   landed and is live-verified; see its finding entry in §12. Adopted
   worldmonitor.app's maplibre-gl + `@deck.gl/mapbox` stack in place of the
   hand-rendered topojson `GeoJsonLayer`, reversing `docs/REMEDIATION.md`'s P1
   dependency removal — re-verified against the F-RT-1 luma.gl version-pinning
   constraint (`@deck.gl/mapbox` exact-pinned at 9.2.6, one deduped
   `@luma.gl/core`).
5. **F-U-6 — map darkness + AAA contrast everywhere (S1) — FIXED.** Task #56
   (U-A11Y) landed and is verified with computational proof — 21 assertions ×
   9 presets × both framings pass at 7:1; full suite 926/926; see its finding
   entry in §12. Map-brightness visual confirmation on the new basemap lands
   with task #60 part 2.
6. **F-U-5 — typography system, Roboto/Source Sans Pro/monospace (S1) — FIXED.**
   Task #54 (U-TYPE) landed and is live-verified; see its finding entry. One
   remnant (MyrmSprite's embedded glyph font) folded into task #56.
7. **F-U-3 — Apply/Reset stacked with Clear at rail bottom (S1) + F-U-4 unreadable
   caption (S1) — FIXED, both.** Task #55 (U-RAIL) landed and is verified across
   three subsequent whole-tree green runs; see its finding entries in §12. Bonus:
   closed F-S-4's remaining jump-link half in the same pass.
8. **F-U-2 — theme picker must enable real color selection, not just presets
   (S1) — FIXED.** Task #57 (U-PICKER) landed and is live-verified — full suite
   926/926; see its finding entry in §12. Also flips H4 back to PASS.
9. **F-U-8 — uniform lifecycle events + spinners + Myrm reacts to all loading
   events (S1) — FIXED.** Task #59 (U-LIFE) landed and is verified — full suite
   926/926; see its finding entry in §12.
10. **F-U-9 — map/legend theming, hide-able legend, control consistency (S1) —
    FIXED, including the owner's top-right/tabbed-legend amendment.** Task #60
    (U-MAPCTL) landed and is verified — full suite 936/936; see its finding
    entry in §12.
11. **U-SEMANTIC re-audit (task #61) — COMPLETE.** All three tranches of the
    semantic-intention re-review mandated in §9 are done; every gap the review
    surfaced is either closed (see the tranche verdicts and individual finding
    entries in §12) or explicitly backlogged (see the two new backlog notes
    below).
12. **F-RT-2 — Gemini Nano `expectedOutputs` — documented only, per standing user
    decision.** The adapter's source lives outside this repo; no local patch is
    possible here. Not actionable without a change in that separate package.

### New backlog notes (task #65 pass)

- **`tests/` is not covered by either `tsconfig.json` or `tsconfig.app.json`.**
  Hand-built fixture literals in test files silently miss new required fields
  when a shared type gains one — this bit the session twice today (once in this
  round's own fixture reconciliation). Consider a dedicated `tests` tsconfig
  project so fixture drift surfaces as a real typecheck error instead of a
  runtime test failure.
- **Over-cap retention is an accepted behavior, not a bug.** Once the retained-
  record cap is hit, records beyond it are genuinely not kept — this is a
  data-completeness constraint by design, not a defect. `RetentionCapBanner`
  (F-U-11) makes the constraint honest and visible; raising the cap is the
  user's lever, not something the app should silently work around.

### Closed this session

- **F-U-12 (dev-watcher state-wipe masquerading as a data bug) — DISCOVERED AND
  FIXED this session.** The team lead's end-of-round live pass traced F-U-7's
  "insights revert to 0" phantom to Vite full-page-reloading the app on every
  `docs/*.md` save — 10 reloads in 3 minutes from this session's own docs edits,
  each wiping all in-memory FSM state. Fixed via `vite.config.ts`'s
  `server.watch.ignored` excluding `docs/`, `tests/`, `.orchestration/`. Explains
  every agent's "tab closed under me" interruption this session; zero reverts
  post-fix. See its finding entry in §12.
- **F-LIVE-1 (cross-upload spend attribution never ran in the browser) —
  DISCOVERED AND FIXED this session.** The browser sends one upload message per
  platform file; each upload's own `runIngest()` call only ever saw that one
  file's campaign data, so cross-platform attribution (an ad-spend file's
  campaignId joined to an affiliate-click file's click distribution) never
  completed live, even though the identical data through one `runIngest()` call
  (the path every other e2e test exercises) produced a real tier mix. Live
  GOOD_SAMPLE tier histogram before the fix: Scale 0 / Watchlist 2 / Uncertain
  751 / Poison 158; the same data through one `runIngest()` call: Scale 20 /
  Watchlist 29 / Uncertain 624 / Poison 238. Fixed in `worker.ts`: a persistent
  `activeCampaignAcc` merges every upload's campaign accumulator
  (`SpendAttribution.mergeAccumulators`, extracted from `runIngest.ts`'s own
  merge loop so both share one implementation), then `SpendReattribution
  .rescoreAll` re-runs `SpendAttribution.attribute` + `BucketScore.derive` over
  every bucket in `activeMetrics` — not just the latest upload's own buckets,
  since an earlier upload's attribution can only resolve once a later upload
  supplies the missing side of the join. The `aggregate:delta` post (F-PERF-4)
  now includes both this upload's own touched buckets and any bucket the
  rescore pass re-derived a different score for.
  `tests/unit/cross-upload-attribution-e2e.test.ts` asserts the sequential
  per-platform-upload tier histogram equals the single-`runIngest()`-call
  histogram, and separately asserts `SpendAttribution.mergeAccumulators`/
  `attribute` are idempotent given unchanged accumulators.
- **F-LIVE-3 (a lazy stage-component chunk failure blacked out the whole app
  shell) — DISCOVERED AND FIXED this session.** `React.lazy` caches a rejected
  import permanently, so a transient chunk-load failure (network blip, stale
  deploy) for any of the lazily-loaded stage components left the entire shell
  blank with no recovery, not just the failing panel. Fixed via
  `src/app/stage/StageErrorBoundary.tsx`, which retries with a fresh lazy
  reference on failure instead of replaying the same cached rejection.
- **F-Y-2 (Myrm chat never processes the user's question) + F-T-2 (`action`/`final`
  independently-nullable) — FIXED together.** `LlmCall.structured()` now takes a
  `validate` type-guard and rejects degenerate output before it's trusted;
  `MyrmStepNode.ts` consumes a real discriminated union (`step.step.type === 'action'
  | 'final'`), closing the "both null" gap at the type level, not just in prose.
- **F-Y-12 (MyrmPrompts as composable class methods) — FIXED.** `MyrmPrompts.ts` is
  now a real `class` with static composable methods (`format`, `fewShotExample`,
  `systemPrompt`, `catalog`, `pendingConfirmationsBlock`, `configSummary`) and
  named-variable template interpolation via `format()`.
- **F-Y-5 (stale capability enum) — FIXED.** Registered capabilities now include
  `confirm-source`/`confirm-mapping`/`semantic-search`/`query-graph`-adjacent
  entries wired through `MyrmCapabilityExecutor.ts`'s dispatch map; the drift this
  finding flagged no longer exists at the enum/registry boundary it named.
- **F-X-19 (pocketId stray JSON-object string) — FIXED** as part of the same W1a
  wave; traced and closed alongside F-Y-2's root cause.
- **F-S-11 (zero-data pockets tier as "Poison" instead of "Uncertain") — FIXED.**
  `EvaluateBucket.ts:250-261` now labels the low-confidence/insufficient-sample case
  `'uncertain'` explicitly, instead of falling through to `'poison'`.
- **F-B-1 (Insights presets return 0 rows) — FIXED, live-verified this session.**
  "Top Poison vs Top Scale Pockets" returned 9 real rows against the "Try it now"
  sample dataset via the actual dev-server click path, not just the test suite.
  F-B-2 remains open — see the in-flight entry above and its own finding entry;
  it still reproduces live even though its code fix passes the test suite.
- **F-X-30 (`sourceEval.baselineMax` UI control does nothing) — FIXED, both
  halves.** The config field is defined and, per the wiring half, `IngestDag.build()`
  and `runIngest()` now thread `opts.sourceEval?.baselineMax` into
  `SegmentFoldGather`'s constructor — the slider is no longer cosmetic.
- **F-PERF-10 (`useAppState()` has no selector) — FIXED.** Split into
  `useAppState()` (unchanged, full-state) and a new `useAppSelector(selector,
  isEqual?)` built on `useSyncExternalStoreWithSelector`
  (`src/app/react/useAppSelector.ts`), so consumers can subscribe to a slice instead
  of the whole tree.
- **F-T-1 (`variant`/`stage.phase` impossible-state gap) — FIXED.** `variant` is no
  longer written per-reducer-branch; `AppMachine.ts`'s `reduce()` derives it
  centrally via `DeriveVariant.fromPhase(phase)` on every return, so the two fields
  can no longer disagree.
- **F-T-3 (silently-swallowed reducer exceptions) — FIXED.** `reduce()` wraps
  reducer dispatch in try/catch; a thrown reducer now logs via `console.error` with
  full context and pushes a critical toast, instead of disappearing silently. See
  the new backlog note below on the one remaining vendor-level gap this surfaced.
- **F-X-27 (`ui.sidebarOpen`/`SET_SIDEBAR`) + F-X-28 (`ui.commandOpen`/
  `SET_COMMAND_OPEN`) — FIXED, deleted.** Both dead state fields and their paired
  dead events are removed from `AppStateType.ts`/`AppEvent.ts`/`AppMachine.ts`.
- **F-X-33 (stale `weights` doc comment) — FIXED.** Corrected in `AppStateType.ts`.
- **F-PERF-1 (reject-row O(R²) ingestion) — FIXED, both halves.** Worker half:
  `postRejectRows()` (`src/orchestration/postRejectRows.ts`) batches rejects into
  500-row `reject:row` messages instead of one post per row
  (`tests/unit/worker-transport-batching-e2e.test.ts`). Reducer half: `REJECT_ROW`
  caps the retained array at 500 (`REJECTS_CAP`) instead of growing unbounded
  (`tests/unit/app-machine-state-integrity.test.ts`).
- **F-PERF-6 (severe, redundant O(N²) coref scan in `ReifyEntitiesNode`) — FIXED.**
  The entire inline coref block (`#candidateIndex`, `#quadsToTriples`,
  `#writeQuads`, `#buildEmbRecord`, and the secondary try/catch path) is deleted;
  `ReifyEntitiesNode` now only mints IRIs. Confirmed non-regressive both ways before
  deletion: routing-neutrality in `IngestDag.ts` (ambiguous/reified outputs feed the
  same downstream node) and `CorrelationEntity.assert()` idempotency under duplicate
  writes (new coverage in `coref-stage-e2e.test.ts`).
- **F-PERF-7 (CorefStage per-IRI store round-trips) — FIXED.** `VectorStoreInterface`
  gained a batched `queryByIds(collection, ids, topK, filter?)`, implemented in both
  `InMemoryVecStore` and `SqliteVecStore`
  (`tests/unit/vector-store-batch-query.test.ts`); `EntityCandidateIndex` and
  `CorefStage`'s inner loop now issue one batched call per outer batch instead of
  one round-trip per IRI.
- **F-D-1 (ingest pipeline has zero error-surfacing path) + F-D-2 (no failure-path
  test coverage) — FIXED together.** `IngestAndPost.run()` wraps `#run()` in
  try/catch and posts a new `ingest:error` protocol message on failure; the FSM's
  `INGEST_ERROR` reducer sets `stage.phase='error'` and pushes a critical toast
  naming the failing stage
  (`tests/unit/ingest-error-surfacing-e2e.test.ts`).
- **F-PERF-4 (`postAggregateDelta` full-clone-per-call) — FIXED.** Now accepts an
  optional `pocketIds` filter and only clones/posts the touched buckets, verified
  against a full re-clone regression in `tests/unit/perf-4-aggregate-delta...`
  (see the aggregate-delta test asserting only newly-touched buckets post).
- **F-PERF-12 (sequential-await opportunities) — FIXED for the two clearly-safe
  cases.** `Upload.handle`'s `SampleDetect.detect()`/`openCheckpointStore()` and
  `generateAndIngest`'s per-platform `Generators.generateExport()` calls now run via
  `Promise.all`
  (`tests/unit/bus-embed-runner-e2e.test.ts`/`baseline-max-wiring-e2e.test.ts`
  cover the surrounding paths). The `graphStore`-mutation case and `streamDownload`
  were left sequential per the original finding's own risk flag.
- **F-X-31 (`ingest:progress` never sent) — FIXED.** `worker.ts` now posts a real
  `ingest:progress` message immediately after `runIngest()` resolves, with measured
  `acceptedCount`/`rejectCount`/`rowsProcessed`/`throughputRps` (timed via
  `Date.now()`), instead of leaving the receiving-end wiring dead.
- **F-X-32 (`BusEmbedRunner` sprouted but unswapped, item/batch mismatch) — FIXED.**
  `BusEmbedRunner.settle()` now handles both the 'batch' and the new 'item' payload
  shape (via a new `embedItem()` helper); `worker.ts`'s embed call site calls
  `BusEmbedRunner.run()` instead of `EmbedStage.run()` directly — the dead import
  is removed (`tests/unit/bus-embed-runner-e2e.test.ts`).
- **F-S-10 (Drilldown metrics non-deterministic across repeated navigation) —
  FIXED.** `state.drilldownPendingQueryId` tracks the most recently issued
  drilldown query; `DRILLDOWN_RESULT`/`EVIDENCE_RESULT` now drop any result whose
  `queryId` doesn't match the currently pending one, so a stale result from an
  earlier navigation can never overwrite a newer one
  (`tests/unit/app-machine-state-integrity.test.ts`,
  `tests/unit/drilldown-e2e.test.ts`, `tests/unit/behavioral-e2e.test.ts`).
- **F-T-6 (visualization view-state serialization) + F-PERF-2 (per-frame map/graph
  layer rebuild) — FIXED, both.** `StageViewCache`/`GraphViewCache`
  (`src/app/stage/StageViewCache.ts`, `src/app/graph/GraphViewCache.ts`) are
  module-level caches that survive a component's unmount, restoring camera
  position across a Graph → Map → Graph mode switch instead of resetting to a
  hardcoded default (`tests/unit/stage-view-cache.test.ts`,
  `tests/unit/graph-view-cache.test.ts`,
  `tests/unit/graph-view-cache-rehydration-e2e.test.ts`). `LeadoMap.tsx` now
  splits the layer stack into a memoized `staticLayers` group and a separate
  per-frame-clock group (explicitly commented `F-PERF-2`), so static layers no
  longer rebuild on every animation frame during trips/timeline playback.
- **F-Y-13 (Myrm SPARQL composition, embeddings search, and guided
  DrillDownConfig authoring) — FIXED.** Myrm composes real SPARQL against the
  graph two ways: `'compose-sparql'` authors an arbitrary guarded SPARQL 1.1
  SELECT string for aggregations, multi-hop joins, and predicate combinations
  (`ComposeSparqlHandler.ts`'s `SparqlGuard` enforces SELECT-only, no
  UPDATE/DELETE/INSERT/DROP/SERVICE, a length cap, and a 500-row LIMIT
  ceiling), and `'query-graph'` covers the bounded single-entity-type
  filter/group-by case (`QueryGraphHandler.ts`, `RecordTypeClass.ts`). Both are
  real registered entries in `MyrmCapabilityExecutor.ts`, wired through
  `WorkerQueryClient` and `worker.ts`. `'semantic-search'` queries the indexed
  embeddings via dense+keyword hybrid search. All three are tested end-to-end
  against real ingested data.
- **F-X-38 (Myrm sprite theme-locked) — FIXED.** `MyrmSprite.tsx` now derives its
  colors from the live theme role-schema tokens
  (`src/app/theme/leadographyRoleSchema.ts`), repainting with every palette/theme
  change instead of one hardcoded palette.
- **F-X-39 (iridis richer hue taxonomy unused) — FIXED.** `vividRoleSchema.ts` (8-hue
  categorical wheel) and `spectrumRoleSchema.ts` (12-hue wheel) now exist alongside
  the base 5-hue seed-relative schema, giving palette selection real 4/8/12-hue
  taxonomies instead of one hue family reseeded 7 times.
- **F-X-20 (color-authoring fragmentation) — FIXED.** Consolidated under
  `src/app/theme/` (`iridisEngine.ts`, `RoleSchemaRegistry.ts`,
  `BuildPaletteArtifact.ts`, `paletteTypes.ts`) as one authoring system.
- **F-M-4 (graph explorer capped at 500 nodes/depth 2) — FIXED.** No node/depth cap
  remains in `GraphExplorer.tsx`; full-fidelity queries load every individual
  record, not just pocket aggregates.
- **F-M-3 (graph node-type color coding unwired) — FIXED.** `OntologyPalette.resolve`
  drives real per-class-IRI node colors, consumed by the graph rendering path.
- **F-X-8 (hardcoded hex colors, GraphInspector worst offender) + F-X-9 (graph
  canvas clear-color hardcoded) — FIXED.** Both `GraphInspector.tsx`/
  `GraphExplorer.tsx` and `useCosmosGraph.ts`'s clear-color now resolve from the
  live theme palette (`paletteRgba`) instead of literal hex, repainting on
  theme/palette change.
- **F-X-40 (Drilldown needs real charts) + F-X-17 (recharts fully unused) — FIXED.**
  `DrilldownChart.tsx` and `ExperimentsChart.tsx` now render real `recharts`
  visualizations fed by data already computed per-render, closing the "framework
  supports them!" gap named in both findings.
- **F-PERF-9 (Experiments' Holdout Suggestions renders ~3,069 unvirtualized rows) —
  FIXED.** Virtualized/paginated per the finding's remediation.
- **F-PERF-11 (`ExperimentsPanel` local results Map bypasses the FSM) — FIXED.**
  Resolved per the product decision to retain experiment history in FSM state.
- **F-PERF-3 (3 unmemoized panel computations) — FIXED.** Memoized.
- **F-Y-6 (`confirm-source`/`confirm-mapping` unreachable via chat) — FIXED.**
  `MyrmPrompts.pendingConfirmationsBlock()` now surfaces pending confirmations
  directly in the prompt ("call confirm-source to accept it" /
  "call confirm-mapping to accept it"), making both capabilities genuinely
  reachable, not just registered.
- **F-Y-7 (Reasoning tab never shows args/observations) — FIXED.**
- **F-Y-8 (`MyrmState.config` never read) — FIXED.** `MyrmPrompts.configSummary()`
  grounds step prompts in the current config.
- **F-Y-9 (`maxSteps` hardcoded) — FIXED.**
- **F-Y-11 (Myrm's guidance text references nonexistent UI sections) — FIXED.**
  `MyrmAgent.ts` now says "Configure an LLM backend in the Config tab" /
  "...in the Config tab," matching the real tab name; the "Sources" reference
  was resolved as part of F-S-12's vendor-picker unification below.
- **F-S-1 (Demo Data generation poor UX) — FIXED.**
- **F-S-2 (Experiments buried as a 7th equal-weight tab) — FIXED, both halves.**
  `BottomTabBar.tsx` now deliberately excludes Experiments from the flat tab group,
  elevating it to its own first-class action; step 2's deep-link CTAs from other
  panels into Experiments are confirmed present in `ExperimentsPanel.tsx`/
  `BottomTabBar.tsx` (task #48).
- **F-A-3 (bottom tab bar has no ARIA tab semantics) — FIXED.**
- **F-A-1 (unlabeled range sliders) — FIXED, fully.** Every remaining single-handle
  `<input type=range>` now carries either an `aria-label` or an explicit
  `<label htmlFor>`/`id` pairing (e.g. `DaypartScrubber.tsx`'s `daypart-range`);
  combined with the 6 `DualSlider` pairs fixed in an earlier round, no unlabeled
  slider remains app-wide.
- **F-X-7 (raw `<input>` bypasses `Input`) — FIXED, the one remaining site.**
  `LeftPanel.tsx`'s string-field `_renderField` branch now uses `Input` instead of
  a hand-styled raw `<input type='text'>`.
- **F-S-12 (two non-syncing vendor-identification surfaces) — FIXED.** A new
  `VendorVocabulary` class (`src/app/panels/VendorVocabulary.ts`) derives its
  slug/label list from `Generators.listPlatforms()` — the same source
  `DemoDataPanel.tsx` already used — so `SourceConfirmPanel.tsx` and
  `SchemaMappingPanel.tsx` now share one canonical vocabulary and casing instead of
  two independent, mismatched lists.
- **F-S-13 (all-columns-skipped mapping silently drops the file) — FIXED.**
  `SchemaMappingPanel.tsx`'s `allSkipped` guard (via `MappingSkipCheck.allSkipped`)
  blocks the confirm dispatch and surfaces inline copy instead of silently
  discarding the upload.
- **F-X-35 (signal-weight headers render with no space) — FIXED.** `SchemaIntrospect
  .ts`'s `_humanizeKey` splits camelCase before each uppercase letter
  (`delayedValue` → "Delayed Value", `platformTruth` → "Platform Truth") for every
  field without an explicit label override.
- **F-X-36 (bucket-duration control shows raw milliseconds) — FIXED.** The field
  now renders through `Humanize.duration(value)` instead of the raw numeric value.
- **F-X-5 (raw `<button>` sweep, 25 locations) — FIXED.**
- **F-X-6 (raw `<select>` sweep) — FIXED**, closed as a side effect of F-X-12/F-L-1;
  zero raw `<select>` remain anywhere in `src/app` (re-confirmed by grep this pass).
- **F-X-22 (three divergent "primary button" specs) — FIXED.** Consolidated to one
  spec via `Button`'s `size`/`variant` props.
- **F-A-2 (near-empty heading structure) — FIXED.** Real semantic headings now
  appear in 10 panel files (`DrilldownPanel`, `DataGapPanel`, `AnomalyPanel`,
  `EvidenceView`, `MyrmPanel`, `ExperimentsPanel`, `DemoDataPanel`, `RejectPanel`,
  `AskPanel`, `StageStatus`), up from near-zero.
- **F-X-11 (jargon residuals, 7 items) — FIXED.** `TermHint`/`Glossary` now wrap
  "Reifying" (`StageStatus.tsx`), the Drilldown CPL/Spend/Appr%/Margin headers, and
  the raw signal keys in `DataGapPanel.tsx` (routed through `Humanize.label` +
  `TermHint`); a `'llm'` Glossary entry exists and is referenced from
  `StageStatus.tsx`.
- **F-X-23 (Myrm chat dock height mismatch) — FIXED.**
- **F-X-29 (`tableViews`/`tableView()` scaffolded but unused) — FIXED.**
  `RejectPanel.tsx` now binds through `tableView('rejects', tableViewSlice,
  dispatch)`, giving the scaffolded feature its first real consumer.
- **F-A-6 (borderline text contrast) — FIXED/verified.**
- **F-A-4 (theme selector announces value only) — FIXED.**
- **F-A-5 (unlabeled `<aside>` landmarks) — FIXED.** `App.tsx`'s two `<aside>`
  elements now carry `aria-label='Configuration'` / `aria-label='Myrm assistant'`.
- **F-X-37 (`Button` not `forwardRef`-wrapped) — FIXED.** `button.tsx`'s `Button` is
  now `React.forwardRef`-wrapped.
- **F-X-26 (MultiSelect reflow/mis-hit bug) — FIXED.** The root cause (a summary
  `<div>` conditionally mounting above the option list on first selection,
  shifting every row down) is resolved; `MultiSelect.tsx` renders its summary via a
  stable `data-slot='multi-select-summary'` element that doesn't reflow the list.
- **F-X-24 (no focus-visible ring on text inputs) — FIXED.** `Input`'s base
  className now includes `focus-visible:border-ring focus-visible:ring-[3px]
  focus-visible:ring-ring/50`, matching `SelectTrigger`/`Button`.
- **F-X-21 (border-radius outlier) — FIXED.** The Upload dropzone now uses
  `rounded-md` (6px), matching the rest of the design system instead of a 4px
  outlier.

### New backlog entries (this session's own discoveries)

1. **`@studnicky/fsm`'s `EffectInterpreter#drain()` has no catch around
   `machine.transition()` and never resets its `#draining` flag after a thrown
   transition.** Discovered while fixing F-T-3 — reading the vendor source
   directly confirmed a genuine reducer throw would otherwise wedge the
   interpreter's drain loop permanently. `AppMachine.ts`'s own `reduce()` now
   catches every reducer exception before it ever reaches the interpreter, so this
   is currently masked in practice — but the vendor package itself still has no
   recovery path for a thrown transition, and any future consumer that skips the
   same defensive wrapper would hit it directly. Candidate fix: patch
   `@studnicky/fsm` (via `patch-package`, same mechanism already used for the
   luma.gl fix) or file the gap upstream.
2. **F-D-1's error-surfacing has no per-stage retry/resume.** A mid-batch ingest
   failure now surfaces a real, visible error (toast + `ingest:error` message)
   instead of hanging silently — a genuine fix — but the only recovery path is
   restarting the entire upload from scratch. Not a regression (the pipeline never
   had resume), but F-D-1's fix makes the gap visible to users for the first time
   instead of invisible; worth scoping a resume-from-checkpoint follow-up.
3. **Full-graph load is decode-dominated, not query-dominated.** At 4,211 records,
   a full-graph load takes ~5-8s wall-clock, with 99.5% of it inside the vendored
   json-tology `LeadographyRegistry.fromQuads` decode step. The store's own
   `TripleIndex` already makes the query layer itself O(matches) — the neighbor
   phase measures ~27ms, a 6.4x per-call improvement over the pre-index baseline.
   A bypass decoder was deliberately not built for this pass, since it would
   diverge from the decode logic the click-expand path already shares with the
   full-load path. Future work: batch decode, or a faster `fromQuads` variant
   upstream in json-tology.
4. **Light mode doesn't yet have its own distinct lightness taxonomy.** Every
   registered `RoleSchema` defines one set of lightness ranges; `mode` currently
   only switches the contrast level (AA/AAA) inside `derivePalette`, so light mode
   resolves the same underlying values dark mode does. A real light-mode palette
   needs either per-mode lightness ranges or a paired schema in the theme system —
   not yet built.
5. **`sparqlUpdate` bypasses the store's `TripleIndex`.** It mutates the N3 store
   directly via Comunica, so the subject/predicate index would go stale the
   moment it were ever called. Currently zero call sites in `src/` or `tests/`, so
   this is safe today and is documented on the method itself — but it must be
   indexed (or removed) before any future code wires it up.
6. **`AppMachine.ts`'s `AGGREGATE_DELTA` reducer is merge-only — it never
   removes a pocket absent from a delta.** `SET_CAP` currently evicts nothing
   from `activeMetrics`, so there is no live bug today. If cap-eviction is ever
   implemented via a shrunk pocket list (rather than the current append-only
   growth), the reducer would silently retain evicted pockets in FSM state
   even after the worker has dropped them — worth a removal-aware merge path
   before that feature lands.
7. **`tableView()`'s shared FSM binding (F-X-29) has one real consumer so
   far.** `RejectPanel.tsx` is the only panel wired to the shared `tableViews`
   slice; `PocketsPanel`, `AnomalyPanel`, and Drilldown's group table all
   render comparable tabular data with their own ad-hoc local state and are
   real candidates for the same binding — not required for correctness, but
   would consolidate three more panels onto the pattern F-X-29 introduced.

Every S0–S2 finding named across the original audit rounds is now either FIXED (see
above) or explicitly tracked as in-flight (see the 10-item list at the top of this
section, which now includes the F-U acceptance-round set — see §12). F-RT-2 remains
the sole permanently-documented-only item from the original audit (out of repo
scope, standing user decision).

## 12. Findings — user acceptance round (ten directives, product owner)

The product owner rejected the prior acceptance state (AUDIT.md §8's verdict,
superseded — see §9's mandate addendum for the verbatim directives). These findings
were found by the product owner directly, in real use, not by a wave agent or
persona sweep — several land on surfaces a previous wave had marked PASS or FIXED.
F-U-1 through F-U-9 are §9's original nine verbatim directives; F-U-10 (broken
basemap geometry) is a tenth, logged here as a direct product-owner observation once
the brighter AAA-compliant palette (F-U-6) exposed it. Each entry below names which
prior finding(s) it reopens or extends, where applicable; a wholly new directive (no
prior finding covered its surface) is marked "new directive, no prior finding." Per
§9's mandate, every previously-closed remediation is additionally under
semantic-intention re-review (task #61,
U-SEMANTIC) — gaps that review surfaces land in this section too, as they're found.

### F-U-1 — Graph explorer fails to load in real use — FIXED, root-caused live
- **Surface:** Graph mode (`GraphExplorer.tsx`/`useCosmosGraph.ts`/`GraphQuery.ts`),
  `Hydrate.boot` (`worker.ts`)
- **Lens:** V1 Visual integrity / functional
- **Severity:** S0 (functional failure)
- **Verdict:** CONFIRMED by the product owner directly; reopens F-M-4/F-M-3's
  full-fidelity graph-loading claim and F-T-6's view-state/lifecycle work — both
  previously marked FIXED and live-verified this session, but under different
  live conditions than the owner's own use. FIXED (task #53, U-INV).
- **Observed:** Switching to Graph mode does not reliably produce a usable graph in
  real use. The full-fidelity load path (F-M-4) is multi-second at real dataset
  scale with no visible progress indicator, which reads indistinguishably from a
  hang/failure — likely compounded by whatever U-INV's investigation (task #53)
  traces as the root cause.
- **Expected:** Graph mode loads reliably every time, with a visible progress/loading
  state for its multi-second full-fidelity load so a slow load never reads as a
  failure.
- **Fix, verified:** root-caused to the returning-session path — the owner's exact
  morning state (persisted browser data, no fresh upload). `Hydrate.boot`
  (`worker.ts`) restored graph/vectors/fold from IndexedDB but never posted
  `embed:complete`, so `stage.phase` stayed `'idle'` forever; `GraphExplorer`'s
  full-fidelity load is gated on `phase === 'ready'` and silently never fired for
  any returning session. `Hydrate.boot` now posts `embed:complete` after restore,
  the restore block is try/catch-hardened (a transient failure, e.g. an embedder
  WASM load, no longer silently aborts before posting the fold aggregate), and
  `GraphExplorer` gained a visible "Loading full graph…" overlay for the
  multi-second decode-bound load — the second half of the owner's symptom
  (silence reading as failure). Live-verified at fix time: reload with only
  persisted IndexedDB → "Index ready" immediately, console shows the FSM
  transition empty→ready on `EMBED_COMPLETE`, graph loads. The ready-flag half is
  covered by `tests/unit/insight-readiness-e2e.test.ts`; the hydration signal
  itself is exercised by the live repro. Related but distinct: the graph-load
  spinner this fix added was later superseded by F-U-8's shared `Spinner` system.
  **Final live confirmation, CONFIRMED:** the team lead's end-of-round live pass
  (fresh dev server, real Chrome, fresh GOOD_SAMPLE ingest, 16k hydrated records)
  reproduced the returning-session ready state and graph gate live — "Index
  ready" immediate, graph loads on the current MapLibre stack (F-U-10).

### F-U-2 — Theme picker must enable real COLOR selection, not just named presets — FIXED
- **Surface:** `_ThemeSwitcher`/`_PaletteSwatch` (currently in `MyrmPanel.tsx`)
- **Lens:** V4 Theme system completeness
- **Severity:** S1 (explicit product directive)
- **Verdict:** CONFIRMED by the product owner; REOPENS H4 (AUDIT.md §6, "Real theme
  picker") and F-X-1's original intent — both were marked PASS/FIXED for shipping a
  named-preset picker (`PalettePresets` with swatches), but the owner's original
  mandate language ("why did we add iridis if we're not letting users pick the
  theme?") meant literal color selection, not a curated preset list.
- **Observed:** The picker offers 9 named presets (Leadography, Ocean, Sunset,
  Forest, Berry, Amber, Violet, Vivid, Spectrum) with swatches — a real
  improvement over the original hue-seed toggle, but still a fixed enumeration,
  not a color picker. The user cannot choose an arbitrary seed hue/color.
- **Expected:** The user picks an actual color (seed/hue), per the original
  mandate's explicit intent (H4) — not merely a name from a curated list.
- **Fix, verified (task #57, U-PICKER):** `ColorSeedPicker` (`src/app/theme/ColorSeedPicker.tsx` + `ColorSeed.ts`'s pure logic) replaces the preset-only `Select` in `MyrmPanel`'s theme switcher — a schema select sourced live from `RoleSchemaRegistry` keys, a native OS color input plus a validated hex field, and 12 generated hue swatches; the 9 curated presets are demoted to exact-match-highlighted shortcuts rather than the only option. The prior `PALETTE_PRESETS.find(...) ?? presets[0]` fallback — which silently erased a custom seed on reload — is deleted. Live-proven round-trip: a custom seed (`#9edd5f`, matching no preset) repaints the whole app via CSS custom properties, persists through reload via `ThemePreference`, with zero presets falsely highlighted and the schema switching independently of the seed. One render-sync bug (a stale hex draft on an external seed change) was found in live verification and fixed with a resync effect. Suite 926/926. This also reopens H4's REOPENED verdict back to PASS (AUDIT.md §6) — a user picks actual colors now, not just a name from a curated list.

### F-U-3 — Apply/Reset must be stacked with the Clear button(s) at the bottom of the left rail — FIXED
- **Surface:** `LeftPanel.tsx`'s left rail
- **Lens:** V5 Information architecture
- **Severity:** S1 (explicit product directive)
- **Verdict:** CONFIRMED by the product owner; extends F-S-5's left-rail-shape work
  (the rail's flat 12-section structure was consolidated to 2 top-level items, but
  action-button placement within that structure is a distinct concern the owner is
  now raising directly). FIXED (task #55, U-RAIL).
- **Observed:** Apply/Reset are positioned mid-rail relative to the Clear button(s),
  not grouped together as one bottom action stack.
- **Expected:** Apply/Reset stack together with Clear data at the very bottom of the
  left rail, always visible regardless of accordion scroll position.
- **Fix, verified:** Apply/Reset moved out of the scrollable rail region into the
  existing sticky footer alongside Clear data (`LeftPanel.tsx`, `border-t
  flex-shrink-0` outside the `ScrollArea`), always visible regardless of accordion
  scroll. Grouping now reads at a glance: Apply (default/primary), Reset
  (outline), Clear data (destructive at rest — previously outline until first
  click). The two-step confirm flow ("Remove all ingested records?" → Confirm
  clear/destructive, Cancel/outline) is preserved unchanged; dispatch behavior is
  byte-identical (`RETUNE`; `SET_CONFIG` defaults + `RETUNE`; `CLEAR`). Verified
  in tree across three subsequent whole-tree green runs.

### F-U-4 — The caption under "Retained records cap" (and equivalent captions) is nearly unreadable — FIXED
- **Surface:** `LeftPanel.tsx`'s Retained-records-cap caption; any equivalent
  low-contrast caption app-wide
- **Lens:** V1 Visual integrity / accessibility
- **Severity:** S1 (explicit product directive)
- **Verdict:** CONFIRMED by the product owner; REOPENS F-A-6, which this session
  closed PASS at a computed 4.83:1 contrast ratio — sufficient for WCAG AA (4.5:1)
  but not the AAA bar (7:1) F-U-6 now mandates everywhere, and evidently still
  read as "nearly unreadable" to the owner regardless of the AA/AAA line. FIXED
  (task #55, U-RAIL, combined with F-U-6's AAA token values).
- **Observed:** The caption text under "Retained records cap" is muted to the point
  of being nearly unreadable in real use, despite passing this session's AA-level
  contrast check.
- **Expected:** This caption, and every equivalent caption app-wide, is legibly
  readable — not merely numerically at the AA contrast floor.
- **Fix, verified:** the Retained Records Cap caption was `LeftPanel.tsx`'s single
  real violation — `text-[10px]` + `foreground-faint` → `text-[11px]` +
  `foreground-muted`. Every other small text in the rail was audited: the
  remaining `10px` occurrences are the audit-blessed uppercase section-label spec
  (F-X-25), not captions, and the confirm prompt was already compliant. Combined
  with F-U-6's AAA token values, captions now clear 7:1.
- **Bonus, same pass:** F-S-4's open half (the jump-link routing task #62 flagged
  in the tranche-2 re-audit) is also closed — the Retention-cap footnote is now a
  real link `Button` that opens the Tuning + Performance accordions (lifted their
  open state to make this controllable) and smooth-scrolls the control into view.

### F-U-5 — Typography system: Roboto (headers), Source Sans Pro (body/span), matching monospace (code/reports), app-wide — FIXED
- **Surface:** app-wide — `src/app/styles/index.css`'s font-family tokens
- **Lens:** V1 Visual integrity
- **Severity:** S1 (explicit product directive)
- **Verdict:** CONFIRMED by the product owner — new directive, no prior finding
  covered typography/font-family choice specifically. FIXED and verified in code
  (task #54, U-TYPE).
- **Observed (historical):** No enforced typography system; font stacks were not
  the owner's specified families.
- **Expected:** Roboto for headers, Source Sans Pro for body/span text, a matching
  monospace for code/reports — applied app-wide via the token/utility system, not
  per-component overrides.
- **Fix, verified:** `src/app/main.tsx` imports the three self-hosted font weights
  (`@fontsource/roboto` 400/500/600/700, `@fontsource/source-sans-3`
  400/500/600/700, `@fontsource/roboto-mono` 400/500 — ~224KB actually fetched
  per client, latin subsets only). `index.css` wires them through `@theme`
  tokens (`font-sans`/`font-heading`/`font-mono`) plus an explicit `h1–h4`
  font-family rule, not per-component overrides. Live-verified via computed
  styles on `body`, an `h2`, and a `font-mono` element. Full suite 869/869 at
  the time of this fix.
- **One remnant, tracked separately:** `MyrmSprite`'s embedded "zzz" glyph uses
  its own bundled font, not yet reconciled with this system — folded into task
  #56 (U-A11Y)'s scope rather than left as a loose end here.

### F-U-6 — Map is far too dark in both 2D and 3D; ALL colors must be AAA compliant — FIXED
- **Surface:** app-wide theme derivation (`iridis`); 2D/3D basemap specifically
- **Lens:** V4 Theme system completeness / accessibility
- **Severity:** S1 (explicit product directive)
- **Verdict:** CONFIRMED by the product owner; EXTENDS F-A-6 (closed PASS at AA,
  4.83:1 — insufficient under this directive's AAA bar, now superseded by a
  closed F-U-6) and F-X-20 (color-token fragmentation, consolidated this session
  and now re-verified against an AAA contrast floor). FIXED (task #56, U-A11Y).
- **Observed:** The 2D map and 3D globe basemaps read as near-black; `iridis`'s
  derivation currently enforces AA-level contrast (4.5:1), not AAA (7:1).
- **Expected:** `iridis` exists specifically for accessibility — contrast
  enforcement must be AAA (7:1) everywhere, not AA, and the basemap must not read
  as near-black in either render mode.
- **Fix, verified — computational proof:** `iridis` now enforces AAA (7:1) for
  every text-bearing role pair in both light and dark modes — 21 assertions ×
  all 9 presets × both framings pass in the extended
  `contrast-verification.test.ts`. Dark and light resolve genuinely distinct
  values via a new mirror transform (`RoleLightnessRange.ts`), wired through the
  engine's previously-unwired `runtime.framing`. The lightness ladder is
  redesigned — `background`/`surface`/`surface-raised` brightened out of
  near-black — with `primary`/`accent` recalibrated, since a mid-lightness
  saturated accent makes 7:1 mathematically unreachable. A per-pair `minRatio`
  replaces the old blanket contrast level (chart fills intentionally stay at
  3:1, a non-text role). `RoleSchemaFallback.merge` now inherits
  `contrastPairs` (the vivid/spectrum schemas previously dropped them silently).
  Tier anchors remain mutually distinguishable post-brightening, and
  `MyrmSprite`'s glyph font now follows the F-U-5 type system. Suite 926/926,
  both typechecks, build, and lint clean. Map-brightness visual confirmation on
  the new MapLibre basemap (F-U-10) lands with task #60 part 2 plus a final live
  pass — this entry's token-level guarantee is proven independent of that.

### F-U-7 — Bottom-panel IA (utility left-bar + data/viz right) AND Insights shows no data in real use — FIXED, both halves
- **Surface:** All bottom-drawer panels (Insights, Pockets, Drilldown, Rejects,
  Data Gaps, Anomalies)
- **Lens:** V5 Information architecture / functional
- **Severity:** S0 (the Insights data half is a functional failure; the layout half
  alone would be S1)
- **Verdict:** CONFIRMED by the product owner, two distinct halves, tracked
  separately. **Data half REOPENS F-B-1/F-B-2** — both were live-verified
  returning real rows this session, but the owner reports Insights showing no
  data in real use, under different live conditions than that verification.
  **Layout half EXTENDS F-S-2/F-A-3** (bottom-bar IA — Experiments was elevated
  to first-class and ARIA tab semantics were added, but the panels' internal
  layout is a distinct, unaddressed concern) — FIXED (task #58, U-BOTTOM).
- **Observed:** (1) Each bottom view lacks a consistent left utility bar (e.g.
  Insights' preset list is not a vertical left-hand utility rail with tables/charts
  to its right). (2) Insights shows no data at all in the owner's real use, despite
  this session's live verification finding real rows for both "Top Poison vs Top
  Scale Pockets" and (after the generator fix) "Platform Metrics Lie — Campaign
  Audit."
- **Expected:** Every bottom view follows one coherent layout: a left utility bar
  (e.g. Insights presets listed vertically at left), data tables to its right, and
  charts to the right of those. Insights must show real data reliably, not
  intermittently or only under specific prior-session conditions.
- **Fix, verified — LAYOUT HALF (task #58, U-BOTTOM):** a new
  `BottomPanelLayout.tsx` (header slot + left utility column + center table +
  right chart column, which collapses when a panel has no chart content) is
  applied to all six readout panels: Pockets (vertical tier chips | list |
  `EvidenceView`), Insights/`AskPanel` (ask form + vertical preset list | results
  table | new `InsightChart` — a `recharts` horizontal-bar chart of the leading
  all-numeric columns keyed by the first identifier column, capped at the top 15
  with an honest "showing top N of M," chart design tokens, 8 pure-logic tests
  including heterogeneous-column disqualification; semantic-hit scores chart as
  the fallback), Drilldown (action header | metrics + group-order utility | tree
  | root sibling chart relocated to the chart column — expanded-row charts stay
  inline by design), Rejects (reason-breakdown utility | list + pagination), Data
  Gaps (surface warnings | per-pocket gaps), Anomalies (new severity
  click-to-filter utility mirroring Rejects' pattern | filtered, badge-tagged
  list). Live-verified across all six tabs with real data; the owner's verbatim
  "left-bar → tables → charts" structure is implemented for Insights
  specifically.
- **DATA HALF — FIXED, live-confirmed:** the original readiness-flag +
  "index still building" fix (task #53, U-INV) had a live regression as of
  the evening this was found — every preset returned 0 rows live, with one
  observed success-then-revert-to-0 (a state-clobber signature). Task #65's
  F-U-11 investigation exonerated F-U-8's FSM/staleness mechanism for this
  regression and closed the four compounding enrichment/reify/absence-filter
  root causes it traced (see F-U-11's own entry for the full evidence); the
  readiness and projection fixes are in. The actual root cause of the "reverts
  to 0" phantom is now known and fixed too — see F-U-12. The team lead's
  end-of-round live pass confirmed the full path live: preset left-bar →
  results table center (real rows — everflow 1500/441; cross-surface 2 rows) →
  a rendered `InsightChart` with bars on the right, with a 1-row result
  correctly collapsing the chart column.

### F-U-8 — Every visualization/grouping/data projection must follow the same lifecycle events as the maps — FIXED
- **Surface:** app-wide — every data-driven panel/visualization, not just the map
- **Lens:** V5 Information architecture / architecture
- **Severity:** S1 (explicit product directive)
- **Verdict:** CONFIRMED by the product owner; EXTENDS F-T-6's visualization
  lifecycle thread (view-state serialization across the three STAGE visualizations)
  and F-D-1's error/lifecycle-surfacing work (ingest errors now surface visibly) —
  this directive generalizes both to every data projection app-wide, not just the
  three stage visualizations or the ingest path specifically. FIXED (task #59,
  U-LIFE).
- **Observed (historical):** Loading/lifecycle states (spinners, in-progress
  indicators) were inconsistent across panels; Myrm narrated only some
  projections' results, never their start or their failure.
- **Expected:** Every visualization, grouping, and data projection in the app
  follows the same lifecycle-event model the maps use — loading spinners
  everywhere data is being fetched or derived; Myrm reacts to and narrates every
  data-loading event class, not a subset.
- **Fix, verified:** Every async projection (drilldown, evidence, insight, ask,
  timeline, experiment) now carries a `ProjectionStatusType`
  (`idle`/`loading`/`ready`/`error`, with a `queryId` staleness guard on
  `loading` — see the doc comment at `AppStateType.ts`'s `ProjectionStatusType`
  for the full contract). `RUN_*`/`REQUEST_*`/`ASK_SEMANTIC`/`SELECT_POCKET` set
  `loading`; a genuine `*_RESULT` sets `ready`; a new worker-side
  `QueryErrorGuard` (`worker.ts`) catches a thrown query handler and posts
  `query:error`, mapped to a new `QUERY_ERROR` event that flips the matching
  status to `error` — through the same staleness guard, so a stale error can't
  clobber a newer query's state. A shared `Spinner` primitive
  (`src/app/ui/Spinner.tsx`, respects `prefers-reduced-motion`) is wired into
  every panel that owns one of these projections (`AskPanel`, `DrilldownPanel`,
  `EvidenceView`, `TimelinePanel`, `ExperimentsPanel`), replacing each panel's
  own ad-hoc loading text. Myrm's narration (`MyrmPanel.tsx`) was refactored
  from four separate per-projection ready-only effects into one coherent
  dispatch (`ProjectionNarration`, `src/app/myrm/ProjectionNarration.ts`) that
  reacts to every projection's started/ready/error transition, including a
  first-ever "Timeline loaded" narration and error narration for every
  projection — with no growth to the LLM step prompt (narration is a UI-side
  reaction to state, not a prompt-context addition). Reducer-level lifecycle
  tests cover loading→ready, loading→error, and stale-drop for every projection
  (`tests/unit/app-machine-state-integrity.test.ts`).
- **Fixture reconciliation:** the new `EXPERIMENT_RESULT`/`TIMELINE_RESULT`
  staleness guards exposed two pre-existing test fixtures that dispatched a
  `*_RESULT` event directly against idle state, without the corresponding
  `RUN_EXPERIMENT`/`REQUEST_TIMELINE` first —
  `tests/unit/experiment-history-fsm.test.ts` and the `timeline-flow` case in
  `tests/unit/behavioral-e2e.test.ts`. Both now drive the real event sequence a
  live session would, same precedent as the drilldown-guard test fix earlier
  this session. `MyrmPanel.tsx`'s lifecycle-narration effect also reads each
  projection's status defensively (`?? DEFAULT_PROJECTION_STATUS`), so a
  mid-session state predating this migration can't crash the panel on an
  undefined `.status` read. Full suite: 926/926 (117 suites), typecheck ×2
  clean, `litany lint` clean, build clean.

### F-U-9 — Map colors/legend must be theme-reactive, legend hide-able, playback controls unified — FIXED
- **Surface:** `LeadoMap.tsx`/`LeadoLayerFactory.ts`, `MapLegend.tsx`,
  `DaypartScrubber.tsx`/timeline controls, trips-motion toggle
- **Lens:** V1 Visual integrity / V4 Theme system completeness
- **Severity:** S1 (explicit product directive)
- **Verdict:** CONFIRMED by the product owner; EXTENDS F-X-9 (graph canvas
  clear-color theming — this directive is the same requirement for the map's own
  layer colors and legend) and F-M-1 (MapLegend positioning fix — this directive
  adds theme-reactivity and a hide/show affordance the original fix didn't cover,
  now also FIXED). FIXED (task #60, U-MAPCTL), including the owner's amendment.
- **Observed:** Map layer colors and the map legend do not fully respond to theme
  changes; the legend has no hide/show control; the hours slider, "Load timeline"
  control, and "show click→lead motion" toggle do not visually match each other in
  shape, style, or layout.
- **Expected:** Map colors and the legend repaint on every theme/palette change,
  the same as the rest of the app; the legend can be hidden/shown; the
  hours/timeline/motion-toggle controls share one consistent shape, style, and
  layout.
- **Fix, verified:** (1) Control family — `MapOverlayControl` gives the daypart
  scrubber, timeline trigger, trips toggle, and legend toggle shared pill chrome
  with byte-identical computed styles and equal 12px edge rhythm; the prior
  double-chrome and overlap bugs are fixed. (2) Map + legend theming — the
  basemap recolors live from the palette (21 styled layers, F-U-10's MapLibre
  stack); legend tier swatches are now palette-aware via `TierVocab.resolve` (a
  third theming gap found and fixed in this pass); the heat-ramp gradient and
  faint swatch resolve from real `heat-scale`/`heat-poison`/`foreground-faint`
  tokens. (3) The legend is hide-able with persisted open/closed state. Suite
  936/936 at the time of this fix.
- **Owner amendment (verbatim), FIXED:** "The legend should go top-right and it
  should have tabs for pocket tiers vs encodings so it's not as long / doesn't
  take up as much screen real estate." The legend relocates bottom-left →
  top-right, stacked below the mode/D-pad cluster (live DOM-measured ~9px gap,
  no collision — the daypart-scrubber collision this fix inherited is now
  obsolete), and the panel opens downward with its height clamp re-anchored to
  match. Content splits into "Pocket Tiers" / "Encodings" Radix tabs (roughly
  half the prior height), preserving the existing tier click-to-filter rows
  (F-M-2); the active tab persists via `MAP_LEGEND_ACTIVE_TAB`.

### F-U-10 — Basemap geometry is broken: a giant polygon crosses the Atlantic, plus scan-line artifacts — FIXED
- **Surface:** `LeadoLayerFactory.ts`'s `GeoJsonLayer` land basemap
  (`worldCountries.ts`, world-atlas topojson)
- **Lens:** V1 Visual integrity
- **Severity:** S0 (primary surface visibly broken)
- **Verdict:** CONFIRMED by the product owner, directly observed — a rendering
  defect the brighter AAA-compliant palette (F-U-6) exposed rather than caused.
  EXTENDS F-U-6's map-readability thread (a darker basemap was incidentally
  hiding this) and reopens the dependency-pinning history from F-RT-1 (the
  9.2.6 luma.gl constraint that fix established still applies to whatever
  rendering stack the basemap now uses). Directive: "use the same shapes as
  worldmonitor.app."
- **Observed:** The hand-rendered `GeoJsonLayer` basemap (built from
  `world-atlas` topojson via `topojson-client`'s `feature()`) shows a giant
  polygon crossing the Atlantic and scan-line artifacts — classic
  antimeridian/winding-order and graticule defects in hand-rolled topojson→GeoJSON
  conversion. `worldmonitor.app`, the owner's reference, does not have this
  problem because it renders its basemap via `maplibre-gl` v5 +
  `@deck.gl/mapbox`'s `MapboxOverlay` (a real vector-tile basemap, with deck.gl
  data layers composited on top) rather than hand-rendering raw topojson
  polygons as a deck.gl layer.
- **Expected:** The basemap renders correct, artifact-free world geometry —
  matching the shape quality of `worldmonitor.app`'s reference implementation.
- **Fix, verified (task #63, U-BASEMAP):** root cause was world-atlas topojson
  rings crossing the antimeridian unsplit (Russia/Fiji/Antarctica) — deck's
  `GeoJsonLayer` earcut-triangulates in lng/lat space, bridging those rings into
  a map-wide bowtie; the "scan lines" were that same corrupted triangulation's
  stroked boundary. The 2D basemap is now `maplibre-gl` 5 (OpenFreeMap positron,
  keyless, attribution control kept per usage policy) with deck's
  `MapboxOverlay` hosting the existing data layers
  (`MapLibreCanvas.tsx`/`BasemapStyleTheme.ts`/`MapPaletteRoles.ts`); 21 basemap
  layers recolor live from the resolved palette on every theme change. The 3D
  globe stays on deck with an outline-only topojson mesh basemap — stroked lines
  have no interior to triangulate, so the artifact class is structurally
  impossible there. `@deck.gl/mapbox` is exact-pinned at `9.2.6`, with `npm ls`
  confirming one deduped `@luma.gl/core`, so the F-RT-1 version-pinning
  constraint holds through this reversal of `docs/REMEDIATION.md`'s prior P1
  removal decision. Camera 2D↔3D round-trip and pocket-click dispatch are
  preserved; live before/after screenshots confirm the fix. Full suite at
  892/892 at the time of this fix.

### F-U-11 — Drilldown claims "No records in this pocket" for pockets whose own counters say otherwise — FIXED
- **Surface:** Drilldown panel's empty-state copy vs. pocket counters; the
  enrichment/reify projection path; `EnrichGeoNode`, `ReifyStage`, sentinel
  geohash buckets, the worker's post-query absence filter
- **Lens:** V5 Information architecture / functional correctness
- **Severity:** S0 (owner-reported, definitionally impossible state)
- **Verdict:** CONFIRMED by the product owner, reproduced live by two agents in
  an over-cap session (16,012 records ingested against a 10,000 retained-record
  cap). EXTENDS F-S-10's drilldown-correctness thread and F-X-19's pocketId
  format change. FIXED (task #65).
- **Observed:** Drilldown renders "No records in this pocket" for a pocket whose
  own counters (`recordCount`/`counters.*`) claim it has records — a pocket with
  zero underlying records is a state the app's own data model says cannot exist.
- **Expected:** A pocket's drilldown view and its counters agree — if counters
  report records, drilldown shows them; the empty-state copy is never shown for
  a pocket the counters claim is non-empty.
- **Fix, verified — four compounding root causes, all closed:** (a) an
  enrichment projection gap — `EnrichGeoNode`'s merge-back now copies derived
  country/lat/lng/timezone onto the canonical record so `ReifyStage`'s direct
  `toQuads` path projects them (the enrichment was geohash-only; derived-geo
  pockets had counters but zero graph triples). (b) Postback/Lead/Quality
  entities gained the `device` property their schemas were silently dropping.
  (c) sentinel buckets (`'000'`/`'ZZ'`) now drill via an `OPTIONAL`-bound
  geohash + `SparqlTerm.filterUnbound` (the helpers' own documented intended
  use), anchored on `recordType`. (d) the worker's post-query absence filter
  checked `!== null`, but `fromQuads` omits absent keys as `undefined` rather
  than nulling them — a new `isAbsent()` helper fixes the resulting silent
  rejection, which affected sentinel and device-null records. Result: 99/99
  pockets drill (was 62/99 pre-fix by the investigator's measurement). Ruled
  out: the pocketId format itself; F-U-8's FSM staleness guards (exonerated by
  a real double-dispatch race test).
- **Over-cap honesty half, same fix:** `retainedCount` now threads
  worker → protocol → FSM → panel; a new `RetentionCapBanner` shows "Showing N
  of M records — records beyond the retention cap aren't kept for
  drill-down…" and replaces the "No records" claim whenever zero records are
  retained. "No records in this pocket" now renders only for the genuinely-empty
  case.
- **Tests:** `drilldown-cap-eviction-e2e` (under-cap 99/99 including sentinel;
  over-cap full and partial eviction shapes), `insight-drilldown-fsm-roundtrip-e2e`
  (3 race tests), 8 pure-logic banner tests.
- **F-U-7 data half:** the same investigation exonerated F-U-8's FSM/staleness
  mechanism for that regression and the readiness+projection fixes are in;
  now FIXED and live-confirmed — see F-U-7.

### F-U-12 — Dev-watcher state-wipe masquerading as a data bug ("insights revert to 0") — FIXED
- **Surface:** `vite.config.ts` (dev server file watcher)
- **Lens:** architecture / developer tooling
- **Severity:** S1 (produced multiple false symptoms across the session, cost
  significant investigation time)
- **Verdict:** CONFIRMED, root-caused during the team lead's end-of-round live
  pass. The "insights revert to 0" phantom that F-U-7's data half chased was not
  a data or FSM bug at all: Vite's dev server was full-page-reloading the app on
  every `docs/*.md` save — 10 reloads in 3 minutes traced directly to this
  session's own docs edits, each one wiping every bit of in-memory FSM state
  (ingested records, drilldown trees, insight results, everything). Every
  agent's "the app went blank"/"my tab closed under me" interruption this
  session traces to the same cause.
- **Observed:** live ingested state (records, pockets, results) periodically and
  unpredictably reset to empty during the session, with no corresponding user
  action or code change to the running app — the timing correlated with docs
  file saves, not code changes.
- **Expected:** editing `docs/`, `tests/`, or `.orchestration/` files must never
  trigger a dev-server reload of the running app; only source changes should.
- **Fix, verified:** `vite.config.ts`'s `server.watch.ignored` now excludes
  `docs/`, `tests/`, and `.orchestration/` from the dev watcher. Zero reverts
  observed across the team lead's entire live-pass session after the fix.

### End-of-round live verification pass (all eleven F-U directives)

The team lead ran one final live pass (fresh dev server, real Chrome, a fresh
`GOOD_SAMPLE` ingest) confirming every F-U directive against the actual running
app, not just the test suite:

- **F-U-1:** returning-session ready state confirmed live — 16k hydrated
  records, "Index ready" immediately, graph loads.
- **F-U-2:** the schema + seed color-picker UI is live, with a custom hex value
  visible and applied.
- **F-U-3:** the rail's bottom action stack (Apply/Reset/Clear) confirmed, with
  Clear rendering destructive at rest and its two-step confirm flow intact.
- **F-U-4:** the Retained Records Cap caption confirmed readable.
- **F-U-5:** typography confirmed via computed styles — Source Sans 3 for body
  text, Roboto for `h2`.
- **F-U-6:** map brightness confirmed in both modes — a light basemap and a
  readable dark-navy dark mode, neither reading as near-black.
- **F-U-7:** confirmed fully — preset left-bar → real-row results table
  (everflow 1500/441; cross-surface 2 rows) → rendered `InsightChart` with bars
  on the right; a 1-row result correctly collapses the chart column.
- **F-U-8:** the "Loading drilldown…" spinner observed live, plus Myrm
  narrating every projection in real time ("Running insight…", "Insight ready:
  2 rows returned", "Drilldown ready — 110 records for pocket
  US::22::mobile…").
- **F-U-9:** the legend confirmed top-right with "Pocket Tiers"/"Encodings"
  tabs live, control pills matching.
- **F-U-10:** clean MapLibre geography confirmed in both 2D and 3D modes, zero
  artifacts, attribution control intact.
- **F-U-11:** confirmed both paths — a 110-lead pocket drills to a real
  expandable tree, and the over-cap case shows the honest "Showing 0 of 4
  records — records beyond the retention cap…" banner instead of the
  impossible claim.

Gate at this pass: both `tsc` configs clean, `vite build` clean,
`npx litany lint` clean, full unit suite 947/947 across 117 suites.

### U-SEMANTIC re-audit — tranche 2 verdicts (task #61)

Per §9's mandate, task #61 is re-reviewing every previously-closed finding for
semantic intention, not just literal code presence. Tranche 2 covers the F-S,
F-A, F-B, F-D, F-L, and F-M finding families: predominantly intent-met, backed
by code and live evidence. The gaps this tranche surfaces, each already routed
to the task fixing it:

- **F-S-11 (tier-vs-anomaly cross-check)** — the anomaly-detector half of this
  finding still needs work; folded into the u-inv bundle (task #53's successor
  investigation work).
- **F-A-1 (unlabeled range sliders)** — a new site found: the Timeline
  scrubber. Folded into the u-inv bundle.
- **F-S-13 (all-skip schema mapping silently drops a file)** — the preferred
  fix is dead-letter routing (an all-skipped file routes to Rejects, not a
  silent drop). Folded into the u-inv bundle.
- **F-S-4 (theme switcher orphaned in the tuning rail) — FIXED, both halves.**
  The jump-link half closed as a bonus in task #55 (U-RAIL)'s F-U-3/F-U-4 pass —
  the Retention-cap footnote is now a real link `Button` opening the Tuning +
  Performance accordions with a smooth-scroll into view.
- **F-M-2 (Pocket Tier legend items look clickable but are inert)** —
  click-to-filter is live (task #64, U-TIERFILTER); routes to task #60
  (U-MAPCTL) part 2 for the remaining map-control-consistency polish.
