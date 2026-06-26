/**
 * nodes-detection.test.ts — behavioral tests for the W3-1 detection node family.
 *
 * Covers:
 *   IdentifyFormatNode   — detects csv/json/ndjson from MIME signals; detects
 *                          gzip from magic bytes (0x1f 0x8b); routes 'unknown'
 *                          for empty/unrecognisable content.
 *   DecompressOrSkipNode — round-trips gzip → original text; no-ops on csv;
 *                          rejects unknown format.
 *   RouteFormatNode      — dispatches detectedFormat to the correct parser port.
 *   ParseCsvNode         — parses Meta CSV export into state.parsedRows.
 *   ParseJsonNode        — parses Taboola JSON envelope into state.parsedRows.
 *   ParseNdjsonNode      — parses RedTrack NDJSON export into state.parsedRows.
 *
 * Run: npx tsx --test tests/unit/nodes-detection.test.ts
 */

import assert from 'node:assert/strict';
import { test } from 'node:test';

import type { NodeContextType } from '@studnicky/dagonizer';
import { Batch } from '@studnicky/dagonizer';

import { Generators } from '../../src/generators/index.js';
import { DecompressOrSkipNode } from '../../src/nodes/detection/DecompressOrSkipNode.js';
import { IdentifyFormatNode } from '../../src/nodes/detection/IdentifyFormatNode.js';
import { IngestUploadState } from '../../src/nodes/detection/IngestUploadState.js';
import { ParseCsvNode } from '../../src/nodes/detection/ParseCsvNode.js';
import { ParseJsonNode } from '../../src/nodes/detection/ParseJsonNode.js';
import { ParseNdjsonNode } from '../../src/nodes/detection/ParseNdjsonNode.js';
import { RouteFormatNode } from '../../src/nodes/detection/RouteFormatNode.js';

// ── Test context ──────────────────────────────────────────────────────────────

/** Minimal NodeContextType for unit-test node invocation. */
const CONTEXT: NodeContextType = {
  dagName: 'detection-test',
  nodeName: 'test-node',
  outputSchemaValidator: null,
  signal: new AbortController().signal,
  validateOutputs: false,
};

// ── Node runner helpers ───────────────────────────────────────────────────────

async function runIdentify(
  state: IngestUploadState
): Promise<{ port: string; state: IngestUploadState }> {
  const node = new IdentifyFormatNode();
  const routed = await node.execute(Batch.of(state), CONTEXT);
  for (const [port, batch] of routed) {
    const item = batch.row(0);
    return { port, state: item.state };
  }
  throw new Error('IdentifyFormatNode returned no routed batches');
}

async function runDecompress(
  state: IngestUploadState
): Promise<{ port: string; state: IngestUploadState }> {
  const node = new DecompressOrSkipNode();
  const routed = await node.execute(Batch.of(state), CONTEXT);
  for (const [port, batch] of routed) {
    const item = batch.row(0);
    return { port, state: item.state };
  }
  throw new Error('DecompressOrSkipNode returned no routed batches');
}

async function runRoute(
  state: IngestUploadState
): Promise<{ port: string; state: IngestUploadState }> {
  const node = new RouteFormatNode();
  const routed = await node.execute(Batch.of(state), CONTEXT);
  for (const [port, batch] of routed) {
    const item = batch.row(0);
    return { port, state: item.state };
  }
  throw new Error('RouteFormatNode returned no routed batches');
}

async function runParseCsv(
  state: IngestUploadState
): Promise<{ port: string; state: IngestUploadState }> {
  const node = new ParseCsvNode();
  const routed = await node.execute(Batch.of(state), CONTEXT);
  for (const [port, batch] of routed) {
    const item = batch.row(0);
    return { port, state: item.state };
  }
  throw new Error('ParseCsvNode returned no routed batches');
}

async function runParseJson(
  state: IngestUploadState
): Promise<{ port: string; state: IngestUploadState }> {
  const node = new ParseJsonNode();
  const routed = await node.execute(Batch.of(state), CONTEXT);
  for (const [port, batch] of routed) {
    const item = batch.row(0);
    return { port, state: item.state };
  }
  throw new Error('ParseJsonNode returned no routed batches');
}

