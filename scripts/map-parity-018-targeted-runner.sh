#!/usr/bin/env bash
set -euo pipefail

tsx --test --test-concurrency=1 \
  --test-name-pattern "map geometry consumers use measured stage dimensions and resize observers" \
  tests/e2e/map-render-e2e.test.ts
