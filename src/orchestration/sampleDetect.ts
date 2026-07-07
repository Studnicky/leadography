/**
 * sampleDetect — cheap pre-ingest vendor/format detection on a file sample.
 *
 * Reads the first SAMPLE_BYTES bytes of the supplied Blob, sniffs the format
 * (CSV, NDJSON, or JSON), parses up to SAMPLE_ROWS rows, and runs the
 * deterministic coin-sort classifier on each. Returns the plurality vendor
 * model, the adapter's primary record type, and a confidence in [0, 1] (the
 * fraction of parsed rows that definitively matched the winning model).
 *
 * Used by `Upload.handle` in the worker to surface detected type to the UI
 * before committing to full ingest (FE-5a).
 *
 * @module
 */

import type { DagServices } from '../dags/services/DagServices.js';

// ── Constants ─────────────────────────────────────────────────────────────────

/** Maximum bytes to read for format sniffing + row sampling (64 KiB). */
const SAMPLE_BYTES = 65_536;

/** Maximum rows to classify for the confidence estimate. */
const SAMPLE_ROWS = 20;

// ── Format helpers ────────────────────────────────────────────────────────────

type FormatType = 'csv' | 'json' | 'ndjson';

type RowParserType = (text: string, maxRows: number) => Record<string, unknown>[];

function sniffFormat(text: string): FormatType {
  const first = text.trimStart()[0];
  if (first === '[') {
    return 'json';
  }
  if (first === '{') {
    return 'ndjson';
  }
  return 'csv';
}

class CsvLine {
  static parse(line: string): string[] {
    const fields: string[] = [];
    let inQuote = false;
    let current = '';
    for (const ch of line) {
      if (ch === '"') {
        inQuote = !inQuote;
      } else if (ch === ',' && !inQuote) {
        fields.push(current);
        current = '';
      } else {
        current += ch;
      }
    }
    fields.push(current);
    return fields;
  }
}

class CsvRows {
  static parse(text: string, maxRows: number): Record<string, string>[] {
    const lines = text.split(/\r?\n/);
    if (lines.length < 2) {
      return [];
    }
    const headers = CsvLine.parse(lines[0] ?? '');
    const rows: Record<string, string>[] = [];
    for (let i = 1; i < lines.length && rows.length < maxRows; i++) {
      const line = lines[i] ?? '';
      if (line.trim().length === 0) {
        continue;
      }
      const values = CsvLine.parse(line);
      const row: Record<string, string> = {};
      for (let j = 0; j < headers.length; j++) {
        const key = headers[j];
        if (key !== undefined && key.length > 0) {
          row[key] = values[j] ?? '';
        }
      }
      rows.push(row);
    }
    return rows;
  }
}

function tryParseJsonObject(line: string): Record<string, unknown> | null {
  try {
    const parsed: unknown = JSON.parse(line);
    if (typeof parsed === 'object' && parsed !== null && !Array.isArray(parsed)) {
      return parsed as Record<string, unknown>;
    }
    return null;
  } catch {
    return null;
  }
}

class NdjsonRows {
  static parse(text: string, maxRows: number): Record<string, unknown>[] {
    const rows: Record<string, unknown>[] = [];
    for (const line of text.split(/\r?\n/)) {
      if (line.trim().length === 0) {
        continue;
      }
      const obj = tryParseJsonObject(line);
      if (obj !== null) {
        rows.push(obj);
        if (rows.length >= maxRows) {
          break;
        }
      }
    }
    return rows;
  }
}

class JsonRows {
  static parse(text: string, maxRows: number): Record<string, unknown>[] {
    const obj = tryParseJsonObject(text);
    if (obj !== null) {
      // Single object at root — treat as one row.
      return [obj].slice(0, maxRows);
    }
    try {
      const parsed: unknown = JSON.parse(text);
      if (!Array.isArray(parsed)) {
        return [];
      }
      return (parsed as unknown[])
        .slice(0, maxRows)
        .filter((item): item is Record<string, unknown> => {
          return typeof item === 'object' && item !== null && !Array.isArray(item);
        });
    } catch {
      return [];
    }
  }
}

const FORMAT_ROW_PARSERS: ReadonlyMap<FormatType, RowParserType> = new Map<FormatType, RowParserType>([
  ['csv', CsvRows.parse],
  ['json', JsonRows.parse],
  ['ndjson', NdjsonRows.parse]
]);

// ── Public namespace ──────────────────────────────────────────────────────────

export namespace SampleDetect {

  export type ResultType = {
    /** In [0, 1]: fraction of sampled rows that matched the winning model. */
    'confidence': number;
    /** Adapter id ('meta', 'everflow', etc.) or 'unknown'/'ambiguous'. */
    'model': string;
    /** Primary record type from the adapter, or 'unknown'. */
    'recordType': string;
  };

  /**
   * Detect the vendor model and record type from a small sample of a file Blob.
   *
   * Reads the first `SAMPLE_BYTES` bytes, sniffs the format (CSV / NDJSON / JSON),
   * parses up to `SAMPLE_ROWS` rows (default 20), runs the deterministic
   * coin-sort classifier on each, and returns the plurality model, its primary
   * record type, and the confidence (fraction of rows that matched definitively).
   *
   * @param options.adapters - The adapter registry from the service container.
   * @param options.blob - The uploaded Blob (File is a Blob subtype).
   * @param options.sampleRows - Max rows to classify (default: 20).
   */
  export async function detect(options: {
    'adapters': DagServices.AdaptersInterface;
    'blob': Blob;
    'sampleRows'?: number;
  }): Promise<ResultType> {
    const { adapters, blob } = options;
    const maxRows = options.sampleRows ?? SAMPLE_ROWS;

    // Read the first N bytes as UTF-8 text.
    const slice = blob.slice(0, SAMPLE_BYTES);
    const text = await slice.text();

    if (text.trim().length === 0) {
      return { 'confidence': 0, 'model': 'unknown', 'recordType': 'unknown' };
    }

    // Parse sample rows based on detected format through a direct dispatch map.
    const format = sniffFormat(text);
    const parser = FORMAT_ROW_PARSERS.get(format);
    if (parser === undefined) {
      return { 'confidence': 0, 'model': 'unknown', 'recordType': 'unknown' };
    }
    const rows = parser(text, maxRows);

    if (rows.length === 0) {
      return { 'confidence': 0, 'model': 'unknown', 'recordType': 'unknown' };
    }

    // Classify each row; tally how many rows gave a definitive (passCount === 1) match.
    const modelCounts = new Map<string, number>();
    for (const row of rows) {
      const result = adapters.classify({ 'record': row });
      if (result.passCount === 1) {
        modelCounts.set(result.model, (modelCounts.get(result.model) ?? 0) + 1);
      }
    }

    // Find plurality winner.
    let bestModel = 'unknown';
    let bestCount = 0;
    for (const [m, count] of modelCounts) {
      if (count > bestCount) {
        bestCount = count;
        bestModel = m;
      }
    }

    const confidence = bestCount / rows.length;

    // Resolve primary record type from the winning adapter.
    let recordType = 'unknown';
    if (bestModel !== 'unknown') {
      const adapter = adapters.byId({ 'id': bestModel });
      if (adapter !== undefined && adapter.recordTypes.length > 0) {
        recordType = adapter.recordTypes[0] ?? 'unknown';
      }
    }

    return { 'confidence': confidence, 'model': bestModel, 'recordType': recordType };
  }

}
