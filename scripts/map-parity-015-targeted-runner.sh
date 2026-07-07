#!/usr/bin/env bash
set -euo pipefail

npm run typecheck:app
npm run typecheck:tests

tsx --test --test-concurrency=1 \
  --test-name-pattern "MyrmActions.toEvents .*\\b(navigate|select|open-drilldown|set-map-mode|set-map-layer|set-geohash-lod|set-tier-filter|show-insight|show-search|run-experiment|reset-drilldown|show-timeline|toggle-trips)\\b|MyrmCapabilityExecutor map/drilldown command routing" \
  tests/e2e/myrm-e2e.test.ts \
  tests/e2e/myrm-capability-executor.test.ts
