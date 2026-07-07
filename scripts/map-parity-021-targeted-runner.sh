#!/usr/bin/env bash
set -euo pipefail

artifact_path="docs/perf/MAP-PARITY-012-render-performance.json"

npx tsx scripts/map-render-performance-benchmark.ts \
  --sizes=847,1500,10000,50000,100000 \
  --out="${artifact_path}" >/tmp/map-parity-021-render-performance.json

node --input-type=module - "${artifact_path}" <<'NODE'
import { readFileSync } from 'node:fs';

const artifactPath = process.argv[2];
const artifact = JSON.parse(readFileSync(artifactPath, 'utf8'));
const cases = artifact.heatmap?.cases ?? [];
const policy = artifact.heatmap?.policy ?? {};
const requiredSizes = new Set([847, 1500, 10000, 50000, 100000]);

if (policy.coarsenThreshold !== 750 || policy.coarsenPrecision !== 2) {
  throw new Error(`unexpected heatmap policy ${JSON.stringify(policy)}`);
}

for (const size of requiredSizes) {
  const sizeCases = cases.filter((entry) => entry.inputCount === size);
  if (sizeCases.length !== 2) {
    throw new Error(`missing scale/poison heatmap benchmark cases for ${size}`);
  }
  for (const entry of sizeCases) {
    if (!Number.isFinite(entry.scan2d?.ms) || !Number.isFinite(entry.scan3dCoarsened?.ms)) {
      throw new Error(`invalid heatmap timing for ${entry.tier}-${size}`);
    }
    if (entry.effective3dCount > entry.inputCount) {
      throw new Error(`3D heatmap count exceeds input count for ${entry.tier}-${size}`);
    }
    if (size >= 10000 && entry.coarsenRatio > 0.1) {
      throw new Error(`3D heatmap coarsening ratio too high for ${entry.tier}-${size}: ${entry.coarsenRatio}`);
    }
  }
}
NODE
