# Changelog

## [Unreleased]

### Added

### Changed

### Fixed

## [1.0.0] - 2026-06-30

### Features

- **Myrm AI agent** — bounded ReAct agent (Dagonizer DAG runner) with 17-mood sprite FSM, cursor-gazing, and degraded-first LLM detection
- **Myrm session context** — conversation stored in a dedicated RDF named graph in the worker; save/load/clear via worker protocol messages; clear-memory button in chat
- **Myrm system prompt** — personality injected as system role message; all prompts as JS template literals
- **Myrm context window management** — collapses oldest turns via LLM summary (≤500 chars) when conversation exceeds 20 turns
- **Myrm reactive narration** — 10 useEffects covering all data events: pocket milestones, anomaly severity, rejects, insights, experiments, drilldown, semantic hits, data gaps, schema proposals, record milestones
- **Myrm help integration** — `MYRM_EXPLAIN` / `CLEAR_MYRM_EXPLAIN` FSM events; HelpCircle buttons on all left-panel sections dispatch contextual onboarding questions to Myrm
- **Left panel refactor** — new `LeftPanel` with `SourceConfirmPanel` and `SchemaMappingPanel` moved into Upload accordion; tuning groups promoted to individual sidebar accordions
- **Human-readable tuning labels** — Duplicate Detection, AI Verification, Signals & Blank Fill; field overrides for coref and LLM confidence threshold names
- **MultiSelect component** — `DropdownMenuCheckboxItem`-based multi-select for platform and country selection; `targetCountry: string|null` → `targetCountries: string[]` throughout FSM
- **Signals & Blank Fill section** — blank-fill slider moved from Demo Data into the Signals accordion; Auto checkbox removed
- **Memory limit** — cap slider only; duplicate number input removed; sticky clear-data footer always visible
- **Globe projection** — 3D globe view with pre-baked heatmap textures
- **Full design system** — Tailwind v4, shadcn primitives, iridis palette engine, dark token set, all panels restyled
- **Interactive surface** — data-gaps, evidence-why, scrubber, trips, source-confirm, absolute-time playback timeline
- **7-signal intelligence model** — configurable weight + enable per signal; `SET_CONFIG` recalc-on-change
- **Ingest pipeline** — streaming DAG with never-drop-data rejects graph; dead-letter capture for all rejects with reasons
- **DrillDown engine** — single canonical engine driven solely by `DrillDownConfig`; exhaustive per-dimension query
- **Generators** — 12 vendor platforms with full real-column fidelity, device × placement × geo breakdowns, per-run `targetCountry` / `blankFillRate` config
- **LLM resilience** — real ingest LLM client with circuit-breaker, retry, and degrade-first fallback

### Fixes

- `occurredAtUtc` normalized in `DecodeEdgeGuardNode`; `TrafficJoinProjector` replaces unsafe cast
- Map `FLY_TO` gated on `mapReady` to prevent camera changes before style load
- No-geo pockets excluded from map plot instead of rendering a sentinel pin

[1.0.0]: v1.0.0
