/**
 * ColorSeedPicker — lets the user choose the theme's seed colors from a
 * fixed hex-packed grid of color dots (`ColorSeed.CANDIDATE_GRID`), styled as
 * a cluster of glass orbs. Clicking a dot toggles it in or out of the
 * selection (1-12 seeds, FIFO eviction past 12); the iridis engine resolves
 * whichever seeds are selected into every app role via OKLCH nearest-seed
 * assignment (F-U-2: "the theme picker does not enable color selection").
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
import { ColorSeed } from './ColorSeed.js';

type ColorSeedPickerProps = {
  readonly 'onChange': (seeds: readonly string[]) => void;
  readonly 'seeds': readonly string[];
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

// ── Glass orb rendering ────────────────────────────────────────────────────────
// Layered radial-gradients (specular highlight, inner shadow, body color) via
// CSS color-mix — no images. Selection is shown as an intensified highlight
// plus a two-layer ring (a surface-colored gap, then a primary-colored ring).

function _orbBackground(hex: string, selected: boolean): string {
  const highlight = selected ? 92 : 68;
  return [
    `radial-gradient(circle at 32% 26%, color-mix(in oklch, white ${highlight}%, transparent), transparent 46%)`,
    'radial-gradient(circle at 68% 74%, color-mix(in oklch, black 40%, transparent), transparent 55%)',
    `radial-gradient(circle at 50% 42%, color-mix(in oklch, ${hex} 55%, white 45%) 0%, ${hex} 55%, color-mix(in oklch, ${hex} 78%, black 22%) 100%)`
  ].join(', ');
}

function _orbBoxShadow(selected: boolean): string {
  const depth = 'inset 0 1px 2px color-mix(in oklch, white 45%, transparent), inset 0 -3px 5px color-mix(in oklch, black 45%, transparent), 0 1px 3px color-mix(in oklch, black 55%, transparent)';
  if (!selected) { return depth; }
  return `${depth}, 0 0 0 2px var(--surface), 0 0 0 4px var(--primary)`;
}

// ── _ColorDot ──────────────────────────────────────────────────────────────────

type ColorDotProps = {
  readonly 'hex': string;
  readonly 'onToggle': (hex: string) => void;
  readonly 'position'?: PixelPointType;
  readonly 'selected': boolean;
  readonly 'shaking': boolean;
};

function _ColorDot({ hex, onToggle, position, selected, shaking }: ColorDotProps): React.JSX.Element {
  const positionStyle: React.CSSProperties = position === undefined
    ? {}
    : { 'left': `calc(50% + ${position.x}px)`, 'top': `calc(50% + ${position.y}px)` };

  return (
    <button
      aria-label={`${selected ? 'Deselect' : 'Select'} color ${hex}`}
      aria-pressed={selected}
      className={cn(
        'shrink-0 cursor-pointer rounded-full outline-none transition-transform duration-150',
        'focus-visible:ring-[3px] focus-visible:ring-[var(--primary)]/50 focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--surface)]',
        selected ? 'scale-105' : 'hover:scale-105',
        position !== undefined && 'absolute -translate-x-1/2 -translate-y-1/2',
        shaking && 'seed-dot-shake'
      )}
      onClick={() => { onToggle(hex); }}
      style={{
        'backgroundImage': _orbBackground(hex, selected),
        'boxShadow': _orbBoxShadow(selected),
        'height': _DOT_DIAMETER_PX,
        'width': _DOT_DIAMETER_PX,
        ...positionStyle
      }}
      type='button'
    />
  );
}

// ── ColorSeedPicker ─────────────────────────────────────────────────────────────

export function ColorSeedPicker({ onChange, seeds }: ColorSeedPickerProps): React.JSX.Element {
  const [shakeHex, setShakeHex] = useState<string | null>(null);

  useEffect(() => {
    if (shakeHex === null) { return undefined; }
    const timer = setTimeout(() => { setShakeHex(null); }, 240);
    return () => { clearTimeout(timer); };
  }, [shakeHex]);

  function handleToggle(hex: string): void {
    const next = ColorSeed.toggled(seeds, hex);
    if (next === seeds) {
      setShakeHex(hex);
      return;
    }
    onChange(next);
  }

  const customSeeds = seeds.filter((seed) => { return !ColorSeed.isCandidate(seed); });

  return (
    <div className='flex flex-col items-center gap-2'>
      <div
        className='relative mx-auto'
        style={{ 'height': `${_GRID_SIZE_PX}px`, 'width': `${_GRID_SIZE_PX}px` }}
      >
        {ColorSeed.CANDIDATE_GRID.map((slot) => {
          return (
            <_ColorDot
              hex={slot.hex}
              key={slot.hex}
              onToggle={handleToggle}
              position={_axialToPixel(slot.q, slot.r)}
              selected={ColorSeed.isSelected(seeds, slot.hex)}
              shaking={shakeHex === slot.hex}
            />
          );
        })}
      </div>
      {customSeeds.length > 0 && (
        <div className='flex flex-wrap justify-center gap-2'>
          {customSeeds.map((hex) => {
            return (
              <_ColorDot
                hex={hex}
                key={hex}
                onToggle={handleToggle}
                selected
                shaking={shakeHex === hex}
              />
            );
          })}
        </div>
      )}
      <p className='type-label'>{seeds.length} of {ColorSeed.MAX_SEEDS} selected</p>
    </div>
  );
}
