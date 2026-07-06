/**
 * DataExportButton — shared "Export" trigger for every bottom-drawer data
 * panel. The host panel supplies its currently-displayed row array and
 * column order; this component serializes and downloads it as CSV, JSON, or
 * NDJSON.
 *
 * @module
 */
import { DownloadIcon } from 'lucide-react';
import React from 'react';

import type { FileFormat } from '../../generators/types/FileFormat.js';

import { DataExport } from '../lib/DataExport.js';
import { Button } from '../ui/button.js';
import { DropdownMenu } from '../ui/DropdownMenu.js';
import { DropdownMenuContent } from '../ui/DropdownMenuContent.js';
import { DropdownMenuItem } from '../ui/DropdownMenuItem.js';
import { DropdownMenuTrigger } from '../ui/DropdownMenuTrigger.js';

type DataExportButtonPropsType = {
  readonly 'disabled'?: boolean;
  readonly 'columns'?: readonly string[] | undefined;
  readonly 'filenameBase': string;
  readonly 'label'?: string;
  readonly 'rows': readonly Record<string, unknown>[];
};

const FORMATS: readonly FileFormat.Type[] = ['csv', 'json', 'ndjson'];

const FORMAT_LABEL: Record<FileFormat.Type, string> = {
  'csv': 'CSV',
  'json': 'JSON',
  'ndjson': 'NDJSON'
};

const SERIALIZE: Record<FileFormat.Type, (rows: readonly Record<string, unknown>[], columns?: readonly string[]) => string> = {
  'csv': (rows, columns) => { const result = DataExport.toCsv(rows, columns);
    return result; },
  'json': (rows) => { const result = DataExport.toJson(rows);
    return result; },
  'ndjson': (rows) => { const result = DataExport.toNdjson(rows);
    return result; }
};

export function DataExportButton({ columns, disabled = false, filenameBase, label = 'Export', rows }: DataExportButtonPropsType): React.JSX.Element {
  function handleExport(format: FileFormat.Type): void {
    if (disabled) {
      return;
    }
    const content = SERIALIZE[format](rows, columns);
    void DataExport.download(`${filenameBase}.${format}`, content);
  }

  return (
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button type='button' variant='outline' size='compact' disabled={disabled || rows.length === 0} className='gap-1.5' aria-label={`${label} ${String(rows.length)} displayed rows`}>
            <DownloadIcon />
            {label}
          </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align='end'>
        {FORMATS.map((format) => {
          return (
            <DropdownMenuItem key={format} onSelect={() => { handleExport(format); }}>
              {FORMAT_LABEL[format]}
            </DropdownMenuItem>
          );
        })}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
