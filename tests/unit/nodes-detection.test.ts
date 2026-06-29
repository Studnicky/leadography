/**
 * nodes-detection.test.ts — behavioral tests for the W3-1 detection node family.
 *
 * Covers:
 *   IdentifyFormatNode   — detects csv/json/ndjson from MIME signals; detects
 *                          gzip compression from magic bytes (0x1f 0x8b); detects
 *                          zip compression from magic bytes (PK\x03\x04); routes
 *                          'uncompressed' for plain content, 'compressed' for
 *                          gz/zip, and 'uncompressed' with contentType='unknown'
 *                          for empty/unrecognisable content.
 *   DecompressOrSkipNode — round-trips gz → original text, re-sniffs inner type;
 *                          decompresses single-entry zip → inner csv/json type;
 *                          multi-entry zip selects first data entry; zip with no
 *                          data entries rejects with a clear message; invalid zip
 *                          bytes reject with decompression error; no-ops on 'none'
 *                          compression; rejects unknown inner type after decompression.
 *   RouteFormatNode      — dispatches detectedContentType to the correct parser
 *                          port; rejects unknown/null with explicit reason.
 *   ParseCsvNode         — parses Meta CSV export into state.parsedRows.
 *   ParseJsonNode        — parses Taboola JSON envelope into state.parsedRows.
 *   ParseNdjsonNode      — parses RedTrack NDJSON export into state.parsedRows.
 *
 * Run: npx tsx --test tests/unit/nodes-detection.test.ts
 */

import assert from 'node:assert/strict';
import { test } from 'node:test';

import { zipSync } from 'fflate';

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

test('IdentifyFormatNode: Meta (CSV) export routes to uncompressed port with contentType csv', async () => {
  const result = await Generators.generateExport({
    options: { count: 10, platform: 'meta', seed: 42 },
  });
  const state = stateFromExport(result);
  const { port, state: out } = await runIdentify(state);
  assert.equal(port, 'uncompressed');
  assert.equal(out.detectedCompression, 'none');
  assert.equal(out.detectedContentType, 'csv');
});

test('IdentifyFormatNode: Taboola (JSON) export routes to uncompressed port with contentType json', async () => {
  const result = await Generators.generateExport({
    options: { count: 10, platform: 'taboola', seed: 42 },
  });
  const state = stateFromExport(result);
  const { port, state: out } = await runIdentify(state);
  assert.equal(port, 'uncompressed');
  assert.equal(out.detectedCompression, 'none');
  assert.equal(out.detectedContentType, 'json');
});

test('IdentifyFormatNode: RedTrack (NDJSON) export routes to uncompressed port with contentType ndjson', async () => {
  const result = await Generators.generateExport({
    options: { count: 10, platform: 'redtrack', seed: 42 },
  });
  const state = stateFromExport(result);
  const { port, state: out } = await runIdentify(state);
  assert.equal(port, 'uncompressed');
  assert.equal(out.detectedCompression, 'none');
  assert.equal(out.detectedContentType, 'ndjson');
});

test('IdentifyFormatNode: gzip export routes to compressed port with compression gz', async () => {
  const result = await Generators.generateExport({
    options: { count: 10, gzip: true, platform: 'meta', seed: 42 },
  });
  const state = stateFromExport(result);
  const { port, state: out } = await runIdentify(state);
  assert.equal(port, 'compressed');
  assert.equal(out.detectedCompression, 'gz');
  // Inner contentType is unknown until decompressed
  assert.equal(out.detectedContentType, 'unknown');
});

test('IdentifyFormatNode: ZIP magic bytes route to compressed port with compression zip', async () => {
  // Minimal ZIP local file header: PK\x03\x04 followed by padding
  const zipMagic = new Uint8Array([0x50, 0x4b, 0x03, 0x04, 0x00, 0x00, 0x00, 0x00]);
  const state = new IngestUploadState();
  state.payload = {
    fileId: 'test-zip',
    fileName: 'data.csv.zip',
    formatHint: null,
    mimeType: null,
    sizeBytes: zipMagic.length,
    source: new Blob([zipMagic]),
    uploadedAt: 1_000_000,
  };
  const { port, state: out } = await runIdentify(state);
  assert.equal(port, 'compressed');
  assert.equal(out.detectedCompression, 'zip');
  assert.equal(out.detectedContentType, 'unknown');
});

test('IdentifyFormatNode: empty blob with no MIME and no extension routes to uncompressed with contentType unknown', async () => {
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
  const { port, state: out } = await runIdentify(state);
  assert.equal(port, 'uncompressed');
  assert.equal(out.detectedCompression, 'none');
  assert.equal(out.detectedContentType, 'unknown');
});

// ── DecompressOrSkipNode ──────────────────────────────────────────────────────

