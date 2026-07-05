# Leadography UI Remediation Matrix

This matrix assigns the active remediation findings in [REMEDIATION.md](./REMEDIATION.md)
to implementation nodes from
[UI-REMEDIATION-IMPLEMENTATION.md](./UI-REMEDIATION-IMPLEMENTATION.md). The remediation
tracker remains the evidence source; this file is the owner map for dispatch.

## Release And Runtime Items

| Findings | Owner | Verification |
| --- | --- | --- |
| CUR-1 | Closed in current gate | `STATUS.md` and `AUDIT-FINDINGS.md` list the current counts. |
| CUR-2 | QA-1 | Add tests TypeScript coverage and run the typecheck gate. |
| CUR-3 | Build owner outside UI sweep | `npm run build` is warning-clean or each warning has an accepted-risk owner. |
| CUR-4 | QA-1 | Browser smoke across desktop, narrow desktop, tablet, and mobile widths. |
| CUR-5 | Release owner outside UI sweep | Remote, push, Pages workflow, and live URL. |
| RUN-1 | Closed in current code | Fresh Chrome smoke shows no map-overlay function-component ref warning; trigger wrappers use `React.forwardRef`. |
| RUN-2 | QA-1 plus graph/persistence owner | Hydrated reload restores graph/drilldown or visibly reports degraded state; console is clean. |
| RUN-4 | KIT-1 | Primitive-wide ref consistency across tabs, checkboxes, inputs, and related wrappers. |
| RUN-3 | DOCS-1, SURFACE-MAP, SURFACE-GRAPH | Legend placement/chrome agrees across docs, map, graph, and browser evidence. |

## Substrate Findings

| Findings | Owner | Target areas | Verification |
| --- | --- | --- | --- |
| KIT-1 through KIT-6, KIT-16, KIT-18, KIT-19, FRAME-40, FRAME-49, FRAME-52 | KIT-1 | `src/app/ui/**`, action/help/form/feedback/disclosure templates | Primitive tests, app typechecks, browser keyboard/focus smoke. |
| KIT-7, KIT-9 through KIT-15, KIT-17, FRAME-19, FRAME-20, FRAME-32, SHELL-1, SIDE-1, SIDE-9 | TOKENS-1 | `src/app/styles/index.css`, theme modules, layout templates | Theme/token tests and responsive browser widths. |
| KIT-8, FRAME-30, FRAME-36, FRAME-44 | STATE-1 | `AppStateType.ts`, `AppEvent.ts`, `AppMachine.ts`, table/drilldown ownership | Reducer tests and no local duplicate control state. |
| FRAME-14, FRAME-35, FRAME-39, FRAME-61 | VOCAB-1 | `src/app/vocab/**`, labels, badges, swatches, trust/provenance terms | Vocabulary tests and rendered label checks. |
| FRAME-12, FRAME-17, FRAME-18, FRAME-23, FRAME-24, FRAME-26, FRAME-31, FRAME-33, FRAME-43, FRAME-54, FRAME-57 through FRAME-60, UI-4 | DATA-1 | table, chart, export, result-window, value-format, drilldown projection templates | Table/chart/export tests and panel browser smoke. |

## Shared Frames

| Findings | Owner | Target areas | Verification |
| --- | --- | --- | --- |
| SHELL-1, SHELL-2, FRAME-16, FRAME-22, FRAME-50, MAP-3 | SHELL-1 | `App.tsx`, shell, rails, toast viewport, command/search if live-backed | Responsive shell smoke and console check. |
| FRAME-1, FRAME-3, FRAME-4, FRAME-7 through FRAME-9, FRAME-11, FRAME-15, FRAME-25, FRAME-27, FRAME-28, FRAME-37, FRAME-42, UI-1 through UI-3, UI-8 | PANEL-1 | bottom-panel, rail, state, guidance, action, divider, and slot templates | Bottom-panel tests and drawer/rail browser smoke. |
| FRAME-5, FRAME-17, FRAME-41, FRAME-45, FRAME-46, FRAME-48, FRAME-53, SIDE-3, SIDE-4, SIDE-7 | FORM-1 | drilldown, demo, tuning, secure/provider config, range/time controls | Field/control tests and rail browser smoke. |

## Surface Adoption

| Findings | Owner | Target areas | Verification |
| --- | --- | --- | --- |
| UI-3, SIDE-4 through SIDE-6, FRAME-4, FRAME-28, FRAME-50 | SURFACE-LEFT | left rail, upload, source confirm, schema mapping | Import/source/mapping browser smoke at rail widths. |
| UI-1, UI-2, UI-4, UI-7, UI-8, FRAME-1, FRAME-2, FRAME-7, FRAME-12, FRAME-22, FRAME-23, FRAME-24, FRAME-31, FRAME-43, FRAME-54, FRAME-58 | SURFACE-INSIGHTS | insights, ask/search, pockets, bottom-panel utilities | Chart/table/export equivalence tests and browser smoke. |
| UI-5, FRAME-12, FRAME-23, FRAME-24, FRAME-26, FRAME-33, FRAME-43, FRAME-54, FRAME-58 through FRAME-60 | SURFACE-ANALYTICS-A | experiments and anomalies | Experiment/anomaly chart tests and browser smoke. |
| FRAME-2, FRAME-7, FRAME-10, FRAME-12, FRAME-14, FRAME-18, FRAME-21, FRAME-23, FRAME-24, FRAME-33, FRAME-39, FRAME-43, FRAME-54, FRAME-58 through FRAME-61 | SURFACE-ANALYTICS-B | rejects, data gaps, evidence/provenance rows | Reject/data-gap chart and table tests; browser smoke. |
| UI-6, SIDE-3, FRAME-5, FRAME-17, FRAME-18, FRAME-23, FRAME-24, FRAME-31, FRAME-33, FRAME-47, FRAME-52, FRAME-53, FRAME-57, FRAME-58 | SURFACE-DRILLDOWN | left-rail drilldown controls and bottom drilldown projection | Drilldown unit tests and browser filter/group/sort proof. |
| MAP-1 through MAP-4, FRAME-6, FRAME-13, FRAME-21, FRAME-26, FRAME-40, FRAME-56, FRAME-62 | SURFACE-MAP | 2D/3D controls, legends, timeline/trips, stat rail, canvas readouts | Map render, LOD, timeline, and responsive browser smoke. |
| FRAME-6, FRAME-13, FRAME-21, FRAME-26, FRAME-40, FRAME-56, FRAME-62, RUN-3 | SURFACE-GRAPH | graph legend, controls, canvas readouts, graph interaction | Graph render/browser smoke and legend parity checks. |
| SIDE-2, SIDE-8, FRAME-15, FRAME-29, FRAME-38, FRAME-46, FRAME-49, FRAME-52 | SURFACE-MYRM | Myrm chat, config, reasoning, backend rows, secure fields | Myrm e2e tests and browser config/chat smoke. |

## Reconciliation

| Findings | Owner | Verification |
| --- | --- | --- |
| Cross-surface integration issues found during adoption | RECON-1 | Typechecks, focused tests, no duplicate template ownership. |
| DOC-1, DOC-2 | DOCS-1 | `STATUS.md`, `AUDIT-FINDINGS.md`, `REMEDIATION.md`, `FRONTEND.md`, and `UI-FRAMEWORK.md` name the same remaining work. |
| Browser acceptance for the full sweep | QA-1 | Desktop, narrow desktop, tablet, and mobile acceptance notes cover layout, interaction, keyboard/focus, responsive behavior, console cleanliness, theme changes, and chart/table equivalence. |
