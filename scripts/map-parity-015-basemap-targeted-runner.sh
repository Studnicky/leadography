#!/usr/bin/env bash
set -euo pipefail

tsx --test --test-concurrency=1 \
  --test-name-pattern "BasemapStyleTheme inserts relief without requiring a park layer" \
  tests/e2e/map-render-e2e.test.ts
