import type { GeneratedExport } from '../../../src/generators/types/GeneratedExport.js';
import type { SourcePayload } from '../../../src/dags/state/SourcePayload.js';

import { bytesBlobPart } from '../../support/bytesBlobPart.js';

export function sourceFromExport(exp: GeneratedExport.Type, fileId: string): SourcePayload.Type {
  return {
    'fileId': fileId,
    'fileName': exp.filename,
    'formatHint': exp.format as SourcePayload.FormatHintType,
    'mimeType': exp.mimeType.length > 0 ? exp.mimeType : null,
    'sizeBytes': exp.bytes.byteLength,
    'source': new Blob([bytesBlobPart(exp.bytes)]),
    'uploadedAt': Date.now()
  };
}

export function sourcesFromBundle(
  bundle: readonly GeneratedExport.Type[],
  fileId: (exp: GeneratedExport.Type) => string
): SourcePayload.Type[] {
  return bundle.map((exp) => sourceFromExport(exp, fileId(exp)));
}
