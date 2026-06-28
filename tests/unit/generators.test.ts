/**
 * generators.test.ts — behavioral regression tests over the public Generators API.
 * Tests cover happy/edge/error paths, determinism, format validity,
 * chaos observability, gzip, and the three planted findings in the demo bundle.
 *
 * Run: npx tsx --test tests/unit/generators.test.ts
 */

import assert from 'node:assert/strict';
import { test } from 'node:test';

import Papa from 'papaparse';

import { Options } from '../../src/generators/internal/Options.js';
import { Scenario } from '../../src/generators/scenario/Scenario.js';
import { Geohash } from '../../src/dimensions/geohash.js';
import { Generators } from '../../src/generators/index.js';

// ── Helpers ───────────────────────────────────────────────────────────────────

const EXPECTED_IDS = [
  'cake',
  'everflow',
  'google',
  'highlevel',
  'hubspot',
  'klaviyo',
  'mailchimp',
  'meta',
  'redtrack',
  'taboola',
  'tiktok',
  'tune'
];

const FORMAT_EXT = {
  'csv': 'csv',
  'json': 'json',
  'ndjson': 'ndjson'
};

// ── Basic API surface ─────────────────────────────────────────────────────────

test('listPlatforms returns exactly 12 entries', () => {
  const platforms = Generators.listPlatforms();
  assert.equal(platforms.length, 12);
});

test('listPlatforms ids match all 12 expected platform ids', () => {
  const platforms = Generators.listPlatforms();
  const ids = platforms.map((p) => {
    return p.id;
  }).sort();
  assert.deepEqual(ids, EXPECTED_IDS);
});

test('listPlatforms entries each have baseFilename, format, id, label, recordTypes', () => {
  const platforms = Generators.listPlatforms();
  for (let i = 0; i < platforms.length; i += 1) {
    const p = platforms[i];
    assert.ok(p !== undefined, `entry ${String(i)} exists`);
    assert.ok(typeof p.baseFilename === 'string' && p.baseFilename.length > 0, `${p.id} has baseFilename`);
    assert.ok(p.format === 'csv' || p.format === 'json' || p.format === 'ndjson', `${p.id} has valid format`);
    assert.ok(typeof p.label === 'string' && p.label.length > 0, `${p.id} has label`);
    assert.ok(Array.isArray(p.recordTypes) && p.recordTypes.length > 0, `${p.id} has recordTypes`);
  }
});

// ── generateExport: all 12 platforms ─────────────────────────────────────────

test('generateExport succeeds for all 12 platforms', async () => {
  for (let i = 0; i < EXPECTED_IDS.length; i += 1) {
    const id = EXPECTED_IDS[i];
    assert.ok(id !== undefined, `id ${String(i)} defined`);
    const result = await Generators.generateExport({
      'options': { 'count': 20, 'platform': id, 'seed': 42 }
    });
    assert.ok(result.bytes.length > 0, `${id}: bytes non-empty`);
    assert.equal(result.platform, id);
    assert.ok(result.rowCount >= 0, `${id}: rowCount >= 0`);
  }
});

test('generateExport filename extension matches format', async () => {
  const platforms = Generators.listPlatforms();
  for (let i = 0; i < platforms.length; i += 1) {
    const p = platforms[i];
    assert.ok(p !== undefined);
    const result = await Generators.generateExport({
      'options': { 'count': 5, 'platform': p.id, 'seed': 1 }
    });
    const expectedExt = FORMAT_EXT[p.format];
    assert.ok(
      result.filename.endsWith(`.${expectedExt}`),
      `${p.id}: filename ${result.filename} ends with .${expectedExt}`
    );
  }
});

// ── Determinism ───────────────────────────────────────────────────────────────

test('generateExport is deterministic: same options produce byte-identical output', async () => {
  const opts = { 'chaos': 0.3, 'count': 50, 'platform': 'everflow', 'seed': 999 };
  const a = await Generators.generateExport({ 'options': opts });
  const b = await Generators.generateExport({ 'options': opts });
  assert.ok(
    Buffer.from(a.bytes).equals(Buffer.from(b.bytes)),
    'bytes are byte-identical across two calls with same seed'
  );
});

