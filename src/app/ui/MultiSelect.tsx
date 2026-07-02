import { ChevronDownIcon } from 'lucide-react';
import * as React from 'react';

import { cn } from '../lib/cn.js';
import { Button } from './button.js';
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

const SUMMARY_THRESHOLD = 3;

function _selectedLabels(options: readonly MultiSelectOption[], values: readonly string[]): string {
  const labels = options
    .filter((opt) => { const result = values.includes(opt.value); return result; })
    .map((opt) => { const result = opt.label; return result; });
  const result = labels.join(', ');
  return result;
}

function _triggerSummary(labels: string, count: number): string {
  const result = count >= SUMMARY_THRESHOLD ? `${count} selected` : labels;
  return result;
}

export function MultiSelect({
  disabled = false,
  onChange,
  options,
  placeholder = 'Select…',
  values
}: MultiSelectProps): React.JSX.Element {
  const selectedLabels = _selectedLabels(options, values);
  const triggerSummary = _triggerSummary(selectedLabels, values.length);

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
        <Button
          data-slot='multi-select-trigger'
          size='sm'
          type='button'
          variant='outline'
          className={cn(
            'w-full cursor-pointer justify-between gap-2 border-input bg-transparent px-2 text-[11px] font-normal text-[var(--foreground)] hover:bg-transparent hover:text-[var(--foreground)] dark:bg-input/30 dark:hover:bg-input/50'
          )}
        >
          <span
            className={cn(
              'min-w-0 truncate',
              values.length === 0 && 'text-muted-foreground'
            )}
          >
            {values.length === 0 ? placeholder : triggerSummary}
          </span>
          <ChevronDownIcon className="size-3 shrink-0 text-muted-foreground" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent className="p-0">
        <div
          data-slot='multi-select-summary'
          className="min-h-7 border-b px-2 py-1.5 text-[11px] text-muted-foreground flex items-center"
        >
          {values.length > 0 ? selectedLabels : 'None selected'}
        </div>
        <div className="max-h-64 overflow-y-auto p-1">
          {options.map((opt) => {return (
            <DropdownMenuCheckboxItem
              key={opt.value}
              checked={values.includes(opt.value)}
              onCheckedChange={(checked) => {
                handleCheckedChange(opt.value, checked);
              }}
              onSelect={(e) => { e.preventDefault(); }}
            >
              {opt.label}
            </DropdownMenuCheckboxItem>
          );})}
        </div>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
