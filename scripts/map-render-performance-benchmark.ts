import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { performance } from 'node:perf_hooks';

import type { Protocol } from '../src/app/worker/protocol.js';

import { MapRenderPerformancePolicy } from '../src/app/map/MapRenderPerformancePolicy.js';
import { PocketGrouping } from '../src/app/map/PocketGrouping.js';

type BenchResultType = {
  readonly 'iterations': number;
  readonly 'ms': number;
  readonly 'name': string;
  readonly 'opsPerSecond': number;
};

type HeatmapCaseType = {
  readonly 'coarsenRatio': number;
  readonly 'effective3dCount': number;
  readonly 'inputCount': number;
  readonly 'precision2GroupCount': number;
  readonly 'scan2d': BenchResultType;
  readonly 'scan3dCoarsened': BenchResultType;
  readonly 'tier': Protocol.LeadTierType;
};

const DEFAULT_SIZES = [1_000, 1_500, 5_000, 10_000, 50_000] as const;

function argValue(name: string): string | null {
  const prefix = `--${name}=`;
  const match = process.argv.find((value) => { return value.startsWith(prefix); });
  return match === undefined ? null : match.slice(prefix.length);
}

function sizesFromArgs(): readonly number[] {
  const value = argValue('sizes');
  if (value === null) { return DEFAULT_SIZES; }
  const sizes = value
    .split(',')
    .map((part) => { return Number(part.trim()); })
    .filter((size) => { return Number.isFinite(size) && size > 0; })
    .map((size) => { return Math.trunc(size); });
  return sizes.length === 0 ? DEFAULT_SIZES : sizes;
}

function outPathFromArgs(): string | null {
  return argValue('out');
}

function lcg(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state * 1_664_525 + 1_013_904_223) >>> 0;
    return state / 0x1_0000_0000;
  };
}

function makePocket(index: number, tier: Protocol.LeadTierType, next: () => number): Protocol.GeoSegmentMetricsType {
  const lat = -70 + next() * 140;
  const lng = -180 + next() * 360;
  return {
    'campaignIds': [],
    'count': 1 + Math.trunc(next() * 80),
    'country': 'US',
    'daypart': null,
    'device': null,
    'geoType': 'derived',
    'h3Cell': `bench-${index.toString(36)}`,
    'lat': lat,
    'lng': lng,
    'offer': null,
    'page': null,
    'pocketId': `bench-pocket-${index.toString(36)}`,
    'sampleIris': [],
    'score': next(),
    'source': null,
    'sourceRows': [],
    'tier': tier
  };
}

function makePockets(count: number, tier: Protocol.LeadTierType): Protocol.GeoSegmentMetricsType[] {
  const next = lcg(count * 31 + (tier === 'poison' ? 17 : 3));
  return Array.from({ 'length': count }, (_, index) => { return makePocket(index, tier, next); });
}

function bench(name: string, iterations: number, fn: () => number): BenchResultType {
  const started = performance.now();
  let checksum = 0;
  for (let index = 0; index < iterations; index += 1) {
    checksum += fn();
  }
  if (checksum <= 0) {
    throw new Error(`${name} produced an invalid checksum`);
  }
  const ms = performance.now() - started;
  return {
    'iterations': iterations,
    'ms': Number(ms.toFixed(3)),
    'name': name,
    'opsPerSecond': Math.round(iterations / (ms / 1_000))
  };
}

function weightScan(pockets: readonly Protocol.GeoSegmentMetricsType[]): number {
  let checksum = 0;
  for (const pocket of pockets) {
    checksum += Math.log1p(pocket.count);
  }
  return checksum;
}

function coarsenedHeatmapScan(pockets: readonly Protocol.GeoSegmentMetricsType[]): number {
  const source = pockets.length < MapRenderPerformancePolicy.heatmap3dCoarsenThreshold
    ? pockets
    : PocketGrouping.group(pockets, MapRenderPerformancePolicy.heatmap3dCoarsenPrecision);
  return weightScan(source);
}

function heatmapCase(size: number, tier: Protocol.LeadTierType): HeatmapCaseType {
  const pockets = makePockets(size, tier);
  const coarsenedCount = PocketGrouping.group(
    pockets,
    MapRenderPerformancePolicy.heatmap3dCoarsenPrecision
  ).length;
  const effective3dCount = size < MapRenderPerformancePolicy.heatmap3dCoarsenThreshold ? size : coarsenedCount;
  const iterations = size >= 50_000 ? 8 : 20;
  return {
    'coarsenRatio': Number((effective3dCount / size).toFixed(4)),
    'effective3dCount': effective3dCount,
    'inputCount': size,
    'precision2GroupCount': coarsenedCount,
    'scan2d': bench(`heatmap-weight-scan-2d-${tier}-${size}`, iterations, () => { return weightScan(pockets); }),
    'scan3dCoarsened': bench(`heatmap-coarsen-scan-3d-${tier}-${size}`, iterations, () => { return coarsenedHeatmapScan(pockets); }),
    'tier': tier
  };
}

function earthTintStaticProfile(): {
  readonly 'fragmentHookCount': number;
  readonly 'glslFunctionCount': number;
  readonly 'nonZeroRotationUsesShader': boolean;
  readonly 'operatorTokenCount': number;
  readonly 'nearFullRotationUsesShader': boolean;
  readonly 'sourceBytes': number;
  readonly 'strategy': string;
  readonly 'zeroRotationUsesShader': boolean;
} {
  const source = readFileSync('src/app/map/EarthHueRotateExtension.ts', 'utf8');
  return {
    'fragmentHookCount': (source.match(/DECKGL_FILTER_COLOR/g) ?? []).length,
    'glslFunctionCount': (source.match(/earthHueRotate_[a-z0-9_]+\(/g) ?? []).length,
    'nearFullRotationUsesShader': MapRenderPerformancePolicy.usesEarthTintShader(359.9999),
    'nonZeroRotationUsesShader': MapRenderPerformancePolicy.usesEarthTintShader(12),
    'operatorTokenCount': (source.match(/[+*/-]|\bmax\(|\bmin\(|\bfract\(/g) ?? []).length,
    'sourceBytes': Buffer.byteLength(source),
    'strategy': MapRenderPerformancePolicy.earthTintStrategy,
    'zeroRotationUsesShader': MapRenderPerformancePolicy.usesEarthTintShader(0)
  };
}

function main(): void {
  const heatmapCases = sizesFromArgs().flatMap((size) => {
    return [heatmapCase(size, 'scale'), heatmapCase(size, 'poison')];
  });
  const artifact = {
    'earthTint': earthTintStaticProfile(),
    'heatmap': {
      'cases': heatmapCases,
      'policy': {
        'coarsenPrecision': MapRenderPerformancePolicy.heatmap3dCoarsenPrecision,
        'coarsenThreshold': MapRenderPerformancePolicy.heatmap3dCoarsenThreshold
      }
    },
    'limitations': [
      'Node measures heatmap coarsening, heatmap weight scans, and static Earth tint shader cost proxies.',
      'GPU frame time requires the browser perf harness defined by MAP-PARITY-013.'
    ],
    'name': 'MAP-PARITY-012 render performance benchmark',
    'node': process.version
  };
  const json = `${JSON.stringify(artifact, null, 2)}\n`;
  const outPath = outPathFromArgs();
  if (outPath !== null) {
    mkdirSync(dirname(outPath), { 'recursive': true });
    writeFileSync(outPath, json);
  }
  process.stdout.write(json);
}

main();
