/**
 * DataGapChart — categorical distribution of missing quality signals for the
 * same drilldown-filtered rows rendered by DataGapPanel.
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

import type { DataGap } from '../../schemas/analysis/DataGap.js';

import { Humanize } from '../vocab/Humanize.js';
import { ChartClickPayload } from './ChartClickPayload.js';
import { DataGapChartData } from './DataGapChartData.js';

const TOOLTIP_STYLE: React.CSSProperties = {
  'backgroundColor': 'var(--popover)',
  'border': '1px solid var(--border)',
  'borderRadius': 6,
  'color': 'var(--popover-foreground)',
  'fontSize': 11
};

const TICK_STYLE = { 'fill': 'var(--foreground-muted)', 'fontSize': 10 };

type PropsType = {
  'gaps': readonly DataGap.Type[];
  'onSignalSelect'?: (signal: DataGap.SignalType) => void;
};

class GapSignal {
  static parse(value: string | null): DataGap.SignalType | null {
    switch (value) {
      case 'cadence':
      case 'contamination':
      case 'delayedValue':
      case 'monetization':
      case 'platformTruth':
      case 'suppression':
      case 'validity':
        return value;
      default:
        return null;
    }
  }
}

export function DataGapChart({ gaps, onSignalSelect }: PropsType): React.JSX.Element | null {
  const series = DataGapChartData.signalCountsFrom(gaps);
  if (series.length === 0) { return null; }

  return (
    <div aria-label="Data gap signal distribution">
      <h4 className="type-section mb-1">Gap Distribution</h4>
      <div className="h-48 w-full">
        <ResponsiveContainer height="100%" width="100%">
          <BarChart
            data={series}
            layout="vertical"
            margin={{ 'bottom': 0, 'left': 0, 'right': 8, 'top': 4 }}
            onClick={(state) => {
              const signal = GapSignal.parse(ChartClickPayload.string(state, 'signal'));
              if (onSignalSelect !== undefined && signal !== null) { onSignalSelect(signal); }
            }}
          >
            <CartesianGrid horizontal={false} stroke="var(--border-subtle)" strokeDasharray="3 3" />
            <XAxis allowDecimals={false} axisLine={false} tick={TICK_STYLE} tickLine={false} type="number" />
            <YAxis
              axisLine={false}
              dataKey="label"
              tick={TICK_STYLE}
              tickFormatter={(value: string) => { const result = Humanize.label(value);
                return result; }}
              tickLine={false}
              type="category"
              width={92}
            />
            <Tooltip
              contentStyle={TOOLTIP_STYLE}
              cursor={{ 'fill': 'var(--surface-raised)' }}
              formatter={(value) => { return [value, 'Gaps']; }}
              labelFormatter={(label) => { const result = Humanize.label(String(label));
                return result; }}
            />
            <Bar dataKey="count" fill="var(--chart-1)" name="Gaps" radius={[0, 2, 2, 0]} />
          </BarChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}
