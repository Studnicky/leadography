/**
 * data-export.test.ts — the pure `DataExport.toCsv`/`toJson`/`toNdjson`
 * serializers (shared export core for the bottom-drawer data panels).
 *
 * `DataExport.download` is not exercised here — it dynamically imports
 * `StreamDownload`, which is browser-only (streamsaver touches `document`
 * at module load time), matching this suite's existing no-StreamDownload
 * convention (see gen-config-fsm.test.ts).
 *
 * Run: npx tsx --test tests/unit/data-export.test.ts
 */

import assert from 'node:assert/strict';
import { test } from 'node:test';

import { DataExport } from '../../src/app/lib/DataExport.js';

const ROWS: Record<string, unknown>[] = [
  { 'country': 'US', 'id': 'a', 'revenue': 12.5 },
  { 'country': 'CA', 'id': 'b', 'revenue': 4 }
];

test('toCsv: header row follows first-row key order, not alphabetical', () => {
  const csv = DataExport.toCsv(ROWS);
  const [header] = csv.split('\r\n');
  assert.equal(header, 'country,id,revenue');
});

test('toCsv: an explicit columns list wins over first-row key order and can reorder/omit', () => {
  const csv = DataExport.toCsv(ROWS, ['id', 'revenue']);
  const lines = csv.split('\r\n');
  assert.deepEqual(lines, ['id,revenue', 'a,12.5', 'b,4']);
});

test('toCsv: values containing commas, quotes, or newlines are quoted and internal quotes doubled', () => {
  const rows = [{ 'note': 'has "quotes", a comma, and\na newline' }];
  const csv = DataExport.toCsv(rows, ['note']);
  const [, dataLine] = csv.split('\r\n');
  assert.equal(dataLine, '"has ""quotes"", a comma, and\na newline"');
});

test('toCsv: null/undefined cells render as empty, missing header keys render as empty', () => {
  const rows = [{ 'a': null, 'b': undefined }];
  const csv = DataExport.toCsv(rows, ['a', 'b', 'c']);
  const [, dataLine] = csv.split('\r\n');
  assert.equal(dataLine, ',,');
});

test('toCsv: rows are terminated with \\r\\n between lines and no trailing CRLF', () => {
  const csv = DataExport.toCsv(ROWS, ['id']);
  assert.equal(csv, 'id\r\na\r\nb');
});

test('toJson: pretty-printed with 2-space indent, preserving row order', () => {
  const json = DataExport.toJson(ROWS);
  assert.equal(json, JSON.stringify(ROWS, null, 2));
  assert.ok(json.includes('\n  {'));
});

test('toNdjson: one compact JSON object per line with a trailing newline', () => {
  const ndjson = DataExport.toNdjson(ROWS);
  assert.equal(ndjson, `${JSON.stringify(ROWS[0])}\n${JSON.stringify(ROWS[1])}\n`);
  assert.ok(ndjson.endsWith('\n'));
});

test('toNdjson: an empty row array still serializes to a single trailing newline', () => {
  assert.equal(DataExport.toNdjson([]), '\n');
});
