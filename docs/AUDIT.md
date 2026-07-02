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
