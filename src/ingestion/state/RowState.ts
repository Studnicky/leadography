import type { JsonValueType } from '@studnicky/types';

import { NodeStateBase } from '@studnicky/dagonizer';
import { JsonObject, JsonValue } from '@studnicky/types';

export class RowState extends NodeStateBase {
  public input: {
    readonly 'platformName': string
    readonly 'rawRow': Record<string, string>
  };

  public output: {
    'error': string | null
    'ingested': boolean
    'normalizedEntity': JsonValueType
  };

  constructor() {
    super();
    this.input = { 'platformName': '', 'rawRow': {} };
    this.output = { 'error': null, 'ingested': false, 'normalizedEntity': null };
  }

  protected override restoreData(snapshot: unknown): void {
    if (!JsonObject.is(snapshot)) {
      return;
    }

    const inputSnap = snapshot['input'];
    if (JsonObject.is(inputSnap)) {
      this.input = {
        'platformName': String(inputSnap['platformName'] ?? ''),
        'rawRow': RowState.toStringRecord(inputSnap['rawRow'])
      };
    }

    const outputSnap = snapshot['output'];
    if (JsonObject.is(outputSnap)) {
      this.output = {
        'error': typeof outputSnap['error'] === 'string' ? outputSnap['error'] : null,
        'ingested': outputSnap['ingested'] === true,
        'normalizedEntity': JsonValue.from(outputSnap['normalizedEntity'])
      };
    }
  }

  protected override snapshotData() {
    return {
      'input': { ...this.input },
      'output': { ...this.output }
    };
  }

  private static toStringRecord(value: unknown): Record<string, string> {
    if (!JsonObject.is(value)) {
      return {};
    }
    const out: Record<string, string> = {};
    Object.keys(value).forEach((key) => {
      out[key] = String(value[key] ?? '');
    });
    return out;
  }
}
