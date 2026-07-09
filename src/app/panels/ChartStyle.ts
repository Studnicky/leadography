/**
 * ChartStyle — shared Recharts tooltip/tick styling tokens used across panel
 * charts, so palette/theme changes only need to repaint via CSS variables.
 *
 * @module
 */

import type React from 'react';

export class ChartStyle {
  static readonly TICK = { 'fill': 'var(--foreground-muted)', 'fontSize': 10 };

  static readonly TOOLTIP: React.CSSProperties = {
    'backgroundColor': 'var(--popover)',
    'border': '1px solid var(--border)',
    'borderRadius': 6,
    'color': 'var(--popover-foreground)',
    'fontSize': 11
  };
}
