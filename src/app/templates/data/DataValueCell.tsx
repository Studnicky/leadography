import React from 'react';

import { cn } from '../../lib/cn.js';
import { NumericFormat } from '../../lib/NumericFormat.js';

type DataValueCellPropsType = {
  readonly 'align'?: 'left' | 'right';
  readonly 'className'?: string;
  readonly 'format'?: 'currency' | 'fixed' | 'integer' | 'percent' | 'text';
  readonly 'label'?: string;
  readonly 'value': number | string | null | undefined;
};

function formatValue(value: DataValueCellPropsType['value'], format: NonNullable<DataValueCellPropsType['format']>): string {
  if (value === null || value === undefined || value === '') { return '-'; }
  if (typeof value === 'string') { return value; }
  if (format === 'currency') { return NumericFormat.currency(value); }
  if (format === 'fixed') { return NumericFormat.fixed(value); }
  if (format === 'integer') { return String(Math.round(value)); }
  if (format === 'percent') { return NumericFormat.percent(value); }
  return String(value);
}

export function DataValueCell({ align = 'left', className, format = 'text', label, value }: DataValueCellPropsType): React.JSX.Element {
  return (
    <span
      aria-label={label}
      className={cn('inline-flex min-w-0 max-w-full items-center truncate tabular-nums', align === 'right' ? 'justify-end text-right' : 'justify-start text-left', className)}
    >
      {formatValue(value, format)}
    </span>
  );
}