test('generateExport different seeds produce different bytes', async () => {
  const a = await Generators.generateExport({ 'options': { 'count': 30, 'platform': 'meta', 'seed': 1 } });
  const b = await Generators.generateExport({ 'options': { 'count': 30, 'platform': 'meta', 'seed': 2 } });
  assert.ok(
    !Buffer.from(a.bytes).equals(Buffer.from(b.bytes)),
    'different seeds produce different bytes'
  );
});

// ── Configurable count ────────────────────────────────────────────────────────

test('larger count yields more rows for Everflow', async () => {
  const small = await Generators.generateExport({ 'options': { 'count': 20, 'platform': 'everflow', 'seed': 77 } });
  const large = await Generators.generateExport({ 'options': { 'count': 200, 'platform': 'everflow', 'seed': 77 } });
  assert.ok(large.rowCount > small.rowCount, `large (${String(large.rowCount)}) > small (${String(small.rowCount)})`);
});

// ── Format validity ───────────────────────────────────────────────────────────

test('Meta CSV export parses with papaparse and has expected vendor columns', async () => {
  const result = await Generators.generateExport({ 'options': { 'count': 30, 'platform': 'meta', 'seed': 42 } });
  assert.ok(result.text !== null, 'text is not null');
  const parsed = Papa.parse(result.text, { 'header': true });
  assert.ok(parsed.data.length > 0, 'has parsed rows');
  const firstRow = parsed.data[0];
  assert.ok(firstRow !== null && typeof firstRow === 'object', 'first row is an object');
  const row = firstRow as Record<string, unknown>;
  assert.ok('Campaign name' in row, 'has Campaign name column');
  assert.ok('Results' in row, 'has Results column');
  assert.ok('Amount spent (USD)' in row, 'has Amount spent column');
});

test('Everflow CSV export parses with papaparse and has expected vendor columns', async () => {
  const result = await Generators.generateExport({ 'options': { 'count': 30, 'platform': 'everflow', 'seed': 42 } });
  assert.ok(result.text !== null);
  const parsed = Papa.parse(result.text, { 'header': true });
  assert.ok(parsed.data.length > 0);
  const firstRow = parsed.data[0];
  assert.ok(firstRow !== null && typeof firstRow === 'object');
  const row = firstRow as Record<string, unknown>;
  assert.ok('Status' in row, 'has Status column');
  assert.ok('Sub3' in row, 'has Sub3 column');
  assert.ok('Payout' in row, 'has Payout column');
});

test('Taboola JSON export has results array envelope', async () => {
  const result = await Generators.generateExport({ 'options': { 'count': 20, 'platform': 'taboola', 'seed': 42 } });
  assert.ok(result.text !== null, 'text present');
  const parsed: unknown = JSON.parse(result.text);
  assert.ok(parsed !== null && typeof parsed === 'object', 'parsed is object');
  const obj = parsed as Record<string, unknown>;
  assert.ok('results' in obj, 'has results key');
  assert.ok(Array.isArray(obj['results']), 'results is array');
  assert.ok((obj['results'] as unknown[]).length > 0, 'results has entries');
});

test('TUNE JSON export has nested response.data.data envelope with Stat objects', async () => {
  const result = await Generators.generateExport({ 'options': { 'count': 20, 'platform': 'tune', 'seed': 42 } });
  assert.ok(result.text !== null, 'text present');
  const parsed: unknown = JSON.parse(result.text);
  assert.ok(parsed !== null && typeof parsed === 'object');
  const root = parsed as Record<string, unknown>;
  assert.ok('response' in root, 'has response');
  const resp = root['response'] as Record<string, unknown>;
  assert.ok('data' in resp, 'response has data');
  const data = resp['data'] as Record<string, unknown>;
  assert.ok('data' in data, 'data has data array');
  assert.ok(Array.isArray(data['data']), 'data.data is array');
  const rows = data['data'] as unknown[];
  assert.ok(rows.length > 0, 'has rows');
  const firstRow = rows[0] as Record<string, unknown>;
  assert.ok('Stat' in firstRow, 'first row has Stat key');
  const stat = firstRow['Stat'] as Record<string, unknown>;
  assert.ok('conversion_status' in stat || 'datetime' in stat, 'Stat has expected keys');
});

