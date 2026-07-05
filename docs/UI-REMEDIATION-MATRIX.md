# Leadography UI Remediation Matrix

This matrix assigns active UI remediation findings in [REMEDIATION.md](./REMEDIATION.md)
to implementation nodes in
[UI-REMEDIATION-IMPLEMENTATION.md](./UI-REMEDIATION-IMPLEMENTATION.md). The remediation
tracker remains the evidence source; this file is the owner map for dispatch and review.

Current worktree status: `KIT-1`, `TOKENS-1`, `STATE-1`, `DATA-1`, `VOCAB-1`,
`SHELL-1`, `PANEL-1`, and the first surface adoption pass for Insights, Drilldown,
Left rail, Analytics A, and Myrm are implemented in `codex/ui-remediation-sweep`.
Verification in this worktree passes `npm run typecheck:app`, `npm run typecheck`, 23/23
focused UI substrate tests, `npm test` 1208/1208 across 137 suites, `git diff --check`,
and `npm run build` with the CUR-3 warning set still active.

## Release And Runtime Items

| Findings | Owner | Verification |
| --- | --- | --- |
| `CUR-1` | `QA-1`, `DOCS-1` | Current verification commands and exact counts are recorded in `STATUS.md`. |
| `CUR-2` | `QA-1` | Test TypeScript coverage exists and the typecheck gate includes test fixtures. |
| `CUR-3` | Build owner outside UI sweep | `npm run build` is warning-clean or each remaining warning has an accepted-risk owner. |
| `CUR-4` | `QA-1` | Browser smoke covers desktop, narrow desktop, tablet, and mobile widths. |
| `CUR-5` | Release owner outside UI sweep | Remote, push, Pages workflow, and live URL are configured. |
| `RUN-1`, `RUN-4` | `KIT-1` | Ref-forwarding primitive wrappers remove function-component ref warnings. |
| `RUN-2` | `QA-1` plus persistence owner | Hydrated reload restores or visibly reports degraded graph/drilldown state. |
| `RUN-3` | `SURFACE-MAP`, `SURFACE-GRAPH`, `DOCS-1` | Legend placement agrees across source, docs, and browser evidence. |

## Phase 1: Shared Substrate

| Findings | Owner | Target areas | Verification |
| --- | --- | --- | --- |
| `KIT-1` through `KIT-6`, `KIT-16`, `KIT-18`, `KIT-19`, `FRAME-40`, `FRAME-49`, `FRAME-52` | `KIT-1` | `src/app/ui/**`, action/help/form/feedback/disclosure templates | Primitive tests, app typecheck, browser keyboard/focus smoke. |
| `KIT-7`, `KIT-9` through `KIT-15`, `KIT-17`, `FRAME-19`, `FRAME-20`, `FRAME-32`, `SHELL-1`, `SIDE-1`, `SIDE-9` | `TOKENS-1` | `src/app/styles/index.css`, `src/app/theme/**`, layout templates | Theme/token tests and responsive browser widths. |
| `FRAME-30`, `FRAME-36`, `FRAME-44`, `SHELL-2` | `STATE-1` | `AppStateType.ts`, `AppEvent.ts`, `AppMachine.ts`, `src/app/react/**` | Reducer tests and rendered shell/state agreement. |
| `KIT-2`, `FRAME-2`, `FRAME-10`, `FRAME-23`, `FRAME-24`, `FRAME-33`, `FRAME-43`, `FRAME-44`, `FRAME-51`, `FRAME-55`, `FRAME-57`, `FRAME-58`, `FRAME-59`, `UI-4` | `DATA-1` | Table/list, chart, result-window, result-context, value-format, export templates | Table/chart/export tests and panel browser smoke. |
| `FRAME-14`, `FRAME-35`, `FRAME-39`, `FRAME-61` | `VOCAB-1` | `src/app/vocab/**`, `VendorVocabulary`, taxonomy templates | Vocabulary tests and rendered taxonomy parity checks. |

## Phase 2: Shared Frames And Shell

