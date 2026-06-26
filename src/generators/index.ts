/**
 * Generators — public API for the Leadography mock-data generator suite.
 *
 * Design invariants (REQ-GEN-*):
 *   (a) Generators never import or call any ingest pipeline node (REQ-GEN-1).
 *       The outputs are downloadable vendor-shaped files; a real upload exercises
 *       the identical ingest path.
 *   (b) Output is raw vendor-shaped and deliberately chaotic — missing fields,
 *       mixed date formats, garbled numbers, duplicate rows (REQ-GEN-2/3).
 *   (c) The returned `bytes` are byte-identical to what a real vendor export
 *       produces, so the app can offer a direct download for manual re-upload
 *       OR pass `bytes` straight into the ingest entrypoint without a round-trip.
 *       The actual <a download> element lives in the app layer (DOM), not here.
 *
 * Browser + Node safe: no DOM, no Blob, no node:fs.
 *
 * @module
 */

import type { FileFormat } from './types/FileFormat.js';
import type { GeneratedExport } from './types/GeneratedExport.js';
import type { GeneratorOptions } from './types/GeneratorOptions.js';
import type { PlatformId } from './types/PlatformId.js';
import type { RawCell } from './types/RawCell.js';
import type { RawRow } from './types/RawRow.js';
import type { RecordKind } from './types/RecordKind.js';

import { Bytes } from './formats/Bytes.js';
import { Csv } from './formats/Csv.js';
import { Json } from './formats/Json.js';
import { Ndjson } from './formats/Ndjson.js';
import { Options } from './internal/Options.js';
import { Registry } from './Registry.js';
import { Scenario } from './scenario/Scenario.js';

// ── Private serializer classes (not exported) ─────────────────────────────────

/**
 * Builds the TUNE HasOffers nested envelope from flat Stat.* rows.
 * Rows from the Tune generator carry keys like "Stat.datetime", "Stat.offer_id".
 * This un-flattens them into { "Stat": { ... } } and wraps the array in TUNE's
 * canonical API response shape:
 *   { "response": { "status": 1, "httpStatus": 200,
 *       "data": { "count": N, "data": [...] } } }
 */
class TuneText {
  static build(input: { readonly 'rows': readonly RawRow.Type[] }): string {
    const { rows } = input;
    const nestedRows = rows.map((row) => {
      const stat: Record<string, RawCell.Type> = {};
      const keys = Object.keys(row);
      for (let ki = 0; ki < keys.length; ki += 1) {
        const key = keys[ki];
        if (key?.startsWith('Stat.') === true) {
          stat[key.slice(5)] = row[key];
        }
      }
      return { 'Stat': stat };
    });
    const count = nestedRows.length;
    const envelope = {
      'response': {
        'data': { 'count': count, 'data': nestedRows },
        'httpStatus': 200,
        'status': 1
      }
    };
    return JSON.stringify(envelope);
  }
}

/** Wraps Taboola rows under the Backstage API's { "results": [...] } envelope. */
class TaboolaText {
  static build(input: { readonly 'rows': readonly RawRow.Type[] }): string {
    const { rows } = input;
    return Json.serialize({ 'options': { 'wrapKey': 'results' }, 'rows': rows });
  }
}

/** Default JSON serializer — plain array of row objects. */
class DefaultJsonText {
  static build(input: { readonly 'rows': readonly RawRow.Type[] }): string {
    const { rows } = input;
    return Json.serialize({ 'rows': rows });
  }
}

type JsonSerializerType = (input: { readonly 'rows': readonly RawRow.Type[] }) => string;

/** Per-platform JSON envelope dispatch (only platforms whose format is 'json'). */
const JSON_SERIALIZERS = new Map<PlatformId.Type, JsonSerializerType>([
  ['taboola', TaboolaText.build],
  ['tune', TuneText.build]
]);

/**
 * Serializes drained rows to a text string in the generator's native format.
 * CSV: first-seen header order is preserved so vendor column order is accurate.
 */
class Rows {
  static serialize(input: {
    readonly 'format': FileFormat.Type;
    readonly 'headers': readonly string[];
    readonly 'id': PlatformId.Type;
    readonly 'rows': readonly RawRow.Type[];
  }): string {
    const { format, headers, id, rows } = input;
    if (format === 'csv') {
      return Csv.serialize({ 'headers': headers, 'rows': rows });
    }
    if (format === 'ndjson') {
      return Ndjson.serialize({ 'rows': rows });
    }
    const serializer = JSON_SERIALIZERS.get(id) ?? DefaultJsonText.build;
    return serializer({ 'rows': rows });
  }
}

// ── Public namespace ──────────────────────────────────────────────────────────

export namespace Generators {

