/**
 * generator-config-e2e.test.ts — parameterized tests for the two per-run generator
 * config knobs: targetCountry and blankFillRate.
 *
 * targetCountry tests:
 *   - 'DE' (present in GEO_TABLE): majority of geo-resolved ingest buckets carry 'DE'
 *     with a non-'000' geohash.
 *   - 'ZW' (absent from GEO_TABLE but present in CountryCentroid): synthesised entries
 *     still produce 'ZW' buckets with a non-'000' geohash derived from the centroid.
 *
 * blankFillRate tests:
 *   - 0.0 → optional fields are populated in ≥ 90 % of rows.
 *   - 0.8 → optional fields are empty in ≥ 60 % of rows.
 *
 * Default-preservation test:
 *   - Same seed + no config options → byte-identical output across two calls.
 *
 * Only permitted cast: `exp.format as SourcePayload.FormatHintType`.
 * No `as any` / `as unknown as` / `@ts-ignore` / eslint-disable.
 *
 * Run: npx tsx --test tests/unit/generator-config-e2e.test.ts
 */

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { bytesBlobPart } from '../support/bytesBlobPart.js';

import type { SourcePayload } from '../../src/dags/state/SourcePayload.js';
import type { PlatformId } from '../../src/generators/types/PlatformId.js';

import { Generators } from '../../src/generators/index.js';
import { runIngest } from '../../src/orchestration/runIngest.js';

// ── Helpers ──────────────────────────────────────────────────────────────────

/**
 * Generate a bundle with the given options, feed it through runIngest, and
 * return the resulting metrics dictionary.
 */
async function bundleIngest(opts: {
  readonly blankFillRate?: number;
  readonly count: number;
  readonly platforms?: readonly PlatformId.Type[];
  readonly seed: number;
  readonly targetCountry?: string;
}): Promise<ReturnType<typeof runIngest> extends Promise<infer R> ? R : never> {
  const generatorInput: {
    readonly options: {
      readonly blankFillRate?: number;
      readonly count: number;
      readonly seed: number;
      readonly targetCountry?: string;
    };
    readonly platforms?: readonly PlatformId.Type[];
  } = {
    'options': {
      'count': opts.count,
      'seed': opts.seed,
      ...(opts.blankFillRate !== undefined ? { 'blankFillRate': opts.blankFillRate } : {}),
      ...(opts.targetCountry !== undefined ? { 'targetCountry': opts.targetCountry } : {})
    },
    ...(opts.platforms !== undefined ? { 'platforms': opts.platforms } : {})
  };
  const bundle = await Generators.generateBundle(generatorInput);

  const sources: SourcePayload.Type[] = bundle.map((exp) => ({
    'fileId': `${exp.platform}-cfg-e2e-${opts.seed}`,
    'fileName': exp.filename,
    'formatHint': exp.format as SourcePayload.FormatHintType,
    'mimeType': exp.mimeType.length > 0 ? exp.mimeType : null,
    'sizeBytes': exp.bytes.byteLength,
    'source': new Blob([bytesBlobPart(exp.bytes)]),
    'uploadedAt': Date.now()
  }));

  return runIngest({ 'sources': sources });
}

// ── targetCountry: 'DE' (present in GEO_TABLE) ───────────────────────────────

test('targetCountry=DE — majority of geo buckets carry DE with non-0000 geohash', async () => {
  const { metrics } = await bundleIngest({ 'count': 200, 'seed': 1337, 'targetCountry': 'DE' });

  const buckets = Object.values(metrics);
  assert.ok(buckets.length > 0, 'at least one bucket must be produced');

  const countryBuckets = buckets.filter((b) => b.dimensionKey.country === 'DE');
  const nonCountryBuckets = buckets.filter((b) => b.dimensionKey.country !== 'DE');

  // Use totalCount weights so that large-volume buckets drive the fraction.
  const deWeight = countryBuckets.reduce((s, b) => s + b.counters.totalCount, 0);
  const otherWeight = nonCountryBuckets.reduce((s, b) => s + b.counters.totalCount, 0);
  const totalWeight = deWeight + otherWeight;

  assert.ok(
    totalWeight > 0,
    'total weighted count must be > 0'
  );

  const deFraction = deWeight / totalWeight;
  assert.ok(
    deFraction > 0.5,
    `DE fraction ${deFraction.toFixed(3)} should be > 0.5 (80% target bias → expect majority)`
  );

  // All DE buckets should carry a non-'000' geohash (centroid yields real coords).
  for (const b of countryBuckets) {
    assert.notEqual(
      b.dimensionKey.geohash,
      '000',
      `DE bucket geohash must not be '000', got '${b.dimensionKey.geohash}'`
    );
  }
});

// ── targetCountry: 'ZW' (absent from GEO_TABLE, present in CountryCentroid) ──

test('targetCountry=ZW — synthesised centroid produces ZW buckets with non-0000 geohash', async () => {
  const { metrics } = await bundleIngest({ 'count': 200, 'seed': 1337, 'targetCountry': 'ZW' });

  const buckets = Object.values(metrics);
  assert.ok(buckets.length > 0, 'at least one bucket must be produced');

  const zwBuckets = buckets.filter((b) => b.dimensionKey.country === 'ZW');

  // Affiliate generators pick geo from pickGeo → synthesised ZW entry; ad platforms
  // also bias 80 % toward ZW but produce a synthesised entry (blank city/region).
  // After ingest the country is decoded from the synthesised row → 'ZW' buckets appear.
  assert.ok(
    zwBuckets.length > 0,
    'at least one ZW bucket should be produced when targetCountry=ZW'
  );

  const zwWeight = zwBuckets.reduce((s, b) => s + b.counters.totalCount, 0);
  const totalWeight = Object.values(metrics).reduce((s, b) => s + b.counters.totalCount, 0);

  assert.ok(totalWeight > 0, 'total weighted count must be > 0');

  const zwFraction = zwWeight / totalWeight;
  assert.ok(
    zwFraction > 0.5,
    `ZW fraction ${zwFraction.toFixed(3)} should be > 0.5 (80% target bias → expect majority)`
  );

  for (const b of zwBuckets) {
    assert.notEqual(
      b.dimensionKey.geohash,
      '000',
      `ZW bucket geohash must not be '000', got '${b.dimensionKey.geohash}'`
    );
  }
});