async function runParseNdjson(
  state: IngestUploadState
): Promise<{ port: string; state: IngestUploadState }> {
  const node = new ParseNdjsonNode();
  const routed = await node.execute(Batch.of(state), CONTEXT);
  for (const [port, batch] of routed) {
    const item = batch.row(0);
    return { port, state: item.state };
  }
  throw new Error('ParseNdjsonNode returned no routed batches');
}

// ── State factory helpers ─────────────────────────────────────────────────────

function stateFromExport(result: {
  bytes: Uint8Array;
  filename: string;
  mimeType: string;
}): IngestUploadState {
  const state = new IngestUploadState();
  state.payload = {
    fileId: 'test-file-001',
    fileName: result.filename,
    formatHint: null,
    mimeType: result.mimeType,
    sizeBytes: result.bytes.length,
    source: new Blob([result.bytes]),
    uploadedAt: 1_000_000,
  };
  return state;
}

// ── IdentifyFormatNode ────────────────────────────────────────────────────────

test('IdentifyFormatNode: Meta (CSV) export routes to csv port', async () => {
  const result = await Generators.generateExport({
    options: { count: 10, platform: 'meta', seed: 42 },
  });
  const state = stateFromExport(result);
  const { port, state: out } = await runIdentify(state);
  assert.equal(port, 'csv');
  assert.equal(out.detectedFormat, 'csv');
});

test('IdentifyFormatNode: Taboola (JSON) export routes to json port', async () => {
  const result = await Generators.generateExport({
    options: { count: 10, platform: 'taboola', seed: 42 },
  });
  const state = stateFromExport(result);
  const { port, state: out } = await runIdentify(state);
  assert.equal(port, 'json');
  assert.equal(out.detectedFormat, 'json');
});

test('IdentifyFormatNode: RedTrack (NDJSON) export routes to ndjson port', async () => {
  const result = await Generators.generateExport({
    options: { count: 10, platform: 'redtrack', seed: 42 },
  });
  const state = stateFromExport(result);
  const { port, state: out } = await runIdentify(state);
  assert.equal(port, 'ndjson');
  assert.equal(out.detectedFormat, 'ndjson');
});

test('IdentifyFormatNode: gzip export detects gzip via magic bytes', async () => {
  const result = await Generators.generateExport({
    options: { count: 10, gzip: true, platform: 'meta', seed: 42 },
  });
  const state = stateFromExport(result);
  const { port, state: out } = await runIdentify(state);
  assert.equal(port, 'gz');
  assert.equal(out.detectedFormat, 'gz');
});

test('IdentifyFormatNode: empty blob with no MIME and no extension routes to unknown', async () => {
  const state = new IngestUploadState();
  state.payload = {
    fileId: 'test-unknown',
    fileName: 'mystery.bin',
    formatHint: null,
    mimeType: null,
    sizeBytes: 0,
    source: new Blob([]),
    uploadedAt: 1_000_000,
  };
  const { port } = await runIdentify(state);
  assert.equal(port, 'unknown');
});

// ── DecompressOrSkipNode ──────────────────────────────────────────────────────

test('DecompressOrSkipNode: gzip decompresses to original text (round-trip)', async () => {
  const plain = await Generators.generateExport({
    options: { count: 10, platform: 'meta', seed: 42 },
  });
  const gzipped = await Generators.generateExport({
    options: { count: 10, gzip: true, platform: 'meta', seed: 42 },
  });
  assert.ok(plain.text !== null, 'expected plain text from generator');
  const state = new IngestUploadState();
  state.payload = {
    fileId: 'test-gzip',
    fileName: 'meta_report.csv.gz',
    formatHint: null,
    mimeType: 'application/gzip',
    sizeBytes: gzipped.bytes.length,
    source: new Blob([gzipped.bytes]),
    uploadedAt: 1_000_000,
  };
  state.detectedFormat = 'gz';
  state.resolvedBlob = new Blob([gzipped.bytes]);
  const { port, state: out } = await runDecompress(state);
  assert.equal(port, 'continue');
  assert.ok(out.resolvedBlob !== null, 'expected decompressed blob');
  const decompressedText = await out.resolvedBlob!.text();
  assert.equal(decompressedText, plain.text);
});

