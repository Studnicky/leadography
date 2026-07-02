# Leadography — Design & Information-Architecture Audit Charter

> The plan of record for a **design, styling, component-quality, and information-
> architecture** audit of Leadography. This supersedes the prior functional/
> comprehension audit (that work is closed — see git history and
> [AUDIT-FINDINGS.md](./AUDIT-FINDINGS.md)'s prior log if needed via `git log -- docs/AUDIT-FINDINGS.md`).
> This document defines **what is tested, against which criteria, and how**.
> Findings are appended to [AUDIT-FINDINGS.md](./AUDIT-FINDINGS.md) as the audit
> runs — this file is the charter; that file is the log.

## 0. Mandate (verbatim scope from the user)

Audit **all UI components** for:

1. **Styling, shape, readability.** Every component must have a background —
   nothing renders see-through/unstyled against the map or canvas beneath it.
   Call out specific bad actors by name; the **MultiSelect** component is
   already known-bad and must be fixed.
2. **Adherence to framework tools.** Every control should be built from the
   established component library (shadcn/ui primitives on Tailwind v4 tokens),
   not raw/ad-hoc HTML or one-off inline styling.
3. **The missing color theme picker.** The `iridis` theme engine exists in this
   codebase — find out why users can't actually pick a theme/palette with it,
   and fix that gap. (A prior pass added a dark/light + palette-seed control;
   verify it's real, complete, and discoverable, not just a stub.)
4. **Information architecture — where things are oriented, what groupings they
   are in.**
   - Demo/mock data generation is poor UX today — re-examine its placement,
     flow, and framing.
   - **Experiments should be a first-class area, not a sub-tab buried in the
     bottom drawer alongside six other equal-weight tabs.** Reassess the whole
     bottom-tab grouping for what deserves top billing vs. what's secondary.
   - Review every other grouping/placement decision with the same lens: does
     the structure match how a user would actually reach for this?
5. **Jargon.** Continue eliminating industry jargon that a person outside
   affiliate/media-buying would not understand. Treat this as ongoing, not a
   closed checklist — re-verify no regressions and catch what the prior pass
   missed.

## 1. How to run

| Step | Command / action |
| --- | --- |
| Dev server | `npm run dev` → Vite. Served at `http://localhost:5173/` (first free port). |
| Production parity | `npm run build` then `npm run preview`. |
| Typecheck (both) | `npm run typecheck` **and** `npm run typecheck:app` — both required; the node config excludes `src/app`. |
| Unit tests | `npm test`. |
| Lint | `npx litany lint`. |
| Driving the UI | Chrome automation (`mcp__claude-in-chrome__*`): navigate to the dev URL, drive controls, inspect computed styles via `javascript_tool` (e.g. `getComputedStyle(el).backgroundColor`), screenshot to verify visual layout/shape/contrast. |
| Sample data | Use the in-app **Demo Data** generator (left rail) — select platforms, set rows, **Gen & Ingest**. No external files needed. |

## 2. Audit criteria

| # | Lens | Question | Anchors to |
| --- | --- | --- | --- |
| V1 | **Visual integrity** | Does the component have a deliberate background (opaque surface token, not transparent-by-omission)? Is its shape (radius, padding, sizing) consistent with sibling components? Is text/contrast readable against its background in both light and dark mode? | Mandate §0.1 |
| V2 | **Framework adherence** | Is the control built from `src/app/ui/*` (shadcn primitives) and Tailwind design tokens (`var(--...)`), or is it raw HTML / inline-styled / a one-off? | Mandate §0.2 |
| V3 | **Component-specific quality** | For components already flagged as bad (MultiSelect) or discovered bad during the run: does it meet the same visual/interaction bar as the rest of the design system? | Mandate §0.1 |
| V4 | **Theme system completeness** | Can a user actually choose a color theme/palette via `iridis`, see it apply live, and does the choice persist? Is the control discoverable (not buried), and does the whole app repaint consistently (map, panels, Myrm, popovers)? | Mandate §0.3 |
| V5 | **Information architecture** | Is this feature's placement/grouping proportionate to its importance? Would a user looking for this land here first? Does the grouping tell a coherent story (ingest → tune → explore → act), or is it arbitrary? | Mandate §0.4 |
| V6 | **Jargon** | Is every domain term on a primary surface defined inline, on hover, or via Myrm? (Carried from the prior audit's R7 — re-verify, don't assume closed.) | Mandate §0.5 |

### Scoring per lens

`PASS` · `WARN` (works but rough/inconsistent — remediate) · `FAIL` (broken,
missing, or actively confusing). A `WARN` or `FAIL` on **any** lens produces a
finding.

### Finding severity

| Severity | Definition |
| --- | --- |
| **S0 Blocker** | Component is functionally unusable or unreadable (e.g. invisible text, non-functional theme picker). |
| **S1 High** | A primary surface looks broken/unstyled, or a major IA grouping actively misleads users (e.g. Experiments hidden as a sub-tab). |
| **S2 Medium** | Inconsistent styling vs. the rest of the system; awkward but not broken placement; jargon on a secondary surface. |
| **S3 Low** | Polish nits — spacing, minor shape inconsistency, redundant labels. |

## 3. Hard requirements

- **H1 — Every visible control/panel has a background.** No surface renders
  see-through against the map/canvas or a sibling panel unless that
  transparency is a deliberate design choice (document which, if any).
- **H2 — Framework-only controls.** No raw unstyled native `<select>`,
  `<input>`, `<button>` etc. on a primary surface where a shadcn/ui primitive
  exists for it. Grep for deviations, not just visual spot-checks.
- **H3 — MultiSelect meets the bar.** Redesign/rebuild until it matches the
  rest of the design system (background, shape, open/close behavior,
  keyboard access).
- **H4 — Real theme picker.** A user-facing control lets a user choose among
  `iridis` palettes (not just a dark/light toggle) and see/keep the choice.
- **H5 — Experiments is first-class.** Not a seventh equal-weight sub-tab in
  the bottom drawer. Re-architect its placement to reflect its importance as a
  primary action, not a secondary readout.
- **H6 — Demo/mock generation UX is redesigned.** Identify what's poor about
  it today (flow, framing, discoverability, grouping with unrelated controls)
  and fix it — not just relabel it.
- **H7 — No unexplained jargon** on any primary surface (carried from the
  prior audit's R7; re-verify).

## 4. Scope — surfaces in play

Every control surface enumerated by the prior audit still exists in the code
(`L-*` left rail, `M-*` map, `B-*` bottom tabs, `Y-*` Myrm assistant — see git
history on `docs/AUDIT-FINDINGS.md` for the prior ID scheme if a stable
reference is useful) — this audit re-examines every one of them under the V1–V6
lenses above, plus the app shell/layout itself (panel boundaries, the overall
left-rail/map/bottom-drawer/Myrm-panel composition) as a first-class subject,
since **H5/H6 are about the shape of the layout, not a single control**.

New surfaces this audit must name explicitly:
- The theme/palette picker control itself (currently in the LeftPanel footer).
- Every `MultiSelect` instance (platform picker, target-countries picker, and
  any others).
- The bottom-tab bar as a whole (composition, ordering, and whether flat
  tab-equality is the right model at all).
- The Demo Data / generator panel as a whole (not just its individual knobs).

## 5. Audit execution model

Same pipeline shape as before: drive & observe → verify → synthesize.

- **Wave 1 — drive & observe.** Agents inspect disjoint areas (visual/
  framework-adherence sweep; MultiSelect + theme-picker deep dive;
  information-architecture review of layout + Experiments + demo-gen; jargon
  re-sweep) and **append** findings to [AUDIT-FINDINGS.md](./AUDIT-FINDINGS.md)
  using the schema in that file's §1.
- **Wave 2 — verify.** Re-drive/re-inspect each S0/S1 finding before marking
  CONFIRMED.
- **Wave 3 — synthesize.** Rank by severity × user-impact; produce the
  remediation backlog at the top of the findings file.

The dev server must be running (`npm run dev`) before any live-UI inspection.
Prefer `javascript_tool` computed-style inspection over screenshot-guessing for
V1 (backgrounds/shape); use screenshots to confirm layout/IA judgment calls.

## 6. Definition of done

- Every surface named in §4 has a recorded verdict in
  [AUDIT-FINDINGS.md](./AUDIT-FINDINGS.md).
- Every WARN/FAIL has a finding with severity and a remediation note.
- H1–H7 each have an explicit pass/fail with evidence.
- The remediation backlog is ranked and ready to dispatch.

### H1–H7 verdicts

| # | Requirement | Verdict | Evidence |
| --- | --- | --- | --- |
| H1 | Every visible control/panel has a background | **PASS** | `MultiSelect`'s trigger (the one component named explicitly bad in §0) renders a real opaque `<button>` matching `SelectTrigger`'s styling (F-X-3, fixed); no open finding reports a see-through surface. |
| H2 | Framework-only controls | **PASS** | F-X-5 (raw `<button>`, 25 sites), F-X-6 (raw `<select>`), F-X-7 (raw `<input>`) are all FIXED — zero raw `<select>` remain anywhere in `src/app`; the sole accepted exception is `<input type=range>` sliders, a documented design decision, not a violation. |
| H3 | MultiSelect meets the bar | **PASS** | Transparent-trigger/truncated-summary (F-X-3/F-X-4) and the reflow/mis-hit interaction bug (F-X-26) are both FIXED — `MultiSelect.tsx` renders its summary via a stable `data-slot` element that no longer reflows the option list on first selection. |
| H4 | Real theme picker | **PASS** | Named `PalettePresets` with swatches persist across reload (F-X-1/F-X-2); `vividRoleSchema` (8-hue) and `spectrumRoleSchema` (12-hue) give real per-role hue-taxonomy choice, not one hue family reseeded (F-X-39); Myrm's ambient sprite repaints with every palette change (F-X-38). Reopened by F-U-2 (AUDIT-FINDINGS §12) — the product owner's acceptance review found a curated preset list did not satisfy H4's original intent. **F-U-2 is now FIXED** (task #57): `ColorSeedPicker` gives the user real color/seed selection — a schema select, native OS color input, validated hex field, and 12 generated hue swatches — with the curated presets demoted to shortcuts, satisfying H4's original intent. |
| H5 | Experiments is first-class | **PASS** | `BottomTabBar.tsx` deliberately excludes Experiments from the flat tab group, elevating it to its own action (F-S-2 core IA, FIXED). Follow-on deep-link CTAs from other panels into Experiments (F-S-2 step 2) are also confirmed in code (`ExperimentsPanel.tsx`/`BottomTabBar.tsx`). |
| H6 | Demo/mock generation UX redesigned | **PASS** | F-S-1 FIXED — Demo Data's placement, flow, and framing were redesigned per the finding's confirmed root cause. |
| H7 | No unexplained jargon | **PASS** | F-X-11's 7 named residuals (raw signal keys, bare capability names, unwrapped Glossary terms, etc.) are all FIXED via `TermHint`/`Glossary`/`Humanize.label`. Per the mandate's own framing, jargon vigilance is ongoing rather than a one-time checklist — re-verify on future surfaces as they're added.

### Reopened findings (acceptance round, not new H-rows)

The nine acceptance-round directives (§9, findings F-U-1 through F-U-9 in
AUDIT-FINDINGS §12) reopen several findings this table's evidence cites as closed,
beyond H4 above:

- **F-A-6** (text contrast, closed PASS at a computed 4.83:1 — sufficient for WCAG
  AA) is **REOPENED** by F-U-4 (a specific caption) and F-U-6 (contrast
  everywhere) — the acceptance round's bar is AAA (7:1), not AA. Owned by tasks
  #55/#56.
- **F-M-1** (MapLegend off-screen-collision fix) is **REOPENED** by F-U-9 — the
  original fix addressed positioning only; the legend now also needs
  theme-reactive colors and a hide/show affordance. Owned by task #60.
- **F-X-9** (graph canvas clear-color theming) is **EXTENDED** by F-U-9 to the
  map's own layer colors and legend, not just the graph canvas. Owned by task #60.

## 7. Mandate addendum — seven directives issued mid-session (verbatim scope additions)

Layered on top of §0's original mandate, not a replacement for it. Logged as findings
F-X-38 through F-X-40, F-M-4, F-Y-12, F-Y-13, F-T-6 in
[AUDIT-FINDINGS.md](./AUDIT-FINDINGS.md) §10, ranked at the top of §11's backlog.

1. **Myrm must be CSS-themeable.** The Myrm surface (including its ambient sprite) must
   repaint on every theme/palette change, the same as the rest of the app.
2. **Theme richness.** Palette selection must offer real 4/8/12-color taxonomies built
   on iridis's actual per-role hue-family/fallback capability — no palette may read as
   monochrome.
3. **Drilldown needs real charts.** Meaningful graphs/charts, not just tables, for
   Drilldown specifically.
4. **Graph explorer must expose individual data points at full fidelity** — every
   individual data point, not just aggregate pockets, with no LOD reduction or
   artificial node/depth cap used as a performance crutch. If full-fidelity rendering
   is slow at real dataset scale, the fix is rendering engineering, not truncating what
   the user can see.
5. **MyrmPrompts must be composable class methods.** Prompts are built from small
   primitives composing upward into specific outputs, expressed as class methods on a
   domain module with named-variable template interpolation; the system prompt itself
   needs to be materially stronger.
6. **Myrm must compose SPARQL and drive the Drilldown interface.** Real capabilities to
   query the graph via constructed SPARQL and the indexed embeddings via semantic
   search, used both to answer data questions directly and to author targeted
   `DrillDownConfig`s that open dynamic graphs/charts scoped to the user's question.
7. **The three stage visualizations (2D map, 3D globe, graph) must be proper
   lifecycle-managed elements** — dismissible/removable for real performance and
   garbage collection — and must serialize their rendering state (camera position,
   graph expansion/selection) where required so swapping between them does not force a
   full re-render/re-fetch from scratch. Underlying pocket/record data is already
   in-memory; the requirement is view/camera/expansion-state continuity across mode
   switches. That cached state must be invalidated whenever data is loaded or removed —
   a cached camera position or graph expansion must never silently outlive the data it
   was framed around.

## 9. Mandate addendum — user acceptance round (nine directives, verbatim scope additions)

The product owner's acceptance review REJECTED the prior verdict. These nine directives
are additive to everything above; additionally, **every previously-closed remediation
must be revisited from a semantic-intention standpoint** — did the fix satisfy what the
finding MEANT, not merely its cheapest literal reading. Logged as findings F-U-1
through F-U-9 in [AUDIT-FINDINGS.md](./AUDIT-FINDINGS.md) §12.

1. **F-U-1 — the graph explorer fails to load in real use.** Functional failure; must load
   reliably, with visible progress for its multi-second full-fidelity load.
2. **F-U-2 — the theme picker must enable COLOR selection.** Choosing among named presets
   is not color selection; the user picks actual colors (seed/hue), as explicitly
   instructed in the original mandate's intent (H4).
3. **F-U-3 — Apply/Reset must be stacked with the Clear button(s) at the bottom** of the
   left rail, not mid-rail.
4. **F-U-4 — the caption text under "Retained records cap" is nearly unreadable.** Fix it
   and every equivalent low-contrast caption.
5. **F-U-5 — typography system:** Roboto for headers, Source Sans Pro for body/span, a
   matching monospace for code/reports. App-wide.
6. **F-U-6 — the map is far too dark in both 2D and 3D; ALL COLORS MUST BE AAA COMPLIANT.**
   iridis exists FOR ACCESSIBILITY — contrast enforcement is AAA (7:1) everywhere, not AA.
7. **F-U-7 — bottom-panel IA: utility left-bar + data/visualization right.** Each bottom
   view gets a left utility bar (e.g. Insights presets listed vertically at left), tables
   to its right, charts to the right of those. AND: Insights shows no data in real use —
   functional failure to fix, not just re-layout.
8. **F-U-8 — every visualization/grouping/data projection follows the same lifecycle
   events as the maps** — loading states with spinners everywhere; Myrm reacts to ALL
   data-loading events.
9. **F-U-9 — map colors AND the map legend respond to color theming; the legend is
   hide-able; the hours / timeline / "show click→lead motion" controls must match each
   other in shape, style, and layout.**

## 8. Verdict

All seven mid-session product directives (§7) are closed, including directive 7's
view-state serialization half (F-T-6, paired with F-PERF-2's per-frame layer
rebuild) — `StageViewCache`/`GraphViewCache` now persist camera position across a
Graph → Map → Graph mode switch, and `LeadoMap.tsx` splits static layers from the
per-frame playback clock instead of rebuilding both on every frame. Every H1–H7 hard
requirement (§6) passes; H5's secondary deep-link-CTA refinement (F-S-2 step 2) has
also landed and is confirmed in code. The two pre-existing S0 correctness bugs named
alongside the design/IA mandate — Myrm chat not processing questions (F-Y-2) and
zero-data pockets mistiering as "Poison" (F-S-11) — are both fixed, and both Insights
presets they blocked are now live-verified: "Top Poison vs Top Scale Pockets" (F-B-1)
returned 9 real rows driving the actual dev-server UI with the "Try it now" sample
dataset; "Platform Metrics Lie — Campaign Audit" (F-B-2) traced to two compounding
generator-side evidence-erasure bugs (a fractional value silently decoding to null
against an integer schema, and evidence columns being chaos-droppable like any other
field) and now surfaces its planted finding — see AUDIT-FINDINGS' F-B-2 entry for the
full fix.

Live UI verification this session also caught and closed two genuinely new defects,
neither named in the original audit: cross-upload spend attribution never ran in the
browser (F-LIVE-1 — each upload message ingested in isolation, so a campaign's
ad-spend file and affiliate-click file never joined live, even though the identical
data through one `runIngest()` call produced a correct tier mix), and a lazy
stage-component chunk failure could black out the entire app shell with no recovery
(F-LIVE-3 — `React.lazy` caches a rejected import permanently). Both are fixed and
covered by dedicated tests.

**This verdict is SUPERSEDED by the product owner's acceptance review — see §9.**
The acceptance round opened eleven directives (F-U-1 through F-U-11 — the tenth
found once the ninth's brighter palette exposed it, the eleventh an
owner-reported drilldown/counter contradiction) and put every previously-closed
remediation under semantic-intention re-review. All eleven are FIXED and
live-confirmed in one final end-of-round pass (fresh dev server, real Chrome, a
fresh `GOOD_SAMPLE` ingest): F-U-1 (a hydration gap that stranded `stage.phase`
at idle for every returning session, confirmed live — 16k hydrated records,
"Index ready" immediate, graph loads), F-U-2 (`ColorSeedPicker`, real color
selection confirmed live with a custom hex value, flips H4 back to PASS),
F-U-3/F-U-4 (sticky-footer action stack and the caption's contrast fix,
confirmed live), F-U-5 (Roboto/Source Sans Pro/monospace typography, confirmed
via computed styles), F-U-6 (AAA contrast app-wide, confirmed live in both 2D
and 3D — no near-black in either mode), F-U-7 (both halves — the layout
restructure and the data-half live regression, confirmed live end to end:
preset list → real-row results table → rendered chart), F-U-8 (uniform
projection lifecycle + spinners + unified Myrm narration, confirmed live —
spinner observed, Myrm narrating every projection in real time), F-U-9
(theme-reactive map/legend relocated top-right with tabs per the owner's
amendment, confirmed live), F-U-10 (MapLibre + deck.gl overlay basemap, clean
geography confirmed live in both modes, replacing the broken hand-rendered
topojson layer), and F-U-11 (four compounding root causes closed, 99/99
pockets now drill — was 62/99 — plus an honest `RetentionCapBanner` for the
over-cap case, both paths confirmed live). The same live pass root-caused and
closed a twelfth, newly-discovered defect: F-U-12, a Vite dev-watcher
full-page-reload on every `docs/*.md` save that was silently wiping all
in-memory FSM state and masquerading as F-U-7's "data" regression — fixed via
`vite.config.ts`'s `server.watch.ignored`. The semantic-intention re-audit
(task #61, three tranches) is complete; every gap it surfaced is closed or
explicitly backlogged (see AUDIT-FINDINGS.md §11's new backlog notes: a
`tests/` tsconfig gap, and over-cap retention as accepted behavior by design).
The build gate is green: both `tsc` configs clean, `npx litany lint` clean,
full unit suite 947/947 across 117 suites, `vite build` clean. F-RT-2 remains
documented-only (out of repo scope, standing user decision).
