/**
 * TimelineChart — compact area chart of per-bucket activity over time,
 * rendered above the transport scrubber and sharing its time domain.
 *
 * Clicking anywhere on the chart seeks to that bucket's time, the same
 * SEEK dispatch the range-input scrubber already sends, so the chart is a
 * second scrubbing surface rather than a passive plot. A reference line
 * marks the current playback cursor.
 *
 * Colors resolve through `var(--chart-1)`/`var(--primary)` tokens directly,
 * so the chart repaints for free on theme/palette change.
 *
 * @module
 */

import type React from 'react';

import {
  Area,
  AreaChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis
} from 'recharts';

import type { Protocol } from '../worker/protocol.js';

import { TimelineChartData } from './TimelineChartData.js';

const TOOLTIP_STYLE: React.CSSProperties = {
  'backgroundColor': 'var(--popover)',
  'border': '1px solid var(--border)',
  'borderRadius': 6,
  'color': 'var(--popover-foreground)',
  'fontSize': 11
};
const DATE_TIME_FORMAT = new Intl.DateTimeFormat(undefined, {
  'day': 'numeric',
  'hour': 'numeric',
  'minute': '2-digit',
  'month': 'numeric',
  'second': '2-digit',
  'year': 'numeric'
});

type PropsType = {
  'buckets': readonly Protocol.TimelineBucketType[];
  'onSeek': (tMs: number) => void;
  'playCursorMs': number;
};

/** Extract a finite millisecond timestamp from recharts' click-event activeLabel, whatever its runtime type. */
function seekTargetFrom(activeLabel: unknown): number | null {
  const n = typeof activeLabel === 'number' ? activeLabel : Number(activeLabel);
  return Number.isFinite(n) ? n : null;
}

export function TimelineChart({ buckets, onSeek, playCursorMs }: PropsType): React.JSX.Element | null {
  if (buckets.length === 0) {
    return null;
  }

  const series = TimelineChartData.seriesFrom(buckets);

  return (
    <div aria-label="Activity over time" className='h-14 w-full px-1'>
      <ResponsiveContainer height="100%" width="100%">
        <AreaChart
          data={series}
          margin={{ 'bottom': 0, 'left': 0, 'right': 0, 'top': 4 }}
          onClick={(state) => {
            const target = seekTargetFrom(state?.activeLabel);
            if (target !== null) { onSeek(target); }
          }}
        >
          <XAxis dataKey="tMs" domain={['dataMin', 'dataMax']} hide type="number" />
          <YAxis hide />
          <Tooltip
            contentStyle={TOOLTIP_STYLE}
            formatter={(value) => {
              const n = typeof value === 'number' ? value : Number(value);
              return [Number.isFinite(n) ? n.toFixed(1) : '—', 'Activity'];
            }}
            labelFormatter={(label) => {
              const n = typeof label === 'number' ? label : Number(label);
              return Number.isFinite(n) ? DATE_TIME_FORMAT.format(n) : '';
            }}
          />
          <ReferenceLine stroke="var(--primary)" strokeWidth={2} x={playCursorMs} />
          <Area dataKey="activity" fill="var(--chart-1)" fillOpacity={0.3} stroke="var(--chart-1)" type="monotone" />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
}
