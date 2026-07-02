import { ChevronDownIcon } from 'lucide-react';
import * as React from 'react';

import { cn } from '../lib/cn.js';
import { DropdownMenu } from './DropdownMenu.js';
import { DropdownMenuCheckboxItem } from './DropdownMenuCheckboxItem.js';
import { DropdownMenuContent } from './DropdownMenuContent.js';
import { DropdownMenuTrigger } from './DropdownMenuTrigger.js';

type MultiSelectOption = {
  readonly 'label': string;
  readonly 'value': string;
};

type MultiSelectProps = {
  readonly 'disabled'?: boolean;
  readonly 'onChange': (values: string[]) => void;
  readonly 'options': readonly MultiSelectOption[];
  readonly 'placeholder'?: string;
  readonly 'values': readonly string[];
};

export function MultiSelect({
  disabled = false,
  onChange,
  options,
  placeholder = 'Select…',
  values
}: MultiSelectProps): React.JSX.Element {
  const selectedLabels = options
    .filter((opt) => { const result = values.includes(opt.value); return result; })
    .map((opt) => { const result = opt.label; return result; })
    .join(', ');

  function handleCheckedChange(value: string, checked: boolean): void {
    if (checked) {
      onChange([...values, value]);
    } else {
      onChange(values.filter((v) => {return v !== value;}));
    }
  }

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild disabled={disabled}>
        <div
          className={cn(
            'w-full h-8 rounded-md border border-input bg-transparent px-2 pr-8 text-[11px] text-[var(--foreground)] flex items-center justify-between cursor-pointer',
            disabled && 'pointer-events-none opacity-50'
          )}
        >
          <span
            className={cn(
              'truncate',
              values.length === 0 && 'text-muted-foreground'
            )}
          >
            {values.length === 0 ? placeholder : selectedLabels}
          </span>
          <ChevronDownIcon className="size-3 text-muted-foreground" />
        </div>
      </DropdownMenuTrigger>
      <DropdownMenuContent className="max-h-64 overflow-y-auto">
        {options.map((opt) => {return (
          <DropdownMenuCheckboxItem
            key={opt.value}
            checked={values.includes(opt.value)}
            onCheckedChange={(checked) => {
              handleCheckedChange(opt.value, checked);
            }}
          >
            {opt.label}
          </DropdownMenuCheckboxItem>
        );})}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