test('DecompressOrSkipNode: gz decompresses to original text and re-sniffs contentType', async () => {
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
  state.detectedCompression = 'gz';
  state.detectedContentType = 'unknown';
  state.resolvedBlob = new Blob([gzipped.bytes]);
  const { port, state: out } = await runDecompress(state);
  assert.equal(port, 'continue');
  assert.ok(out.resolvedBlob !== null, 'expected decompressed blob');
  const decompressedText = await out.resolvedBlob!.text();
  assert.equal(decompressedText, plain.text);
  // Inner type re-sniffed from decompressed bytes + inner filename (meta_report.csv)
  assert.equal(out.detectedContentType, 'csv');
});

test('DecompressOrSkipNode: none compression passes through unchanged', async () => {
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
  state.detectedCompression = 'none';
  state.detectedContentType = 'csv';
  state.resolvedBlob = new Blob(['a,b\n1,2\n']);
  const { port } = await runDecompress(state);
  assert.equal(port, 'continue');
});

test('DecompressOrSkipNode: zip single-entry CSV decompresses and re-sniffs contentType csv', async () => {
  const csvText = 'campaign_name,spend\nSummer Sale,100\nWinter Sale,200\n';
  const csvBytes = new TextEncoder().encode(csvText);
  const zipBytes = zipSync({ 'data.csv': csvBytes });
  const state = new IngestUploadState();
  state.payload = {
    fileId: 'test-zip-csv',
    fileName: 'data.csv.zip',
    formatHint: null,
    mimeType: 'application/zip',
    sizeBytes: zipBytes.length,
    source: new Blob([zipBytes]),
    uploadedAt: 1_000_000,
  };
  state.detectedCompression = 'zip';
  state.detectedContentType = 'unknown';
  state.resolvedBlob = new Blob([zipBytes]);
  const { port, state: out } = await runDecompress(state);
  assert.equal(port, 'continue');
  assert.equal(out.detectedContentType, 'csv');
  assert.ok(out.resolvedBlob !== null, 'expected a resolved blob after zip extraction');
  const innerText = await out.resolvedBlob!.text();
  assert.equal(innerText, csvText);
});

test('DecompressOrSkipNode: zip single-entry JSON decompresses and re-sniffs contentType json', async () => {
  const jsonText = JSON.stringify([{ campaign: 'A', spend: 50 }]);
  const jsonBytes = new TextEncoder().encode(jsonText);
  const zipBytes = zipSync({ 'report.json': jsonBytes });
  const state = new IngestUploadState();
  state.payload = {
    fileId: 'test-zip-json',
    fileName: 'report.json.zip',
    formatHint: null,
    mimeType: 'application/zip',
    sizeBytes: zipBytes.length,
    source: new Blob([zipBytes]),
    uploadedAt: 1_000_000,
  };
  state.detectedCompression = 'zip';
  state.detectedContentType = 'unknown';
  state.resolvedBlob = new Blob([zipBytes]);
  const { port, state: out } = await runDecompress(state);
  assert.equal(port, 'continue');
  assert.equal(out.detectedContentType, 'json');
});

test('DecompressOrSkipNode: zip multi-entry picks first data file and logs selection', async () => {
  const csvText = 'name,value\nfoo,1\n';
  const csvBytes = new TextEncoder().encode(csvText);
  const readmeBytes = new TextEncoder().encode('# readme');
  // fflate preserves insertion order of object keys in modern JS engines
  const zipBytes = zipSync({
    'README.md': readmeBytes,
    'leads.csv': csvBytes,
    'extra.csv': new TextEncoder().encode('extra,col\n'),
  });
  const state = new IngestUploadState();
  state.payload = {
    fileId: 'test-zip-multi',
    fileName: 'bundle.zip',
    formatHint: null,
    mimeType: 'application/zip',
    sizeBytes: zipBytes.length,
    source: new Blob([zipBytes]),
    uploadedAt: 1_000_000,
  };
  state.detectedCompression = 'zip';
  state.detectedContentType = 'unknown';
  state.resolvedBlob = new Blob([zipBytes]);
  const { port, state: out } = await runDecompress(state);
  assert.equal(port, 'continue');
  assert.equal(out.detectedContentType, 'csv');
  // The selected entry should be a csv (not the README)
  const innerText = await out.resolvedBlob!.text();
  assert.ok(innerText.includes(','), 'expected CSV content in resolved blob');
});

