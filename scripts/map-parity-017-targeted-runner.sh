#!/usr/bin/env bash
set -euo pipefail

tsx --test --test-concurrency=1 \
  --test-name-pattern "precisionForZoom: holds the previous precision across the hysteresis band|RecordLodGate: enters above the upper zoom band and exits below the lower zoom band" \
  tests/e2e/pocket-grouping.test.ts