test('DecompressOrSkipNode: CSV format passes through unchanged', async () => {
  const state = new IngestUploadState();
  state.payload = {
    fileId: 'test-csv',
    fileName: 'meta.csv',
    formatHint: null,
    mimeType: 'text/csv',
    sizeBytes: 10,
    source: new Blob(['a,b\n1,2\n']),
    uploadedAt: 1_000_000,
  };
  state.detectedFormat = 'csv';
  state.resolvedBlob = new Blob(['a,b\n1,2\n']);
  const { port } = await runDecompress(state);
  assert.equal(port, 'continue');
});

test('DecompressOrSkipNode: unknown format routes to reject', async () => {
  const state = new IngestUploadState();
  state.payload = {
    fileId: 'test-unknown',
    fileName: 'mystery.bin',
    formatHint: null,
    mimeType: null,
    sizeBytes: 0,
    source: new Blob([]),
    uploadedAt: 1_000_000,
  };
  state.detectedFormat = 'unknown';
  state.resolvedBlob = new Blob([]);
  const { port } = await runDecompress(state);
  assert.equal(port, 'reject');
  assert.ok(state.rejects.length > 0, 'expected a reject capture');
});

// ── RouteFormatNode ───────────────────────────────────────────────────────────

test('RouteFormatNode: csv format routes to csv port', async () => {
  const state = new IngestUploadState();
  state.detectedFormat = 'csv';
  const { port } = await runRoute(state);
  assert.equal(port, 'csv');
});

test('RouteFormatNode: json format routes to json port', async () => {
  const state = new IngestUploadState();
  state.detectedFormat = 'json';
  const { port } = await runRoute(state);
  assert.equal(port, 'json');
});

test('RouteFormatNode: ndjson format routes to ndjson port', async () => {
  const state = new IngestUploadState();
  state.detectedFormat = 'ndjson';
  const { port } = await runRoute(state);
  assert.equal(port, 'ndjson');
});

test('RouteFormatNode: unknown format routes to reject port', async () => {
  const state = new IngestUploadState();
  state.detectedFormat = 'unknown';
  const { port } = await runRoute(state);
  assert.equal(port, 'reject');
});

test('RouteFormatNode: null format routes to reject port', async () => {
  const state = new IngestUploadState();
  state.detectedFormat = null;
  const { port } = await runRoute(state);
  assert.equal(port, 'reject');
});

// ── ParseCsvNode ──────────────────────────────────────────────────────────────

test('ParseCsvNode: Meta CSV export yields parsedRows', async () => {
  const result = await Generators.generateExport({
    options: { count: 10, platform: 'meta', seed: 42 },
  });
  assert.ok(result.text !== null, 'expected text from generator');
  const state = new IngestUploadState();
  state.payload = {
    fileId: 'test-csv-parse',
    fileName: result.filename,
    formatHint: null,
    mimeType: result.mimeType,
    sizeBytes: result.bytes.length,
    source: new Blob([result.bytes]),
    uploadedAt: 1_000_000,
  };
  state.resolvedBlob = new Blob([result.bytes]);
  const { port, state: out } = await runParseCsv(state);
  assert.equal(port, 'success');
  assert.ok(out.parsedRows.length > 0, 'expected at least one parsed row');
  const firstRow = out.parsedRows[0];
  assert.ok(firstRow !== undefined, 'expected first row');
  assert.ok(Object.keys(firstRow).length > 0, 'expected fields in first row');
});

test('ParseCsvNode: missing blob routes to reject', async () => {
  const state = new IngestUploadState();
  state.payload = {
    fileId: 'test-no-blob',
    fileName: 'meta.csv',
    formatHint: null,
    mimeType: 'text/csv',
    sizeBytes: 0,
    source: new Blob([]),
    uploadedAt: 1_000_000,
  };
  // resolvedBlob left null
  const { port } = await runParseCsv(state);
  assert.equal(port, 'reject');
  assert.ok(state.rejects.length > 0, 'expected a reject capture');
});

