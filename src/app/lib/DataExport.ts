/**
 * DataExport — serializes currently-displayed panel rows to CSV, pretty
 * JSON, or NDJSON, and triggers a browser download of the result. Mirrors
 * this codebase's own vendor-export conventions (`src/generators/formats/`)
 * so a CSV/NDJSON export round-trips cleanly back through `UploadPanel`'s
 * ingest: comma-delimited CSV with `\r\n` rows and quote-on-demand escaping,
 * one compact JSON object per NDJSON line with a trailing newline.
 *
 * Reuses `StreamDownload.save` — the app's only file-download mechanism —
 * so exported files go through the same streamsaver path as generator
 * downloads rather than a second Blob/`<a download>` code path. Imported
 * dynamically inside `download` (not statically) since `StreamDownload`
 * pulls in streamsaver, which touches `document` at module load time and
 * so cannot load under the plain-Node test runner.
 *
 * @module
 */

const CSV_DELIMITER = ',';
const QUOTE_CHAR = '"';
const DOUBLE_QUOTE = '""';

class Cell {
  static render(value: unknown): string {
    if (value === null || value === undefined) { return ''; }
    const str = typeof value === 'object' ? JSON.stringify(value) : String(value);
    const needsQuoting = str.includes(CSV_DELIMITER) || str.includes(QUOTE_CHAR) || str.includes('\n');
    if (!needsQuoting) { return str; }
    return `${QUOTE_CHAR}${str.replaceAll(QUOTE_CHAR, DOUBLE_QUOTE)}${QUOTE_CHAR}`;
  }
}

class Columns {
  static resolve(rows: readonly Record<string, unknown>[], columns?: readonly string[]): readonly string[] {
    if (columns !== undefined) { return columns; }
    const first = rows[0];
    return first === undefined ? [] : Object.keys(first);
  }
}

class Stream {
  static to(content: string): ReadableStream<Uint8Array> {
    const bytes = new TextEncoder().encode(content);
    return new ReadableStream<Uint8Array>({
      'start': (controller) => {
        controller.enqueue(bytes);
        controller.close();
      }
    });
  }
}

export class DataExport {
  /** Column order follows `columns` when given, else the first row's own key order — never alphabetized. */
  static toCsv(rows: readonly Record<string, unknown>[], columns?: readonly string[]): string {
    const cols = Columns.resolve(rows, columns);
    const headerLine = cols.map((col) => { const result = Cell.render(col);
      return result; }).join(CSV_DELIMITER);
    const dataLines = rows.map((row) => {
      const result = cols.map((col) => { const result = Cell.render(row[col]);
        return result; }).join(CSV_DELIMITER);
      return result;
    });
    return `${headerLine}\r\n${dataLines.join('\r\n')}`;
  }

  static toJson(rows: readonly Record<string, unknown>[]): string {
    const result = JSON.stringify(rows, null, 2);
    return result;
  }

  static toNdjson(rows: readonly Record<string, unknown>[]): string {
    const jsonLines = rows.map((row) => { const result = JSON.stringify(row);
      return result; });
    return `${jsonLines.join('\n')}\n`;
  }

  static async download(filename: string, content: string): Promise<void> {
    const { StreamDownload } = await import('../io/StreamDownload.js');
    await StreamDownload.save({ 'filename': filename, 'stream': Stream.to(content) });
  }
}