test('RedTrack NDJSON export: every non-empty line parses as JSON', async () => {
  const result = await Generators.generateExport({ 'options': { 'count': 20, 'platform': 'redtrack', 'seed': 42 } });
  assert.ok(result.text !== null, 'text present');
  const lines = result.text.split('\n').filter((line) => {
    return line.trim().length > 0;
  });
  assert.ok(lines.length > 0, 'has lines');
  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i];
    assert.ok(line !== undefined, `line ${String(i)} defined`);
    let parsed: unknown;
    try {
      parsed = JSON.parse(line);
    } catch {
      assert.fail(`line ${String(i)} is not valid JSON: ${line.slice(0, 80)}`);
    }
    assert.ok(parsed !== null && typeof parsed === 'object', `line ${String(i)} is an object`);
  }
});

// ── Chaos observability ───────────────────────────────────────────────────────

test('CSV export at chaos=0.25 has at least one empty or missing cell', async () => {
  const result = await Generators.generateExport({
    'options': { 'chaos': 0.25, 'count': 150, 'platform': 'hubspot', 'seed': 1337 }
  });
  assert.ok(result.text !== null, 'text present');
  const parsed = Papa.parse<Record<string, string>>(result.text, { 'header': true });
  const fields = parsed.meta.fields ?? [];
  let foundEmpty = false;
  for (let ri = 0; ri < parsed.data.length; ri += 1) {
    const row = parsed.data[ri];
    if (row === undefined) {
      continue;
    }
    for (let fi = 0; fi < fields.length; fi += 1) {
      const field = fields[fi];
      if (field !== undefined && (row[field] === '' || row[field] === undefined)) {
        foundEmpty = true;
        break;
      }
    }
    if (foundEmpty) {
      break;
    }
  }
  assert.ok(foundEmpty, 'at least one empty/missing cell found — chaos is observable');
});

// ── Gzip ─────────────────────────────────────────────────────────────────────

test('gzip=true produces gzip magic bytes, gzipped=true, text=null', async () => {
  const result = await Generators.generateExport({
    'options': { 'count': 10, 'gzip': true, 'platform': 'meta', 'seed': 42 }
  });
  assert.equal(result.gzipped, true);
  assert.equal(result.text, null);
  assert.ok(result.bytes.length > 0, 'bytes non-empty');
  assert.equal(result.bytes[0], 0x1f, 'first byte is 0x1f (gzip magic)');
  assert.equal(result.bytes[1], 0x8b, 'second byte is 0x8b (gzip magic)');
  assert.ok(result.filename.endsWith('.gz'), 'filename has .gz suffix');
});

test('gzip=false produces text (not null) and no .gz suffix', async () => {
  const result = await Generators.generateExport({
    'options': { 'count': 10, 'gzip': false, 'platform': 'meta', 'seed': 42 }
  });
  assert.equal(result.gzipped, false);
  assert.ok(result.text !== null, 'text is present');
  assert.ok(!result.filename.endsWith('.gz'), 'filename has no .gz suffix');
});

// ── generateBundle ────────────────────────────────────────────────────────────

test('generateBundle returns 12 exports by default', async () => {
  const bundle = await Generators.generateBundle({});
  assert.equal(bundle.length, 12, '12 exports in bundle');
});

test('generateBundle respects platforms subset', async () => {
  const bundle = await Generators.generateBundle({
    'options': { 'count': 5 },
    'platforms': ['meta', 'everflow']
  });
  assert.equal(bundle.length, 2);
  const ids = bundle.map((e) => {
    return e.platform;
  }).sort();
  assert.deepEqual(ids, ['everflow', 'meta']);
});

