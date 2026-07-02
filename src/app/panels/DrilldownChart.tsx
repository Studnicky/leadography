/**
 * DrilldownChart — grouped-bar comparison of CPL and margin across sibling
 * nodes at one Drilldown depth. Renders alongside (never replacing) the
 * existing table row set for the same siblings, using the exact counters
 * already computed for those rows.
 *
 * Colors resolve through `var(--chart-1)`/`var(--chart-2)` and the
 * foreground/surface tokens directly (not a getComputedStyle snapshot), so
 * the chart repaints for free on every theme/palette change — recharts
 * accepts a CSS custom property string directly as an SVG fill/stroke value.
 *
 * @module
 */

import type React from 'react';

import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis
} from 'recharts';

import type { Protocol } from '../worker/protocol.js';

import { DrilldownChartData } from './DrilldownChartData.js';

const TOOLTIP_STYLE: React.CSSProperties = {
  'backgroundColor': 'var(--popover)',
  'border': '1px solid var(--border)',
  'borderRadius': 6,
  'color': 'var(--popover-foreground)',
  'fontSize': 11
};

const TICK_STYLE = { 'fill': 'var(--foreground-muted)', 'fontSize': 10 };

type PropsType = {
  'siblings': readonly { 'counters': Protocol.DrilldownCountersType; 'label': string }[];
};

export function DrilldownChart({ siblings }: PropsType): React.JSX.Element | null {
  if (siblings.length < 2) {
    // A single sibling has nothing to compare against — skip the chart,
    // the table row already shows its exact numbers.
    return null;
  }

  const series = DrilldownChartData.seriesFrom(siblings);

  return (
    <div aria-label="Sibling CPL and margin comparison" className='h-40 w-full py-1'>
      <ResponsiveContainer height="100%" width="100%">
        <BarChart data={series} margin={{ 'bottom': 0, 'left': 0, 'right': 8, 'top': 4 }}>
          <CartesianGrid stroke="var(--border-subtle)" strokeDasharray="3 3" vertical={false} />
          <XAxis
            dataKey="label"
            height={24}
            interval={0}
            tick={TICK_STYLE}
            tickLine={false}
          />
          <YAxis
            axisLine={false}
            tick={TICK_STYLE}
            tickLine={false}
            width={40}
            yAxisId="cpl"
          />
          <YAxis
            axisLine={false}
            hide
            orientation="right"
            tick={TICK_STYLE}
            tickLine={false}
            yAxisId="margin"
          />
          <Tooltip contentStyle={TOOLTIP_STYLE} cursor={{ 'fill': 'var(--surface-raised)' }} />
          <Bar dataKey="cpl" fill="var(--chart-1)" name="CPL" radius={[2, 2, 0, 0]} yAxisId="cpl" />
          <Bar dataKey="marginPercent" fill="var(--chart-2)" name="Margin %" radius={[2, 2, 0, 0]} yAxisId="margin" />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}
