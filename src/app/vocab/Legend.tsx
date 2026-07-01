/**
 * Legend — compact vertical key for map and panel legends.
 *
 * Renders a list of items each with an optional color swatch or symbol node,
 * a label, and an optional meaning line. Styled with theme CSS tokens consistent
 * with the surrounding panel surfaces.
 *
 * @module
 */

import React from 'react';

type SwatchColor = [number, number, number, number] | string;

type LegendItemType = {
  /** Short display label shown beside the swatch/symbol. */
  readonly 'label': string;
  /** Optional supplemental description rendered below the label at smaller size. */
  readonly 'meaning'?: string;
  /** RGBA tuple [r,g,b,a 0-255] or a CSS color string. */
  readonly 'swatch'?: SwatchColor;
  /** Arbitrary React node used as a visual indicator when no swatch is provided. */
  readonly 'symbol'?: React.ReactNode;
};

type LegendProps = {
  readonly 'items': readonly LegendItemType[];
  /** Optional heading rendered above the item list. */
  readonly 'title'?: string;
};

/** Converts color values to CSS strings for legend swatches. */
class Style {
  /** Convert an rgba tuple to a CSS rgba() string. Alpha input is 0-255. */
  static to(swatch: SwatchColor): string {
    if (typeof swatch === 'string') { return swatch; }
    const [r, g, b, a] = swatch;
    return `rgba(${r},${g},${b},${(a / 255).toFixed(3)})`;
  }
}

/**
 * Reusable compact legend component.
 * Accepts color swatches as rgba tuples or CSS strings, and arbitrary symbol nodes.
 */
export function Legend({ items, title }: LegendProps): React.JSX.Element {
  return (
    <div className="flex flex-col gap-1.5 text-xs">
      {title !== undefined && (
        <p className="text-[11px] font-semibold uppercase tracking-wider text-[var(--foreground-muted)] mb-0.5 leading-none">
          {title}
        </p>
      )}
      {items.map((item) => {
        let indicator: React.ReactNode;
        if (item.swatch !== undefined) {
          indicator = (
            <span
              className="mt-0.5 h-2.5 w-2.5 shrink-0 rounded-sm"
              style={{ 'backgroundColor': Style.to(item.swatch) }}
            />
          );
        } else if (item.symbol !== undefined) {
          indicator = (
            <span className="mt-0.5 flex h-2.5 w-2.5 shrink-0 items-center justify-center">
              {item.symbol}
            </span>
          );
        } else {
          indicator = <span className="mt-0.5 h-2.5 w-2.5 shrink-0" />;
        }
        return (
          <div key={item.label} className="flex items-start gap-2">
            {indicator}
            <span className="flex flex-col gap-0">
              <span className="text-[var(--foreground)] leading-none">{item.label}</span>
              {item.meaning !== undefined && (
                <span className="text-[10px] text-[var(--foreground-muted)] leading-snug mt-0.5">
                  {item.meaning}
                </span>
              )}
            </span>
          </div>
        );
      })}
    </div>
  );
}