test('generateBundle is deterministic across calls', async () => {
  const a = await Generators.generateBundle({ 'options': { 'count': 50, 'seed': 1337 } });
  const b = await Generators.generateBundle({ 'options': { 'count': 50, 'seed': 1337 } });
  assert.equal(a.length, b.length, 'same length');
  for (let i = 0; i < a.length; i += 1) {
    const ea = a[i];
    const eb = b[i];
    assert.ok(ea !== undefined && eb !== undefined);
    assert.ok(
      Buffer.from(ea.bytes).equals(Buffer.from(eb.bytes)),
      `${ea.platform} bytes are identical`
    );
  }
});

// ── Planted findings ──────────────────────────────────────────────────────────
// Bundle at seed=1337, count=500 (generateBundle defaults) surfaces all 3 findings.

test('Finding 1 — rotten publisher: Everflow rows with rottenPublisherSubid are < 10% Approved', async () => {
  // Recreate the scenario with the same options the bundle uses by default.
  const resolved = Options.resolve({ 'options': { 'count': 500 } });
  const scenario = Scenario.create({ 'options': resolved });
  const { rottenPublisherSubid } = scenario;

  const bundle = await Generators.generateBundle({});
  const evExport = bundle.find((e) => {
    return e.platform === 'everflow';
  });
  assert.ok(evExport !== undefined, 'Everflow export in bundle');
  assert.ok(evExport.text !== null, 'Everflow text present');

  const parsed = Papa.parse<Record<string, string>>(evExport.text, { 'header': true });
  const rottenRows = parsed.data.filter((row) => {
    return row['Sub3'] === rottenPublisherSubid;
  });
  assert.ok(rottenRows.length > 0, `rotten rows found (subid=${rottenPublisherSubid})`);

  const approvedCount = rottenRows.filter((row) => {
    return row['Status'] === 'Approved';
  }).length;
  const approvedRatio = approvedCount / rottenRows.length;
  assert.ok(
    approvedRatio < 0.1,
    `rotten publisher Approved ratio is ${approvedRatio.toFixed(3)} — expected < 0.10`
  );
});

test('Finding 2 — geo×daypart: HubSpot AZ avg Deal Value > non-AZ avg Deal Value', async () => {
  const bundle = await Generators.generateBundle({});
  const hsExport = bundle.find((e) => {
    return e.platform === 'hubspot';
  });
  assert.ok(hsExport !== undefined, 'HubSpot export in bundle');
  assert.ok(hsExport.text !== null, 'HubSpot text present');

  const parsed = Papa.parse<Record<string, string>>(hsExport.text, { 'header': true });
  const azRows = parsed.data.filter((row) => {
    return row['State/Region'] === 'AZ';
  });
  const nonAzRows = parsed.data.filter((row) => {
    return row['State/Region'] !== 'AZ' && row['State/Region'] !== undefined && row['State/Region'] !== '';
  });
  assert.ok(azRows.length > 0, 'AZ rows present');
  assert.ok(nonAzRows.length > 0, 'non-AZ rows present');

  const avgDeal = (rows: Record<string, string>[]): number => {
    let sum = 0;
    let count = 0;
    for (let i = 0; i < rows.length; i += 1) {
      const row = rows[i];
      if (row === undefined) {
        continue;
      }
      const val = parseFloat(row['Deal Value'] ?? '');
      if (!isNaN(val)) {
        sum += val;
        count += 1;
      }
    }
    return count > 0 ? sum / count : 0;
  };

  const azAvg = avgDeal(azRows);
  const nonAzAvg = avgDeal(nonAzRows);
  assert.ok(
    azAvg > nonAzAvg,
    `AZ avg deal ${azAvg.toFixed(2)} > non-AZ avg deal ${nonAzAvg.toFixed(2)}`
  );
});

