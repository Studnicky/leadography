import { ChevronDownIcon } from 'lucide-react';
import * as React from 'react';

import { cn } from '../lib/cn.js';
import { Button } from './button.js';
import { DropdownMenu } from './DropdownMenu.js';
import { DropdownMenuContent } from './DropdownMenuContent.js';
import { DropdownMenuItem } from './DropdownMenuItem.js';
import { DropdownMenuTrigger } from './DropdownMenuTrigger.js';
import { Label } from './label.js';
import { Switch } from './switch.js';

type MultiSelectOption = {
  /** Present but currently invalid given the other active facet filters — the
   * row still renders and stays clickable (never `disabled`), just dimmed,
   * same convention as `TierRow`/`EncodingSwitchRow`'s off-state. */
  readonly 'invalid'?: boolean;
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
            'w-full cursor-pointer justify-between gap-2 border-input bg-input/30 px-2 font-normal hover:bg-input/50'
          )}
        >
          <span
            className={cn(
              'min-w-0 truncate type-label',
              values.length > 0 && '!text-foreground'
            )}
            title={values.length === 0 ? undefined : triggerSummary}
          >
            {values.length === 0 ? placeholder : triggerSummary}
          </span>
          <ChevronDownIcon className="size-3 shrink-0 text-muted-foreground" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent className="p-0">
        <div
          data-slot='multi-select-summary'
          className="min-h-7 border-b px-2 py-1.5 flex items-center min-w-0 break-words type-label"
          title={values.length > 0 ? selectedLabels : undefined}
        >
          {values.length > 0 ? selectedLabels : 'None selected'}
        </div>
        <div className="max-h-64 overflow-y-auto p-1 flex flex-col gap-0.5">
          {options.map((opt) => {
            const checked = values.includes(opt.value);
            const id = `multi-select-option-${opt.value}`;
            return (
              <DropdownMenuItem
                key={opt.value}
                className={cn('gap-2 px-1.5 py-1', opt.invalid === true && 'opacity-60')}
                onSelect={(e) => {
                  e.preventDefault();
                  handleCheckedChange(opt.value, !checked);
                }}
              >
                <Label className="flex-1 min-w-0 cursor-pointer truncate type-label font-normal" htmlFor={id}>
                  {opt.label}
                </Label>
                <Switch checked={checked} id={id} tabIndex={-1} />
              </DropdownMenuItem>
            );
          })}
        </div>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
