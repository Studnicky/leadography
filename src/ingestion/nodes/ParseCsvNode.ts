import type { NodeContextType, NodeOutputType } from '@studnicky/dagonizer';

import { NodeOutputBuilder, ScalarNode } from '@studnicky/dagonizer';
import { parse } from 'csv-parse';
import * as fs from 'fs';

import type { IngestionServicesType } from '../services/IngestionServices.js';
import type { IngestionState } from '../state/IngestionState.js';

import { RowState } from '../state/RowState.js';

type Output = 'error' | 'success';

export class ParseCsvNode extends ScalarNode<IngestionState, Output> {
  public readonly name = 'ingest:parse-csv';
  public readonly outputs = ['success', 'error'] as const;
  public override get outputSchema(): Record<Output, { 'type': 'object' }> {
    return {
      'error': { 'type': 'object' },
      'success': { 'type': 'object' }
    };
  }

  public constructor(private readonly services: IngestionServicesType) {
    super();
  }

  protected override async executeOne(
    state: IngestionState,
    _context: NodeContextType
  ): Promise<NodeOutputType<Output>> {
    const { filePath, platformName } = state.input;

    if (!fs.existsSync(filePath)) {
      state.output.errors.push(`File not found: ${filePath}`);
      return NodeOutputBuilder.of('error');
    }

    try {
      const parser: AsyncIterable<Record<string, string>> = fs.createReadStream(filePath).pipe(parse({
        'columns': true,
        'skip_empty_lines': true
      }));

      for await (const row of parser) {
        if (this.services.rowProcessorDag !== undefined) {
          const rowState = new RowState();
          rowState.input = {
            'platformName': platformName,
            'rawRow': row
          };

          await this.services.rowProcessorDag.execute('leadography-row-processor', rowState);

          if (rowState.output.error !== null) {
            state.output.errors.push(rowState.output.error);
          }
          else if (rowState.output.ingested) {
            state.output.processedRows++;
          }
        }
        else {
          state.output.processedRows++;
        }
      }

      return NodeOutputBuilder.of('success');
    }
    catch (err: unknown) {
      state.output.errors.push(String(err));
      return NodeOutputBuilder.of('error');
    }
  }
}