  /**
   * Returns lightweight metadata for every registered platform.
   * Intended for the demo-data generator panel (FRONTEND §S2) to build
   * its platform list without importing each generator namespace directly.
   */
  export const listPlatforms = (): readonly {
    readonly 'baseFilename': string;
    readonly 'format': FileFormat.Type;
    readonly 'id': PlatformId.Type;
    readonly 'label': string;
    readonly 'recordKinds': readonly RecordKind.Type[];
  }[] => {
    const platforms = Registry.all.map((gen) => {
      return {
        'baseFilename': gen.baseFilename,
        'format': gen.format,
        'id': gen.id,
        'label': gen.label,
        'recordKinds': gen.recordKinds
      };
    });
    return platforms;
  };

  /**
   * Generates a single platform export and returns the serialized bytes plus metadata.
   *
   * Steps:
   *   1. Resolve options (applies seed=1337, gzip=false, chaos=0.25 defaults).
   *   2. Build the shared Scenario world so join keys are coherent.
   *   3. Look up the platform generator via Registry.byId.
   *   4. Drain the async row iterator; collect CSV headers in first-seen order.
   *   5. Serialize per the vendor's native format (CSV / JSON envelope / NDJSON).
   *   6. Encode to bytes; gzip if requested (gzipped bytes start with 0x1f 0x8b).
   */
  export const generateExport = async (input: {
    readonly 'options': GeneratorOptions.Type & { readonly 'platform': PlatformId.Type };
  }): Promise<GeneratedExport.Type> => {
    const { options } = input;
    const platform = options.platform;
    const resolved = Options.resolve({ 'options': options });
    const scenario = Scenario.create({ 'options': resolved });
    const generator = Registry.byId({ 'id': platform });

    // Drain the async iterator, collecting CSV headers in vendor column order.
    const rows: RawRow.Type[] = [];
    const headers: string[] = [];
    const seenHeaders = new Set<string>();

    for await (const row of generator.rows({ 'options': resolved, 'scenario': scenario })) {
      rows.push(row);
      const keys = Object.keys(row);
      for (let ki = 0; ki < keys.length; ki += 1) {
        const key = keys[ki];
        if (key !== undefined && !seenHeaders.has(key)) {
          seenHeaders.add(key);
          headers.push(key);
        }
      }
    }

    const text = Rows.serialize({ 'format': generator.format, 'headers': headers, 'id': platform, 'rows': rows });
    const ext = generator.format;
    const gzipped = resolved.gzip;
    let bytes: Uint8Array;
    let finalText: string | null;
    let filename: string;

    if (gzipped) {
      bytes = await Bytes.gzip({ 'text': text });
      filename = `${generator.baseFilename}.${ext}.gz`;
      finalText = null;
    } else {
      bytes = Bytes.encode({ 'text': text });
      filename = `${generator.baseFilename}.${ext}`;
      finalText = text;
    }

    const mimeType = gzipped ? 'application/gzip' : generator.mimeType;
    const groundTruth = generator.groundTruth?.({ 'options': resolved, 'scenario': scenario }) ?? null;

    return {
      'bytes': bytes,
      'filename': filename,
      'format': generator.format,
      'groundTruth': groundTruth,
      'gzipped': gzipped,
      'mimeType': mimeType,
      'platform': platform,
      'rowCount': rows.length,
      'text': finalText
    };
  };

  /**
   * Generates exports for all 12 platforms (or a subset) from a single shared
   * resolved seed, so campaign IDs, click IDs, and join keys line up across files.
   * The shared Scenario is what makes cross-platform joins possible — every
   * platform generator reads from the same deterministic world.
   *
   * Default count is 500 so the 3 planted findings surface with enough volume
   * to be statistically clear.
   *
   * @param input.options  Generator options; defaults to seed=1337, count=500,
   *                       chaos=0.25, gzip=false when omitted.
   * @param input.platforms  Subset of platform ids to generate; defaults to all 12.
   */
  export const generateBundle = async (input: {
    readonly 'options'?: GeneratorOptions.Type;
    readonly 'platforms'?: readonly PlatformId.Type[];
  }): Promise<readonly GeneratedExport.Type[]> => {
    const { options, platforms } = input;
    const resolvedOptions: GeneratorOptions.Type = options ?? { 'count': 500 };
    const targetIds = platforms ?? Registry.ids;
    const results: GeneratedExport.Type[] = [];

    for (let pi = 0; pi < targetIds.length; pi += 1) {
      const platform = targetIds[pi];
      if (platform === undefined) {
        continue;
      }
      const exported = await generateExport({
        'options': { ...resolvedOptions, 'platform': platform }
      });
      results.push(exported);
    }

    return results;
  };

}
