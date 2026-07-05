/**
 * ColorSeedPicker — lets the user choose the theme's seed colors from a
 * fixed hex-packed grid of color dots (`ColorSeed.CANDIDATE_GRID`), styled as
 * flat swatches (same convention as `MapLegend`'s `TierRow`). Clicking a dot
 * toggles it in or out of the selection (1-12 seeds, FIFO eviction past 12);
 * the iridis engine resolves whichever seeds are selected into every app role
 * via OKLCH nearest-seed assignment (F-U-2: "the theme picker does not enable
 * color selection").
 *
 * Props-driven, no external state: the host owns `dispatch(SET_THEME)` and
 * `ThemePreference.save(...)`, exactly like `MyrmPanel`'s theme accordion.
 * Selection bounds, the FIFO toggle, and the candidate palette itself are
 * delegated to `ColorSeed`, kept free of React so they stay unit-testable.
 * The only local state here is the transient "already at the minimum" shake
 * cue, which is pure UI feedback and carries no selection meaning.
 *
 * @module
 */

import type React from 'react';

import { useEffect, useState } from 'react';

import { cn } from '../lib/cn.js';
import { Button } from '../ui/button.js';
import { ColorSeed } from './ColorSeed.js';

type ColorSeedPickerProps = {
  readonly 'onChange': (seeds: readonly string[]) => void;
  readonly 'seeds': readonly string[];
  readonly 'disabled'?: boolean;
};

// ── Hex-ring layout math ──────────────────────────────────────────────────────
// Flat-top axial-to-pixel conversion (x = 1.5*q, y = sqrt(3)*(q/2 + r)) scaled
// so adjacent dot centers land SPACING_PX apart, since a single axial step has
// pixel length UNIT_PX * sqrt(3).

const _DOT_DIAMETER_PX = 30;
const _SPACING_PX = 38;
const _UNIT_PX = _SPACING_PX / Math.sqrt(3);
const _GRID_PADDING_PX = 6;

type PixelPointType = {
  readonly 'x': number;
  readonly 'y': number;
};

type ColorSeedPickerStyleType = React.CSSProperties & {
  readonly '--seed-picker-grid-size': string;
};

function _axialToPixel(q: number, r: number): PixelPointType {
  const x = _UNIT_PX * 1.5 * q;
  const y = _UNIT_PX * Math.sqrt(3) * (r + q / 2);
  return { 'x': x, 'y': y };
}

const _GRID_RADIUS_PX = ColorSeed.CANDIDATE_GRID.reduce((max, slot) => {
  const point = _axialToPixel(slot.q, slot.r);
  return Math.max(max, Math.hypot(point.x, point.y));
}, 0);

const _GRID_SIZE_PX = 2 * (_GRID_RADIUS_PX + _DOT_DIAMETER_PX / 2 + _GRID_PADDING_PX);

// ── Flat swatch rendering ──────────────────────────────────────────────────────
// Each dot is a flat, solid-fill circle (its own resolved hex color as
// `backgroundColor`, no gradients) — the same "flat swatch" convention as
// `MapLegend`'s `TierRow`. Selection reuses this kit's own checked-state ring
// convention (`checkbox.tsx`'s `--ring`-driven focus/checked ring), rendered as
// a persistent ring rather than only on focus.

// Each dot's appearance comes entirely from the inline style + className below;
// this class only strips Button's own size/padding/hover-background defaults so
// the swatch's exact circular footprint survives the swap.
const _DOT_BUTTON_CLASS = 'h-auto w-auto p-0 hover:bg-transparent';

// ── _ColorDot ──────────────────────────────────────────────────────────────────

type ColorDotProps = {
  readonly 'hex': string;
  readonly 'onToggle': (hex: string) => void;
  readonly 'disabled': boolean;
  readonly 'position'?: PixelPointType;
  readonly 'selected': boolean;
  readonly 'shaking': boolean;
};

function _ColorDot({ disabled, hex, onToggle, position, selected, shaking }: ColorDotProps): React.JSX.Element {
  const positionStyle: React.CSSProperties = position === undefined
    ? {}
    : { 'left': `calc(50% + ${position.x}px)`, 'top': `calc(50% + ${position.y}px)` };

  return (
    <Button
      aria-label={`${selected ? 'Deselect' : 'Select'} color ${hex}`}
      aria-pressed={selected}
      className={cn(
        _DOT_BUTTON_CLASS,
        'color-seed-picker__dot shrink-0 cursor-pointer rounded-full shadow-xs outline-none transition-transform motion-overlay',
        'focus-visible:ring-[3px] focus-visible:ring-[var(--sidebar-ring)] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--sidebar-background)]',
        selected ? 'ring-2 ring-[var(--sidebar-ring)] ring-offset-2 ring-offset-[var(--sidebar-background)]' : 'hover:scale-105',
        position !== undefined && 'absolute -translate-x-1/2 -translate-y-1/2',
        shaking && 'seed-dot-shake'
      )}
      onClick={() => { onToggle(hex); }}
      style={{
        'backgroundColor': hex,
        ...positionStyle
      }}
      type='button'
      disabled={disabled}
      variant='ghost'
    />
  );
}

// ── ColorSeedPicker ─────────────────────────────────────────────────────────────

export function ColorSeedPicker({ disabled = false, onChange, seeds }: ColorSeedPickerProps): React.JSX.Element {
  const [shakeHex, setShakeHex] = useState<string | null>(null);

  useEffect(() => {
    if (shakeHex === null) { return undefined; }
    const timer = setTimeout(() => { setShakeHex(null); }, 240);
    return () => { clearTimeout(timer); };
  }, [shakeHex]);

  function handleToggle(hex: string): void {
    if (disabled) { return; }
    const next = ColorSeed.toggled(seeds, hex);
    if (next === seeds) {
      setShakeHex(hex);
      return;
    }
    onChange(next);
  }

  const customSeeds = seeds.filter((seed) => { return !ColorSeed.isCandidate(seed); });
  const pickerStyle: ColorSeedPickerStyleType = { '--seed-picker-grid-size': `${_GRID_SIZE_PX}px` };

  return (
    <div className='color-seed-picker flex w-full flex-col items-center gap-2' style={pickerStyle}>
      <div className='color-seed-picker__grid mx-auto'>
        <div className='color-seed-picker__grid-inner'>
          {ColorSeed.CANDIDATE_GRID.map((slot) => {
            return (
              <_ColorDot
                hex={slot.hex}
                key={slot.hex}
                disabled={disabled}
                onToggle={handleToggle}
                position={_axialToPixel(slot.q, slot.r)}
                selected={ColorSeed.isSelected(seeds, slot.hex)}
                shaking={shakeHex === slot.hex}
              />
            );
          })}
        </div>
      </div>
      {customSeeds.length > 0 && (
        <div className='flex flex-wrap justify-center gap-2'>
          {customSeeds.map((hex) => {
            return (
              <_ColorDot
                hex={hex}
                key={hex}
                disabled={disabled}
                onToggle={handleToggle}
                selected
                shaking={shakeHex === hex}
              />
            );
          })}
        </div>
      )}
      <p className='type-label text-[var(--sidebar-foreground)]'>{seeds.length} of {ColorSeed.MAX_SEEDS} selected</p>
    </div>
  );
}
