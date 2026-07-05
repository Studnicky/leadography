/**
 * ExperimentsChart — analysis-specific chart for experiment results, rendered
 * alongside (not replacing) the existing results table so no precision is lost.
 *
 * Colors resolve through `var(--chart-1)`/`var(--chart-2)` and the
 * foreground/surface tokens directly.
 *
 * @module
 */

import type React from 'react';

import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Scatter,
  ScatterChart,
  Tooltip,
  XAxis,
  YAxis
} from 'recharts';

import type { Protocol } from '../worker/protocol.js';

import { ChartClickPayload } from './ChartClickPayload.js';
import { ExperimentsChartData } from './ExperimentsChartData.js';

const TOOLTIP_STYLE: React.CSSProperties = {
  'backgroundColor': 'var(--popover)',
  'border': '1px solid var(--border)',
  'borderRadius': 6,
  'color': 'var(--popover-foreground)',
  'fontSize': 11
};

const TICK_STYLE = { 'fill': 'var(--foreground-muted)', 'fontSize': 10 };

type PropsType = {
  'analysis': Protocol.ExperimentAnalysisType;
  'onProjectionSelect'?: (field: string, value: string) => void;
  'rows': readonly Protocol.ExperimentRowType[];
};

export function ExperimentsChart({ analysis, onProjectionSelect, rows }: PropsType): React.JSX.Element | null {
  if (rows.length === 0) {
    return null;
  }

  if (analysis === 'holdout') {
    const series = ExperimentsChartData.holdoutPriorityPointsFrom(rows);
    return (
      <div aria-label="Holdout priority by confidence and information gain" className='h-44 w-full py-1'>
        <ResponsiveContainer height="100%" width="100%">
          <ScatterChart
            data={series}
            margin={{ 'bottom': 0, 'left': 0, 'right': 8, 'top': 4 }}
            onClick={(event) => {
              const value = ChartClickPayload.string(event, 'label');
              if (value !== null) { onProjectionSelect?.('pocketId', value); }
            }}
          >
            <CartesianGrid stroke="var(--border-subtle)" strokeDasharray="3 3" />
            <XAxis
              axisLine={false}
              dataKey="confidence"
              name="Confidence %"
              tick={TICK_STYLE}
              tickLine={false}
              type="number"
              width={40}
            />
            <YAxis
              axisLine={false}
              dataKey="infoGain"
              name="Info Gain %"
              tick={TICK_STYLE}
              tickLine={false}
              type="number"
              width={42}
            />
            <Tooltip
              contentStyle={TOOLTIP_STYLE}
              cursor={{ 'stroke': 'var(--border)' }}
              formatter={(value, name) => {
                const n = typeof value === 'number' ? value : Number(value);
                return [Number.isFinite(n) ? `${n.toFixed(1)}%` : '—', name];
              }}
              labelFormatter={(_label, payload) => { const result = String(payload[0]?.payload?.label ?? '');
                return result; }}
            />
            <Scatter dataKey="infoGain" fill="var(--chart-1)" name="Info Gain %" />
          </ScatterChart>
        </ResponsiveContainer>
      </div>
    );
  }

  if (analysis === 'creative') {
    const series = ExperimentsChartData.creativeLiftSeriesFrom(rows);
    return (
      <div aria-label="Creative signal mean and lift comparison" className='h-44 w-full py-1'>
        <ResponsiveContainer height="100%" width="100%">
          <BarChart
            data={series}
            layout="vertical"
            margin={{ 'bottom': 0, 'left': 0, 'right': 8, 'top': 4 }}
            onClick={(event) => {
              const value = ChartClickPayload.string(event, 'label');
              if (value !== null) { onProjectionSelect?.('dimensionValue', value); }
            }}
          >
            <CartesianGrid horizontal={false} stroke="var(--border-subtle)" strokeDasharray="3 3" />
            <XAxis axisLine={false} tick={TICK_STYLE} tickLine={false} type="number" />
            <YAxis
              axisLine={false}
              dataKey="label"
              tick={TICK_STYLE}
              tickFormatter={(value: string) => { return value.length > 14 ? `${value.slice(0, 14)}…` : value; }}
              tickLine={false}
              type="category"
              width={88}
            />
            <Tooltip
              contentStyle={TOOLTIP_STYLE}
              cursor={{ 'fill': 'var(--surface-raised)' }}
              formatter={(value) => {
                const n = typeof value === 'number' ? value : Number(value);
                return Number.isFinite(n) ? `${n.toFixed(1)}%` : '—';
              }}
            />
            <Bar dataKey="signalMean" fill="var(--chart-1)" name="Signal Mean %" radius={[0, 2, 2, 0]} />
            <Bar dataKey="lift" fill="var(--chart-2)" name="Lift %" radius={[0, 2, 2, 0]} />
          </BarChart>
        </ResponsiveContainer>
      </div>
    );
  }

  const series = ExperimentsChartData.landingBeforeAfterSeriesFrom(rows);

  return (
    <div aria-label="Landing page approval-rate before/after comparison" className='h-40 w-full py-1'>
      <ResponsiveContainer height="100%" width="100%">
        <BarChart
          data={series}
          margin={{ 'bottom': 0, 'left': 0, 'right': 8, 'top': 4 }}
          onClick={(event) => {
            const value = ChartClickPayload.string(event, 'label');
            if (value !== null) { onProjectionSelect?.('landingPageUrl', value); }
          }}
        >
          <CartesianGrid stroke="var(--border-subtle)" strokeDasharray="3 3" vertical={false} />
          <XAxis
            dataKey="label"
            height={24}
            interval={0}
            tick={TICK_STYLE}
            tickFormatter={(value: string) => { return value.length > 14 ? `${value.slice(0, 14)}…` : value; }}
            tickLine={false}
          />
          <YAxis axisLine={false} tick={TICK_STYLE} tickLine={false} width={40} />
          <Tooltip
            contentStyle={TOOLTIP_STYLE}
            cursor={{ 'fill': 'var(--surface-raised)' }}
            formatter={(value) => {
              const n = typeof value === 'number' ? value : Number(value);
              return Number.isFinite(n) ? `${n.toFixed(1)}%` : '—';
            }}
          />
          <Bar dataKey="before" fill="var(--chart-1)" name="Before %" radius={[2, 2, 0, 0]} />
          <Bar dataKey="after" fill="var(--chart-2)" name="After %" radius={[2, 2, 0, 0]} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}