// ── blankFillRate: 0.0 → optional fields nearly always populated ──────────────

test('blankFillRate=0.0 — optional fields populated in ≥ 90% of rows', async () => {
  // Use Everflow (affiliate): plain CSV with clear optional geo columns.
  const bundle = await Generators.generateBundle({
    'options': { 'blankFillRate': 0.0, 'count': 200, 'seed': 1337 },
    'platforms': ['everflow']
  });

  const exp = bundle[0];
  assert.ok(exp !== undefined, 'Everflow export must be present');

  // Parse CSV text — first row is the header.
  const text = exp.text ?? new TextDecoder().decode(exp.bytes);
  const lines = text.split('\n').filter((l) => l.trim().length > 0);
  assert.ok(lines.length > 1, 'CSV must have header + data rows');

  const headers = lines[0]?.split(',').map((h) => h.trim().replace(/^"|"$/g, '')) ?? [];

  // Optional geo columns present in Everflow.
  const optionalCols = ['Country', 'Region (State)', 'City', 'Zip'];
  const colIndices = optionalCols.map((col) => headers.indexOf(col));

  // Verify at least one of the optional columns exists in the CSV.
  assert.ok(
    colIndices.some((i) => i >= 0),
    `At least one of ${optionalCols.join(', ')} must be present in headers`
  );

  const dataLines = lines.slice(1);
  let total = 0;
  let nonEmpty = 0;

  for (const line of dataLines) {
    const cells = line.split(',');
    for (const idx of colIndices) {
      if (idx >= 0) {
        total += 1;
        const cell = cells[idx]?.trim().replace(/^"|"$/g, '') ?? '';
        if (cell.length > 0) {
          nonEmpty += 1;
        }
      }
    }
  }

  assert.ok(total > 0, 'must have examined at least one optional cell');
  const populatedFraction = nonEmpty / total;
  assert.ok(
    populatedFraction >= 0.9,
    `With blankFillRate=0.0, optional fields populated fraction ${populatedFraction.toFixed(3)} should be ≥ 0.90`
  );
});

// ── blankFillRate: 0.8 → optional fields mostly empty ────────────────────────

test('blankFillRate=0.8 — optional fields empty in ≥ 60% of rows', async () => {
  const bundle = await Generators.generateBundle({
    'options': { 'blankFillRate': 0.8, 'count': 200, 'seed': 1337 },
    'platforms': ['everflow']
  });

  const exp = bundle[0];
  assert.ok(exp !== undefined, 'Everflow export must be present');

  const text = exp.text ?? new TextDecoder().decode(exp.bytes);
  const lines = text.split('\n').filter((l) => l.trim().length > 0);
  assert.ok(lines.length > 1, 'CSV must have header + data rows');

  const headers = lines[0]?.split(',').map((h) => h.trim().replace(/^"|"$/g, '')) ?? [];

  const optionalCols = ['Country', 'Region (State)', 'City', 'Zip'];
  const colIndices = optionalCols.map((col) => headers.indexOf(col));

  assert.ok(
    colIndices.some((i) => i >= 0),
    `At least one of ${optionalCols.join(', ')} must be present in headers`
  );

  const dataLines = lines.slice(1);
  let total = 0;
  let empty = 0;

  for (const line of dataLines) {
    const cells = line.split(',');
    for (const idx of colIndices) {
      if (idx >= 0) {
        total += 1;
        const cell = cells[idx]?.trim().replace(/^"|"$/g, '') ?? '';
        if (cell.length === 0) {
          empty += 1;
        }
      }
    }
  }

  assert.ok(total > 0, 'must have examined at least one optional cell');
  const emptyFraction = empty / total;
  assert.ok(
    emptyFraction >= 0.6,
    `With blankFillRate=0.8, optional fields empty fraction ${emptyFraction.toFixed(3)} should be ≥ 0.60`
  );
});

// ── Default preservation: no config → byte-identical output ──────────────────

test('default preservation — no config produces byte-identical output on the same seed', async () => {
  const opts = { 'count': 50, 'seed': 9999 };

  const [bundleA, bundleB] = await Promise.all([
    Generators.generateBundle({ 'options': opts }),
    Generators.generateBundle({ 'options': opts })
  ]);

  assert.equal(bundleA.length, bundleB.length, 'both bundles must have the same number of exports');

  for (let i = 0; i < bundleA.length; i += 1) {
    const a = bundleA[i];
    const b = bundleB[i];
    if (a === undefined || b === undefined) {
      continue;
    }
    assert.equal(a.platform, b.platform, `export[${String(i)}] platform must match`);
    assert.equal(a.bytes.byteLength, b.bytes.byteLength, `export[${String(i)}] byte length must match for ${a.platform}`);

    for (let j = 0; j < a.bytes.byteLength; j += 1) {
      if (a.bytes[j] !== b.bytes[j]) {
        assert.fail(
          `export[${String(i)}] (${a.platform}): byte mismatch at position ${String(j)}`
        );
      }
    }
  }
});
