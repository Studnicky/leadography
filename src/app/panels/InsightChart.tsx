/**
 * InsightChart — horizontal bar comparison of an insight preset result (or
 * an ask/semantic-hit list, adapted to the same shape), rendered in the
 * bottom-panel chart column (F-U-7, mandated for Insights specifically).
 *
 * Tokens resolve through `var(--chart-N)`/`var(--border-subtle)` directly
 * so the chart repaints for free on every theme/palette change.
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

import { Humanize } from '../vocab/Humanize.js';
import { ChartClickPayload } from './ChartClickPayload.js';
import { InsightChartData } from './InsightChartData.js';

const TOOLTIP_STYLE: React.CSSProperties = {
  'backgroundColor': 'var(--popover)',
  'border': '1px solid var(--border)',
  'borderRadius': 6,
  'color': 'var(--popover-foreground)',
  'fontSize': 11
};

const TICK_STYLE = { 'fill': 'var(--foreground-muted)', 'fontSize': 10 };

const SERIES_COLORS = ['var(--chart-1)', 'var(--chart-2)', 'var(--chart-3)', 'var(--chart-4)', 'var(--chart-5)'];

type PropsType = {
  'columns': readonly string[];
  'onLabelSelect'?: (field: string, value: string) => void;
  'rows': readonly Protocol.InsightRowType[];
  /** Shown above the chart when the row set is capped — "Showing top 15 of N". */
  'title'?: string;
};

export function InsightChart({ columns, onLabelSelect, rows, title }: PropsType): React.JSX.Element | null {
  const series = InsightChartData.from(columns, rows);
  if (series === null) {
    // Genuinely nothing chartable (empty/1-row, or no numeric column) —
    // the caller omits this from the layout's chart slot for the same
    // reason, so this null only matters if a caller renders it directly.
    return null;
  }

  return (
    <div aria-label="Insight result chart">
      {title !== undefined && (
        <h4 className='type-section mb-1'>{title}</h4>
      )}
      {series.totalCount > series.shownCount && (
        <p className='type-hint mb-1.5'>
          Showing top {series.shownCount} of {series.totalCount.toLocaleString()}
        </p>
      )}
      <div className='h-56 w-full'>
        <ResponsiveContainer height="100%" width="100%">
          <BarChart
            data={series.data}
            layout="vertical"
            margin={{ 'bottom': 0, 'left': 0, 'right': 8, 'top': 4 }}
            onClick={(state) => {
              const label = ChartClickPayload.string(state, 'label');
              if (onLabelSelect !== undefined && label !== null) { onLabelSelect(series.labelKey, label); }
            }}
          >
            <CartesianGrid horizontal={false} stroke="var(--border-subtle)" strokeDasharray="3 3" />
            <XAxis axisLine={false} tick={TICK_STYLE} tickLine={false} type="number" />
            <YAxis
              axisLine={false}
              dataKey="label"
              tick={TICK_STYLE}
              tickLine={false}
              type="category"
              width={96}
            />
            <Tooltip contentStyle={TOOLTIP_STYLE} cursor={{ 'fill': 'var(--surface-raised)' }} />
            {series.seriesKeys.map((key, i) => { return (
              <Bar dataKey={key} fill={SERIES_COLORS[i % SERIES_COLORS.length]} key={key} name={Humanize.label(key)} radius={[0, 2, 2, 0]} />
            ); })}
          </BarChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}
