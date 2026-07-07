#!/usr/bin/env bash
set -euo pipefail

tsx --test --test-concurrency=1 \
  --test-name-pattern "playback animation state publication is throttled below rAF cadence" \
  tests/e2e/map-render-e2e.test.ts