test('Finding 3 — lying campaign: Meta lying campaign Results ≥ 3× a genuine campaign', async () => {
  const resolved = Options.resolve({ 'options': { 'count': 500 } });
  const scenario = Scenario.create({ 'options': resolved });
  const { lyingCampaignId } = scenario;

  const bundle = await Generators.generateBundle({});
  const metaExport = bundle.find((e) => {
    return e.platform === 'meta';
  });
  assert.ok(metaExport !== undefined, 'Meta export in bundle');
  assert.ok(metaExport.text !== null, 'Meta text present');

  const parsed = Papa.parse<Record<string, string>>(metaExport.text, { 'header': true });

  // Sum Results per campaign id.
  const resultsByCampaign: Map<string, number> = new Map();
  for (let i = 0; i < parsed.data.length; i += 1) {
    const row = parsed.data[i];
    if (row === undefined) {
      continue;
    }
    const campId = row['Campaign ID'] ?? '';
    if (campId === '') {
      continue;
    }
    const rawResults = parseFloat(row['Results'] ?? '');
    const results = isNaN(rawResults) ? 0 : rawResults;
    const prior = resultsByCampaign.get(campId) ?? 0;
    resultsByCampaign.set(campId, prior + results);
  }

  const lyingTotal = resultsByCampaign.get(lyingCampaignId) ?? 0;
  assert.ok(lyingTotal > 0, `lying campaign Results sum is ${String(lyingTotal)} > 0`);

  // Find a genuine Meta campaign (not the lying one) to compare.
  const metaCampaigns = scenario.campaignsForPlatform('meta');
  let genuineTotal = 0;
  for (let i = 0; i < metaCampaigns.length; i += 1) {
    const c = metaCampaigns[i];
    if (c === undefined || c.campaignId === lyingCampaignId) {
      continue;
    }
    const total = resultsByCampaign.get(c.campaignId) ?? 0;
    if (total > genuineTotal) {
      genuineTotal = total;
    }
  }

  assert.ok(
    genuineTotal > 0,
    `found a genuine campaign with Results sum ${String(genuineTotal)} > 0`
  );
  assert.ok(
    lyingTotal >= genuineTotal * 3,
    `lying (${String(lyingTotal)}) ≥ 3× best genuine (${String(genuineTotal)})`
  );
});

// ── Per-source format override ────────────────────────────────────────────────

test('generateExport format override: Meta as json parses as JSON array', async () => {
  const result = await Generators.generateExport({
    'options': { 'count': 10, 'format': 'json', 'platform': 'meta', 'seed': 42 }
  });
  assert.equal(result.format, 'json', 'format is json');
  assert.ok(result.filename.endsWith('.json'), `filename ends with .json: ${result.filename}`);
  assert.ok(result.text !== null, 'text present');
  const parsed: unknown = JSON.parse(result.text);
  assert.ok(Array.isArray(parsed), 'parsed as JSON array');
  assert.ok((parsed as unknown[]).length > 0, 'array has rows');
});

test('generateExport format override: Everflow (native csv) as ndjson produces valid ndjson', async () => {
  const result = await Generators.generateExport({
    'options': { 'count': 10, 'format': 'ndjson', 'platform': 'everflow', 'seed': 42 }
  });
  assert.equal(result.format, 'ndjson');
  assert.ok(result.filename.endsWith('.ndjson'));
  assert.ok(result.text !== null);
  const lines = result.text.split('\n').filter((l) => l.trim().length > 0);
  assert.ok(lines.length > 0, 'has ndjson lines');
  JSON.parse(lines[0] ?? '{}'); // must not throw
});

test('generateExport with no format override uses native platform format', async () => {
  const result = await Generators.generateExport({
    'options': { 'count': 5, 'platform': 'redtrack', 'seed': 1 }
  });
  assert.equal(result.format, 'ndjson', 'redtrack native format is ndjson');
});

// ── plan() ────────────────────────────────────────────────────────────────────

