/**
 * ColorSeedPicker — lets the user choose the 4-8 seed colors that drive the
 * app theme. Each seed is an independent native `<input type="color">` (the
 * OS-level picker — every color, zero deps); the iridis engine resolves the
 * seeds into every app role via OKLCH nearest-seed assignment (F-U-2: "the
 * theme picker does not enable color selection").
 *
 * Props-driven, no internal state: the host owns `dispatch(SET_THEME)` and
 * `ThemePreference.save(...)`, exactly like `MyrmPanel`'s theme accordion.
 * Add/remove bounds (4 minimum, 8 maximum) and default-color selection are
 * delegated to `ColorSeed`, kept free of React so they stay unit-testable.
 *
 * @module
 */

import type React from 'react';

import { PlusIcon, XIcon } from 'lucide-react';

import { Button } from '../ui/button.js';
import { Input } from '../ui/input.js';
import { ColorSeed } from './ColorSeed.js';

type ColorSeedPickerProps = {
  readonly 'onChange': (seeds: readonly string[]) => void;
  readonly 'seeds': readonly string[];
};

// This class strips Input's own text-field height/width/padding/shadow
// defaults so the native OS color swatch renders as a compact size-6 square
// instead of a full-width text field.
const _SWATCH_INPUT_CLASS =
  'size-6 shrink-0 cursor-pointer rounded-md border border-[var(--border-subtle)] bg-transparent p-0 shadow-none';

export function ColorSeedPicker({ onChange, seeds }: ColorSeedPickerProps): React.JSX.Element {
  return (
    <div className='flex flex-col gap-1.5'>
      {seeds.map((seed, index) => {
        return (
          <div className='flex items-center gap-1.5' key={String(index)}>
            <Input
              aria-label={`Seed color ${index + 1}`}
              className={_SWATCH_INPUT_CLASS}
              onChange={(e) => { onChange(ColorSeed.replaced(seeds, index, e.target.value)); }}
              type='color'
              value={seed}
            />
            <span className='min-w-0 flex-1 break-words type-value'>{seed}</span>
            <Button
              aria-label={`Remove seed color ${index + 1}`}
              className='size-6 shrink-0'
              disabled={!ColorSeed.canRemove(seeds)}
              onClick={() => { onChange(ColorSeed.removed(seeds, index)); }}
              size='icon'
              type='button'
              variant='ghost'
            >
              <XIcon className='size-3' />
            </Button>
          </div>
        );
      })}
      <Button
        className='mt-0.5'
        disabled={!ColorSeed.canAdd(seeds)}
        onClick={() => { onChange(ColorSeed.added(seeds)); }}
        size='sm'
        type='button'
        variant='outline'
      >
        <PlusIcon className='size-3.5' />
        Add color
      </Button>
    </div>
  );
}
