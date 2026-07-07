#!/usr/bin/env bash
set -euo pipefail

artifact_path="docs/perf/MAP-PARITY-012-render-performance.json"

npx tsx scripts/map-render-performance-benchmark.ts \
  --sizes=847,1500,10000,50000,100000 \
  --out="${artifact_path}" >/tmp/map-parity-025-render-performance.json

node --input-type=module - "${artifact_path}" <<'NODE'
import { readFileSync } from 'node:fs';

const artifactPath = process.argv[2];
const artifact = JSON.parse(readFileSync(artifactPath, 'utf8'));
const earthTint = artifact.earthTint ?? {};

if (earthTint.strategy !== 'fragment-hsl-hue-rotate-zero-fast-path') {
  throw new Error(`unexpected earth tint strategy ${earthTint.strategy}`);
}
if (earthTint.zeroRotationUsesShader !== false) {
  throw new Error('zero-rotation globe basemap must not attach the hue shader');
}
if (earthTint.nearFullRotationUsesShader !== false) {
  throw new Error('near-360 rotation globe basemap must not attach the hue shader');
}
if (earthTint.nonZeroRotationUsesShader !== true) {
  throw new Error('non-zero globe hue rotation must keep the parity shader path');
}
if (earthTint.fragmentHookCount < 1 || earthTint.glslFunctionCount < 1) {
  throw new Error('earth tint shader profile is missing static shader complexity data');
}
NODE