test('plan splits 1000 across 3 sources at 50/30/20 → [500,300,200] summing exactly', () => {
  const result = Generators.plan({
    'selections': [
      { 'format': 'csv', 'platform': 'meta', 'weightPct': 50 },
      { 'format': 'csv', 'platform': 'google', 'weightPct': 30 },
      { 'format': 'csv', 'platform': 'tiktok', 'weightPct': 20 }
    ],
    'totalCount': 1000
  });
  assert.equal(result.length, 3);
  assert.equal(result[0]?.count, 500);
  assert.equal(result[1]?.count, 300);
  assert.equal(result[2]?.count, 200);
  const total = result.reduce((s, r) => s + r.count, 0);
  assert.equal(total, 1000, 'counts sum exactly to totalCount');
});

test('plan normalizes weights that do not sum to 100', () => {
  const result = Generators.plan({
    'selections': [
      { 'format': 'csv', 'platform': 'meta', 'weightPct': 2 },
      { 'format': 'csv', 'platform': 'google', 'weightPct': 3 }
    ],
    'totalCount': 100
  });
  const total = result.reduce((s, r) => s + r.count, 0);
  assert.equal(total, 100, 'counts sum exactly to 100');
});

test('plan with empty selections returns empty array', () => {
  const result = Generators.plan({ 'selections': [], 'totalCount': 100 });
  assert.equal(result.length, 0);
});

// ── stream() ─────────────────────────────────────────────────────────────────

/** Drains a ReadableStream<Uint8Array> to a single concatenated Uint8Array. */
const drainStream = async (rs: ReadableStream<Uint8Array>): Promise<Uint8Array> => {
  const chunks: Uint8Array[] = [];
  const reader = rs.getReader();
  let done = false;
  while (!done) {
    const result = await reader.read();
    if (result.done) {
      done = true;
    } else {
      chunks.push(result.value);
    }
  }
  const total = chunks.reduce((n, c) => n + c.length, 0);
  const out = new Uint8Array(total);
  let off = 0;
  for (const c of chunks) {
    out.set(c, off);
    off += c.length;
  }
  return out;
};

/** Decompresses a gzip Uint8Array via DecompressionStream. */
const gunzip = async (bytes: Uint8Array): Promise<string> => {
  const ds = new DecompressionStream('gzip');
  const writer = ds.writable.getWriter();
  await writer.write(bytes);
  await writer.close();
  const chunks: Uint8Array[] = [];
  const reader = ds.readable.getReader();
  let done = false;
  while (!done) {
    const result = await reader.read();
    if (result.done) {
      done = true;
    } else {
      chunks.push(result.value);
    }
  }
  const total = chunks.reduce((n, c) => n + c.length, 0);
  const buf = new Uint8Array(total);
  let off = 0;
  for (const c of chunks) { buf.set(c, off); off += c.length; }
  return new TextDecoder().decode(buf);
};

test('stream csv: drains to valid CSV with header and data rows', async () => {
  const rs = Generators.stream({
    'options': { 'chaos': 0, 'count': 5, 'format': 'csv', 'gzip': false, 'platform': 'meta', 'seed': 42 }
  });
  const bytes = await drainStream(rs);
  const text = new TextDecoder().decode(bytes);
  const lines = text.split('\r\n').filter((l) => l.length > 0);
  assert.ok(lines.length >= 2, 'at least header + 1 data line');
  assert.ok(lines[0]?.includes(','), 'header line has commas');
});

test('stream json: drains to valid JSON array for non-envelope platform (meta)', async () => {
  const rs = Generators.stream({
    'options': { 'chaos': 0, 'count': 5, 'format': 'json', 'gzip': false, 'platform': 'meta', 'seed': 42 }
  });
  const bytes = await drainStream(rs);
  const text = new TextDecoder().decode(bytes);
  const parsed: unknown = JSON.parse(text);
  assert.ok(Array.isArray(parsed), 'parsed as JSON array');
  assert.ok((parsed as unknown[]).length > 0, 'array has rows');
});

test('stream json: taboola produces results envelope', async () => {
  const rs = Generators.stream({
    'options': { 'chaos': 0, 'count': 5, 'format': 'json', 'gzip': false, 'platform': 'taboola', 'seed': 42 }
  });
  const bytes = await drainStream(rs);
  const text = new TextDecoder().decode(bytes);
  const parsed = JSON.parse(text) as Record<string, unknown>;
  assert.ok('results' in parsed, 'has results key');
  assert.ok(Array.isArray(parsed['results']), 'results is array');
});