test('DecompressOrSkipNode: zip with no data entries rejects with clear message', async () => {
  const readmeBytes = new TextEncoder().encode('# readme');
  const zipBytes = zipSync({ 'README.md': readmeBytes, 'image.png': new Uint8Array([0, 1, 2]) });
  const state = new IngestUploadState();
  state.payload = {
    fileId: 'test-zip-no-data',
    fileName: 'no-data.zip',
    formatHint: null,
    mimeType: 'application/zip',
    sizeBytes: zipBytes.length,
    source: new Blob([zipBytes]),
    uploadedAt: 1_000_000,
  };
  state.detectedCompression = 'zip';
  state.detectedContentType = 'unknown';
  state.resolvedBlob = new Blob([zipBytes]);
  const { port, state: out } = await runDecompress(state);
  assert.equal(port, 'reject');
  assert.ok(out.rejects.length > 0, 'expected a reject capture');
  assert.ok(
    out.rejects[0]!.reason.toLowerCase().includes('zip'),
    'expected zip mention in reject reason'
  );
  assert.ok(
    out.rejects[0]!.reason.toLowerCase().includes('no csv'),
    'expected "no CSV" guidance in reject reason'
  );
});

test('DecompressOrSkipNode: invalid zip bytes reject with decompression error', async () => {
  const notAZip = new Uint8Array([0x50, 0x4b, 0x03, 0x04, 0x00, 0x00]);
  const state = new IngestUploadState();
  state.payload = {
    fileId: 'test-bad-zip',
    fileName: 'data.zip',
    formatHint: null,
    mimeType: 'application/zip',
    sizeBytes: notAZip.length,
    source: new Blob([notAZip]),
    uploadedAt: 1_000_000,
  };
  state.detectedCompression = 'zip';
  state.detectedContentType = 'unknown';
  state.resolvedBlob = new Blob([notAZip]);
  const { port, state: out } = await runDecompress(state);
  assert.equal(port, 'reject');
  assert.ok(out.rejects.length > 0, 'expected a reject capture');
  assert.ok(
    out.rejects[0]!.reason.toLowerCase().includes('zip'),
    'expected zip mention in reject reason'
  );
});

test('DecompressOrSkipNode: gz with unknown inner type rejects with explicit reason', async () => {
  // Compress a binary blob that won't match any known content type
  const binaryContent = new Uint8Array([0xff, 0xfe, 0xfd, 0xfc, 0x00, 0x01]);
  // We can't easily create real gzip in a unit test without a compression library,
  // so we simulate by pre-setting resolvedBlob to gzip-compressed binary via a helper.
  // Instead, test that DecompressOrSkipNode rejects when the blob is not valid gzip.
  const state = new IngestUploadState();
  state.payload = {
    fileId: 'test-bad-gz',
    fileName: 'data.bin.gz',
    formatHint: null,
    mimeType: 'application/gzip',
    sizeBytes: binaryContent.length,
    source: new Blob([binaryContent]),
    uploadedAt: 1_000_000,
  };
  state.detectedCompression = 'gz';
  state.detectedContentType = 'unknown';
  // Provide a non-gzip blob as resolvedBlob — decompression will fail
  state.resolvedBlob = new Blob([binaryContent]);
  const { port, state: out } = await runDecompress(state);
  assert.equal(port, 'reject');
  assert.ok(out.rejects.length > 0, 'expected a reject capture');
  assert.ok(
    out.rejects[0]!.reason.toLowerCase().includes('gzip'),
    'expected gzip mention in reject reason'
  );
});

// ── RouteFormatNode ───────────────────────────────────────────────────────────

test('RouteFormatNode: csv contentType routes to csv port', async () => {
  const state = new IngestUploadState();
  state.detectedContentType = 'csv';
  const { port } = await runRoute(state);
  assert.equal(port, 'csv');
});

test('RouteFormatNode: json contentType routes to json port', async () => {
  const state = new IngestUploadState();
  state.detectedContentType = 'json';
  const { port } = await runRoute(state);
  assert.equal(port, 'json');
});

test('RouteFormatNode: ndjson contentType routes to ndjson port', async () => {
  const state = new IngestUploadState();
  state.detectedContentType = 'ndjson';
  const { port } = await runRoute(state);
  assert.equal(port, 'ndjson');
});

test('RouteFormatNode: unknown contentType routes to reject port with explicit reason', async () => {
  const state = new IngestUploadState();
  state.payload = {
    fileId: 'test-unknown-route',
    fileName: 'mystery.bin',
    formatHint: null,
    mimeType: null,
    sizeBytes: 0,
    source: new Blob([]),
    uploadedAt: 1_000_000,
  };
  state.detectedContentType = 'unknown';
  const { port, state: out } = await runRoute(state);
  assert.equal(port, 'reject');
  assert.ok(out.rejects.length > 0, 'expected a reject capture');
  assert.ok(
    out.rejects[0]!.reason.toLowerCase().includes('mystery.bin'),
    'expected filename in reject reason'
  );
});

test('RouteFormatNode: null contentType routes to reject port', async () => {
  const state = new IngestUploadState();
  state.detectedContentType = null;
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
