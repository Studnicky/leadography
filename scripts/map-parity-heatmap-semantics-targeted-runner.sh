#!/usr/bin/env bash
set -euo pipefail

tsx --test --test-concurrency=1 \
  --test-name-pattern "heatmap source remains raw|heatmap semantics are explicit" \
  tests/e2e/map-render-e2e.test.ts