test('stream ndjson: each line is valid JSON', async () => {
  const rs = Generators.stream({
    'options': { 'chaos': 0, 'count': 5, 'format': 'ndjson', 'gzip': false, 'platform': 'redtrack', 'seed': 42 }
  });
  const bytes = await drainStream(rs);
  const text = new TextDecoder().decode(bytes);
  const lines = text.split('\n').filter((l) => l.trim().length > 0);
  assert.ok(lines.length > 0, 'has ndjson lines');
  for (const line of lines) {
    const parsed: unknown = JSON.parse(line);
    assert.ok(parsed !== null && typeof parsed === 'object', 'each line is an object');
  }
});

test('stream gzip=true: output starts with 0x1f 0x8b and decompresses to valid JSON', async () => {
  const rs = Generators.stream({
    'options': { 'chaos': 0, 'count': 5, 'format': 'json', 'gzip': true, 'platform': 'meta', 'seed': 42 }
  });
  const bytes = await drainStream(rs);
  assert.equal(bytes[0], 0x1f, 'first byte is 0x1f (gzip magic)');
  assert.equal(bytes[1], 0x8b, 'second byte is 0x8b (gzip magic)');
  const text = await gunzip(bytes);
  const parsed: unknown = JSON.parse(text);
  assert.ok(Array.isArray(parsed), 'decompressed content parses as JSON array');
});

test('fileInfo returns correct filename and mimeType for csv non-gzip', () => {
  const info = Generators.fileInfo({ 'format': 'csv', 'gzip': false, 'platform': 'meta' });
  assert.ok(info.filename.endsWith('.csv'), `filename: ${info.filename}`);
  assert.equal(info.mimeType, 'text/csv');
});

test('fileInfo returns application/gzip mimeType and .gz suffix when gzip=true', () => {
  const info = Generators.fileInfo({ 'format': 'json', 'gzip': true, 'platform': 'taboola' });
  assert.ok(info.filename.endsWith('.json.gz'), `filename: ${info.filename}`);
  assert.equal(info.mimeType, 'application/gzip');
});

// ── Lead geo divergence ───────────────────────────────────────────────────────
// HubSpot and HighLevel lead records must carry Latitude/Longitude that:
//   (a) differ from the click's city centroid by > 0.001° in at least one dimension
//       so the TripsLayer animation is not filtered as degenerate, AND
//   (b) remain within the same geohash-4 cell as the centroid so pocket
//       assignment in the ingest pipeline is unchanged.

