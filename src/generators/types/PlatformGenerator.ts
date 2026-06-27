/**
 * PlatformGenerator — the contract every Wave-2 platform adapter must satisfy.
 * Each adapter declares its metadata and provides an async row iterator that
 * emits vendor-native, deliberately-chaotic RawRows for a given Scenario.
 *
 * @module
 */

import type { Scenario } from '../scenario/Scenario.js';
import type { FileFormat } from './FileFormat.js';
import type { PlatformId } from './PlatformId.js';
import type { RawRow } from './RawRow.js';
import type { RecordType } from './RecordType.js';
import type { ResolvedOptions } from './ResolvedOptions.js';

export namespace PlatformGenerator {

  export type Type = {
    'baseFilename': string;
    'format': FileFormat.Type;
    'groundTruth'?: (input: {
      'options': ResolvedOptions.Type;
      'scenario': Scenario.DataType;
    }) => RawRow.Type[];
    'id': PlatformId.Type;
    'label': string;
    'mimeType': string;
    'recordTypes': RecordType.Type[];
    'rows': (input: {
      'options': ResolvedOptions.Type;
      'scenario': Scenario.DataType;
    }) => AsyncIterable<RawRow.Type>;
  };

}