// ── ParseJsonNode ─────────────────────────────────────────────────────────────

test('ParseJsonNode: Taboola JSON envelope yields parsedRows', async () => {
  const result = await Generators.generateExport({
    options: { count: 10, platform: 'taboola', seed: 42 },
  });
  const state = new IngestUploadState();
  state.payload = {
    fileId: 'test-json-parse',
    fileName: result.filename,
    formatHint: null,
    mimeType: result.mimeType,
    sizeBytes: result.bytes.length,
    source: new Blob([result.bytes]),
    uploadedAt: 1_000_000,
  };
  state.resolvedBlob = new Blob([result.bytes]);
  const { port, state: out } = await runParseJson(state);
  assert.equal(port, 'success');
  assert.ok(out.parsedRows.length > 0, 'expected at least one parsed row');
});

test('ParseJsonNode: invalid JSON routes to reject', async () => {
  const state = new IngestUploadState();
  state.payload = {
    fileId: 'test-bad-json',
    fileName: 'data.json',
    formatHint: null,
    mimeType: 'application/json',
    sizeBytes: 5,
    source: new Blob(['{ bad']),
    uploadedAt: 1_000_000,
  };
  state.resolvedBlob = new Blob(['{ bad']);
  const { port } = await runParseJson(state);
  assert.equal(port, 'reject');
  assert.ok(state.rejects.length > 0, 'expected a reject capture');
});

// ── ParseNdjsonNode ───────────────────────────────────────────────────────────

test('ParseNdjsonNode: RedTrack NDJSON export yields parsedRows', async () => {
  const result = await Generators.generateExport({
    options: { count: 10, platform: 'redtrack', seed: 42 },
  });
  const state = new IngestUploadState();
  state.payload = {
    fileId: 'test-ndjson-parse',
    fileName: result.filename,
    formatHint: null,
    mimeType: result.mimeType,
    sizeBytes: result.bytes.length,
    source: new Blob([result.bytes]),
    uploadedAt: 1_000_000,
  };
  state.resolvedBlob = new Blob([result.bytes]);
  const { port, state: out } = await runParseNdjson(state);
  assert.equal(port, 'success');
  assert.ok(out.parsedRows.length > 0, 'expected at least one parsed row');
});

test('ParseNdjsonNode: invalid NDJSON line routes to reject, valid lines still parsed', async () => {
  const ndjson = '{"a":"1","b":"2"}\nnot-valid-json\n{"c":"3","d":"4"}\n';
  const state = new IngestUploadState();
  state.payload = {
    fileId: 'test-partial-ndjson',
    fileName: 'data.ndjson',
    formatHint: null,
    mimeType: 'application/x-ndjson',
    sizeBytes: ndjson.length,
    source: new Blob([ndjson]),
    uploadedAt: 1_000_000,
  };
  state.resolvedBlob = new Blob([ndjson]);
  const { port, state: out } = await runParseNdjson(state);
  // 2 valid lines → success; 1 reject captured for the invalid line
  assert.equal(port, 'success');
  assert.equal(out.parsedRows.length, 2);
  assert.ok(out.rejects.length > 0, 'expected a reject capture for the invalid line');
});

test('ParseNdjsonNode: all-invalid NDJSON routes to reject', async () => {
  const ndjson = 'not-json\nalso-not-json\n';
  const state = new IngestUploadState();
  state.payload = {
    fileId: 'test-bad-ndjson',
    fileName: 'data.ndjson',
    formatHint: null,
    mimeType: 'application/x-ndjson',
    sizeBytes: ndjson.length,
    source: new Blob([ndjson]),
    uploadedAt: 1_000_000,
  };
  state.resolvedBlob = new Blob([ndjson]);
  const { port } = await runParseNdjson(state);
  assert.equal(port, 'reject');
});
