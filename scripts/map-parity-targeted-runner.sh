#!/usr/bin/env bash
set -euo pipefail

npm run typecheck

tsx --test --test-concurrency=1 \
  tests/e2e/adapter-detection.test.ts \
  tests/e2e/adapter-time-normalization.test.ts \
  tests/e2e/app-machine-state-integrity.test.ts \
  tests/e2e/windowed-pockets-query.test.ts \
  tests/e2e/map-render-e2e.test.ts \
  tests/e2e/geohash-lod-fsm.test.ts \
  tests/e2e/geohash-lod-query.test.ts \
  tests/e2e/map-lod-e2e.test.ts \
  tests/e2e/drilldown-faceted-discovery.test.ts

npm run build
