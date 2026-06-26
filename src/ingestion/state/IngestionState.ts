import { NodeStateBase } from '@studnicky/dagonizer';

export class IngestionState extends NodeStateBase {
  public input: {
    readonly 'filePath': string
    readonly 'platformName': string
  };

  public output: {
    'errors': string[]
    'processedRows': number
  };

  constructor() {
    super();
    this.input = { 'filePath': '', 'platformName': '' };
    this.output = { 'errors': [], 'processedRows': 0 };
  }

  protected override restoreData(snapshot: unknown): void {
    if (typeof snapshot !== 'object' || snapshot === null) {
      return;
    }
    const snap = snapshot as Record<string, unknown>;

    if (typeof snap['input'] === 'object' && snap['input'] !== null) {
      const inputSnap = snap['input'] as Record<string, unknown>;
      this.input = {
        'filePath': String(inputSnap['filePath'] ?? ''),
        'platformName': String(inputSnap['platformName'] ?? '')
      };
    }

    if (typeof snap['output'] === 'object' && snap['output'] !== null) {
      const outputSnap = snap['output'] as Record<string, unknown>;
      this.output = {
        'errors': Array.isArray(outputSnap['errors']) ? outputSnap['errors'].map(String) : [],
        'processedRows': typeof outputSnap['processedRows'] === 'number' ? outputSnap['processedRows'] : 0
      };
    }
  }

  protected override snapshotData() {
    return {
      'input': { ...this.input },
      'output': { ...this.output }
    };
  }
}
