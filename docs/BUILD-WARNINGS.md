# Build Warning Register

## Accepted Risk: Oversized Production Chunks

**Owner:** F1 bundle warnings.

**Decision:** The production build may report chunks above Vite's default 500 kB
warning threshold.

**Rationale:** The app ships a local-first worker, semantic/RDF query stack, generator
stack, map renderer, and graph renderer in the browser bundle. The current route and
surface-level lazy imports already keep optional map/graph surfaces out of the initial
module path where practical. Further splitting crosses worker, WASM, and renderer
boundaries and needs browser acceptance plus performance validation as one change.

**Control:** Vite's default chunk-size warning stays enabled so bundle growth remains
visible in `npm run build`.
