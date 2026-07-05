# Build Warning Register

## Current State

`npm run build` passes without Vite circular-chunk or oversized-chunk warnings.

The current split keeps startup code separate from lazy and domain-heavy surfaces:
demo generation, map/globe rendering, graph rendering, charts, Myrm, drilldown,
schema code, Dagonizer, SQLite/vector, UI kit, React vendor, and general vendor code
all have explicit chunk ownership in `vite.config.ts`.

## Controls

- Keep the Vite chunk warning enabled.
- Keep demo generation lazy-loaded from `AppRuntime` so faker/json-schema-faker stay
  off the initial app path.
- Keep `@faker-js/faker/locale/en` for demo data generation so unused locales stay out
  of the demo chunk.
- Do not manually split RDF runtime packages unless the build remains free of Rollup
  circular chunk edges.
