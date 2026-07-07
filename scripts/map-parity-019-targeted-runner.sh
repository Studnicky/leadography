#!/usr/bin/env bash
set -euo pipefail

tsx --test --test-concurrency=1 \
  --test-name-pattern "camera commands stay queued until a stage controller is active" \
  tests/e2e/map-render-e2e.test.ts
