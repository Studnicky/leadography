/**
 * SourceDetectionType — detected source info for an in-flight upload.
 *
 * @module
 */

export type SourceDetectionType = {
  'autoProceeded': boolean;
  'confidence': number;
  'detectedModel': string;
  'fileName': string;
  'recordType': string;
  'uploadId': string;
};
