#!/usr/bin/env bash
set -euo pipefail

tsx --test --test-concurrency=1 \
  tests/e2e/geohash-lod-query.test.ts \
  tests/e2e/windowed-pockets-query.test.ts \
  tests/e2e/map-lod-e2e.test.ts
