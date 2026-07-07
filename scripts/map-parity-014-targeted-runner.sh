#!/usr/bin/env bash
set -euo pipefail

npm run typecheck:app
npm run typecheck:tests

tsx --test --test-concurrency=1 --test-name-pattern "map diagnostic|map diagnostics" \
  tests/e2e/myrm-intent-router.test.ts \
  tests/e2e/myrm-capability-executor.test.ts
