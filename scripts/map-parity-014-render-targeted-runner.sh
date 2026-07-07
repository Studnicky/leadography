#!/usr/bin/env bash
set -euo pipefail

tsx --test --test-concurrency=1 \
  --test-name-pattern "severity pulse is the final map attention overlay" \
  tests/e2e/map-render-e2e.test.ts
