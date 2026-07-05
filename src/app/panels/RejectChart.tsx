/**
 * RejectChart — reason-category distribution for the same filtered rejects
 * rendered by RejectPanel.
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

import { ChartClickPayload } from './ChartClickPayload.js';
import { RejectChartData } from './RejectChartData.js';

const TOOLTIP_STYLE: React.CSSProperties = {
  'backgroundColor': 'var(--popover)',
  'border': '1px solid var(--border)',
  'borderRadius': 6,
  'color': 'var(--popover-foreground)',
  'fontSize': 11
};

const TICK_STYLE = { 'fill': 'var(--foreground-muted)', 'fontSize': 10 };

type PropsType = {
  'onReasonSelect'?: (label: string) => void;
  'rows': readonly Protocol.RejectedRowType[];
};

export function RejectChart({ onReasonSelect, rows }: PropsType): React.JSX.Element | null {
  const series = RejectChartData.reasonCountsFrom(rows);
  if (series.length === 0) { return null; }

  return (
    <div aria-label="Rejected rows by reason">
      <h4 className="type-section mb-1">Reject Reasons</h4>
      <div className="h-48 w-full">
        <ResponsiveContainer height="100%" width="100%">
          <BarChart
            data={series}
            layout="vertical"
            margin={{ 'bottom': 0, 'left': 0, 'right': 8, 'top': 4 }}
            onClick={(state) => {
              const label = ChartClickPayload.string(state, 'label');
              if (onReasonSelect !== undefined && label !== null) { onReasonSelect(label); }
            }}
          >
            <CartesianGrid horizontal={false} stroke="var(--border-subtle)" strokeDasharray="3 3" />
            <XAxis allowDecimals={false} axisLine={false} tick={TICK_STYLE} tickLine={false} type="number" />
            <YAxis
              axisLine={false}
              dataKey="label"
              tick={TICK_STYLE}
              tickFormatter={(value: string) => { return value.length > 18 ? `${value.slice(0, 18)}...` : value; }}
              tickLine={false}
              type="category"
              width={112}
            />
            <Tooltip
              contentStyle={TOOLTIP_STYLE}
              cursor={{ 'fill': 'var(--surface-raised)' }}
              formatter={(value) => { return [value, 'Rows']; }}
            />
            <Bar dataKey="count" fill="var(--chart-1)" name="Rows" radius={[0, 2, 2, 0]} />
          </BarChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}
