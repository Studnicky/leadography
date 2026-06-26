/**
 * GeneratedExport — the output of a platform generator run: the raw bytes of
 * the vendor-shaped export file plus metadata and an optional ground-truth
 * sidecar for demo comparison.
 *
 * @module
 */

import type { FileFormat } from './FileFormat.js';
import type { PlatformId } from './PlatformId.js';
import type { RawRow } from './RawRow.js';

export namespace GeneratedExport {

  export type Type = {
    'bytes': Uint8Array;
    'filename': string;
    'format': FileFormat.Type;
    'groundTruth': RawRow.Type[] | null;
    'gzipped': boolean;
    'mimeType': string;
    'platform': PlatformId.Type;
    'rowCount': number;
    'text': string | null;
  };

}
