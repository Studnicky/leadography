# Leadography Drilldown Handoff

This note captures the current state of the drilldown work for the next agent.
It reflects the live tree and the checks I have already run.

## Current state

- `drilldownScope` is the single source of truth for the application filter state.
- The left-rail `DrilldownControlsPanel` is the only control surface for drilldown.
- Map, graph, pockets, rejects, ask/insight surfaces, experiments, toast anomaly
  navigation, Myrm command navigation, and drilldown panels read from the same
  drilldown state.
- Filter, pocket-set, drawer-derived single-pocket, semantic-result-set, and
  dataset-surface-warning scopes carry explicit projection metadata:
  `projection: null | { panel, field, values }`.
- `DrilldownScope` and `ProjectionDrilldown` own the canonical projection helpers:
  - scope-to-filter conversion
  - filter-to-scope conversion
  - exact pocket-set scope construction
  - panel projection filtering
  - field facet discovery
  - row filtering
  - date-window derivation from drilldown config/results
- The FSM routes grouping, shared filters, and tier selection through
  `drilldownScope`; when records are loaded, those events immediately run the
  drilldown query for the active scope.

## What is verified

- The dev server serves the app shell. Current browser automation proof is blocked by
  the browser MCP session failing with `codex/sandbox-state-meta: missing field
  sandboxPolicy`.
- `npm run typecheck` passes.
- `npm run typecheck:app` passes.
- `npx litany lint` passes.
- Focused drilldown projection/shared-filter/tier/group/Myrm-router regression
  tests pass: 93/93.
- Focused Myrm/control-plane regression tests pass: 166/166.
- `npm test` passes: 1156/1156 across 132 suites.
- `npm run build` passes with the documented Vite bundle warnings.

## Current behavior

- Drilldown controls live in the left panel under the drilldown section.
- The controls operate on discovered properties from the worker payload.
- Exact-value filters use discovered option values.
- Grouping order updates the drilldown config and reruns the query.
- Sort order, type shaping, exclusions, and date-range filtering all flow through drilldown state.
- Map and graph surfaces derive their scoped views from drilldown, not from independent filter state.
- Drilldown-filtered consumers render visual analytics from their own scoped rows:
  Ask/Insights, Experiments, Rejects, Data Gaps, Anomalies, Pockets, and Drilldown
  all have chart or grouped-readout surfaces.
- Consumer interactions dispatch drilldown. Insight rows/chart bars, semantic hit
  pockets, semantic result sets, reject reasons, data-gap signals/groups,
  dataset-wide data-gap warnings, anomaly severities/metrics, pocket tiers/groups,
  experiment analysis launches/pocket rows/deep links, map pocket/country/stat-rail
  interactions, graph pocket clicks, toast anomaly jumps, and Myrm pocket navigation
  all write a pocket, exact pocket-set, or shared filter scope back through the
  drilldown FSM while preserving active drilldown config/grouping.
- Myrm opens the visual surface that matches the question context: Pockets for
  ranking/volume, Rejects for bad rows, Data Gaps for missing signals, Anomalies for
  outliers, Insights for preset/search results, and Experiments for holdout/creative/
  landing analysis. Myrm-only query tools are scratchpad readers: guarded SPARQL,
  structured graph queries, lineage tracing, and schema/config introspection.

## Open issues

- The live browser still shows a React ref warning in the map overlay control path.
- The worker still logs an N3 load error on the current data set.
- The current UI still has broad, unrelated WIP changes in the tree; this handoff only covers the drilldown-centered state.

## Next steps

1. Remove the remaining runtime warning in the map overlay control path.
2. Trace the worker N3 load error against the current sample data.
3. Re-run the browser check after the next edit set and confirm the page still loads cleanly.