| Findings | Owner | Target areas | Verification |
| --- | --- | --- | --- |
| `SHELL-1`, `SHELL-2`, `FRAME-16`, `FRAME-22`, `FRAME-50`, `MAP-3` | `SHELL-1` | `App.tsx`, shell, rails, toast viewport, command/search if live-backed | Responsive shell smoke and console check. |
| `FRAME-1`, `FRAME-3`, `FRAME-4`, `FRAME-7` through `FRAME-9`, `FRAME-11`, `FRAME-15`, `FRAME-25`, `FRAME-27`, `FRAME-28`, `FRAME-37`, `FRAME-42`, `UI-1` through `UI-3`, `UI-8` | `PANEL-1` | Bottom panel, rail, state, guidance, action, divider, and slot templates | Bottom-panel tests and drawer/rail browser smoke. |
| `FRAME-5`, `FRAME-17`, `FRAME-41`, `FRAME-45`, `FRAME-46`, `FRAME-48`, `FRAME-53`, `SIDE-3`, `SIDE-4`, `SIDE-7` | `FORM-1` | Drilldown controls, demo controls, tuning controls, range/time/provider fields | Field/control tests and rail browser smoke. |

## Phase 3: Parallel Surface Adoption

| Findings | Owner | Target areas | Verification |
| --- | --- | --- | --- |
| `UI-3`, `SIDE-4`, `SIDE-5`, `SIDE-6`, `FRAME-4`, `FRAME-28`, `FRAME-50` | `SURFACE-LEFT` | Left rail, upload, source confirmation, schema mapping | Import/source/mapping browser smoke at rail and drawer widths. |
| `UI-2`, `FRAME-2`, `FRAME-12`, `FRAME-16`, `FRAME-26`, `FRAME-43`, `FRAME-58` | `SURFACE-INSIGHTS` | Ask panel, insight charts, insight result rows | Chart/table/export equivalence tests and browser smoke. |
| `FRAME-2`, `FRAME-7`, `FRAME-10`, `FRAME-12`, `FRAME-14`, `FRAME-24`, `FRAME-26`, `FRAME-43`, `FRAME-44`, `FRAME-55`, `UI-4` | `SURFACE-ANALYTICS-A` | Pockets, Rejects, Anomalies, Data Gaps and their charts | Reject/data-gap/anomaly chart tests and browser smoke. |
| `UI-5`, `UI-7`, `FRAME-12`, `FRAME-23`, `FRAME-26`, `FRAME-44`, `FRAME-45`, `FRAME-51`, `FRAME-53` | `SURFACE-ANALYTICS-B` | Experiments, Timeline, Tuning, date/trips controls | Experiment/timeline/tuning tests and browser smoke. |
| `UI-6`, `SIDE-3`, `FRAME-18`, `FRAME-23`, `FRAME-33`, `FRAME-47`, `FRAME-57`, `FRAME-58`, `FRAME-59` | `SURFACE-DRILLDOWN` | Drilldown result panel, drilldown metrics, drilldown scope/projection surfaces | Drilldown unit tests and browser filter/group/sort proof. |
| `FRAME-6`, `FRAME-13`, `FRAME-21`, `FRAME-26`, `FRAME-40`, `FRAME-56`, `FRAME-62`, `MAP-1` through `MAP-4` | `SURFACE-MAP` | 2D/3D map controls, legends, timeline/trips, stat rail, canvas readouts | Map render, LOD, timeline, and responsive browser smoke. |
| `FRAME-6`, `FRAME-13`, `FRAME-18`, `FRAME-33`, `FRAME-40`, `FRAME-47`, `FRAME-56`, `FRAME-62`, `RUN-3` | `SURFACE-GRAPH` | Graph legend, graph controls, inspector, canvas readouts | Graph render/browser smoke and legend parity checks. |
| `FRAME-15`, `FRAME-16`, `FRAME-29`, `FRAME-38`, `FRAME-39`, `FRAME-46`, `FRAME-47`, `SIDE-2`, `SIDE-8`, `SIDE-9` | `SURFACE-MYRM` | Myrm chat, config, reasoning, backend rows, secure fields, onboarding | Myrm e2e tests and browser config/chat smoke. |

## Phase 4 And Phase 5

| Findings | Owner | Verification |
| --- | --- | --- |
| Cross-surface integration issues found during adoption | `RECON-1` | Typechecks, focused tests, no duplicate template ownership. |
| `DOC-1`, `DOC-2` | `DOCS-1` | `STATUS.md`, `AUDIT-FINDINGS.md`, `REMEDIATION.md`, `FRONTEND.md`, and `UI-FRAMEWORK.md` name the same remaining work. |
| Browser acceptance for the full sweep | `QA-1` | Desktop, narrow desktop, tablet, and mobile evidence covers layout, interaction, keyboard/focus, responsive behavior, console cleanliness, theme changes, chart/table equivalence, and canvas readout parity. |