test('HubSpot lead Latitude/Longitude: motion visible (> 0.001°) and same geohash-4 cell as city centroid', async () => {
  const resolved = Options.resolve({ 'options': { 'count': 500 } });
  const scenario = Scenario.create({ 'options': resolved });

  const bundle = await Generators.generateBundle({});
  const hsExport = bundle.find((e) => { return e.platform === 'hubspot'; });
  assert.ok(hsExport !== undefined, 'HubSpot export in bundle');
  assert.ok(hsExport.text !== null, 'HubSpot text present');

  const parsed = Papa.parse<Record<string, string>>(hsExport.text, { 'header': true });
  assert.ok(parsed.data.length > 0, 'has rows');

  let checkedCount = 0;

  for (let i = 0; i < parsed.data.length; i += 1) {
    const row = parsed.data[i];
    if (row === undefined) { continue; }

    const rawLat = parseFloat(row['Latitude'] ?? '');
    const rawLng = parseFloat(row['Longitude'] ?? '');
    if (isNaN(rawLat) || isNaN(rawLng)) { continue; }

    // Recover the click index from Record ID (Record ID = 1_000_000 + personIdx)
    const recordId = parseInt(row['Record ID'] ?? '0', 10);
    const personIdx = recordId - 1_000_000;
    if (personIdx < 0 || personIdx >= scenario.clicks.length) { continue; }

    const click = scenario.clicks[personIdx];
    if (click === undefined) { continue; }
    const geo = scenario.geos[click.geoIdx];
    if (geo === undefined) { continue; }

    // (a) Visible offset: at least one dimension > COORD_EPSILON (0.001).
    const dLat = Math.abs(rawLat - geo.lat);
    const dLng = Math.abs(rawLng - geo.lng);
    assert.ok(
      dLat > 0.001 || dLng > 0.001,
      `row ${String(i)}: offset (${dLat.toFixed(5)}, ${dLng.toFixed(5)}) not visible; ` +
      `lead=(${rawLat.toFixed(5)}, ${rawLng.toFixed(5)}) centroid=(${geo.lat}, ${geo.lng})`
    );

    // (b) Pocket-stable: same geohash-4 cell.
    const centroidGh4 = Geohash.encode(geo.lat, geo.lng, 4);
    const leadGh4 = Geohash.encode(rawLat, rawLng, 4);
    assert.equal(
      leadGh4,
      centroidGh4,
      `row ${String(i)}: lead gh4 ${leadGh4} ≠ centroid gh4 ${centroidGh4} — offset escaped cell`
    );

    checkedCount += 1;
    if (checkedCount >= 20) { break; }
  }

  assert.ok(checkedCount >= 5, `verified ${String(checkedCount)} lead geo rows — need at least 5`);
});

test('HighLevel lead Latitude/Longitude: motion visible and same geohash-4 cell as city centroid', async () => {
  const resolved = Options.resolve({ 'options': { 'count': 500 } });
  const scenario = Scenario.create({ 'options': resolved });

  const bundle = await Generators.generateBundle({});
  const hlExport = bundle.find((e) => { return e.platform === 'highlevel'; });
  assert.ok(hlExport !== undefined, 'HighLevel export in bundle');
  assert.ok(hlExport.text !== null, 'HighLevel text present');

  const parsed = Papa.parse<Record<string, string>>(hlExport.text, { 'header': true });
  assert.ok(parsed.data.length > 0, 'has rows');

  let checkedCount = 0;

  for (let i = 0; i < parsed.data.length; i += 1) {
    const row = parsed.data[i];
    if (row === undefined) { continue; }

    const rawLat = parseFloat(row['Latitude'] ?? '');
    const rawLng = parseFloat(row['Longitude'] ?? '');
    if (isNaN(rawLat) || isNaN(rawLng)) { continue; }

    // Contact Id encodes personIdx as first 8 hex chars (personIdx.toString(16).padStart(8,'0'))
    const contactId = row['Contact Id'] ?? '';
    const hexPart = contactId.slice(0, 4) + contactId.slice(5, 9);
    const personIdx = parseInt(hexPart, 16);
    if (!Number.isFinite(personIdx) || personIdx < 0 || personIdx >= scenario.clicks.length) { continue; }

    const click = scenario.clicks[personIdx];
    if (click === undefined) { continue; }
    const geo = scenario.geos[click.geoIdx];
    if (geo === undefined) { continue; }

    // (a) Visible offset
    const dLat = Math.abs(rawLat - geo.lat);
    const dLng = Math.abs(rawLng - geo.lng);
    assert.ok(
      dLat > 0.001 || dLng > 0.001,
      `HL row ${String(i)}: offset (${dLat.toFixed(5)}, ${dLng.toFixed(5)}) not visible`
    );

    // (b) Pocket-stable
    const centroidGh4 = Geohash.encode(geo.lat, geo.lng, 4);
    const leadGh4 = Geohash.encode(rawLat, rawLng, 4);
    assert.equal(
      leadGh4,
      centroidGh4,
      `HL row ${String(i)}: lead gh4 ${leadGh4} ≠ centroid gh4 ${centroidGh4}`
    );

    checkedCount += 1;
    if (checkedCount >= 20) { break; }
  }

  assert.ok(checkedCount >= 5, `verified ${String(checkedCount)} HL lead geo rows — need at least 5`);
});
