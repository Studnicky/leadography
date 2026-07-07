#!/usr/bin/env bash
set -euo pipefail

tsx --test --test-concurrency=1 \
  --test-name-pattern "ViewportRecordsCap\\.apply|MapQueryIndex\\.viewportRecords|records:viewport" \
  tests/e2e/map-lod-e2e.test.ts
