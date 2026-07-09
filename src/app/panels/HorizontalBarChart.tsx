/**
 * HorizontalBarChart — shared `BarChart layout="vertical"` skeleton for panel
 * charts that plot a horizontal bar (or stacked/multi-series bar) against a
 * categorical `label` axis. Per-caller interaction (click dispatch) and
 * formatting (tick/tooltip) stay with the caller via props.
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

import { ChartStyle } from './ChartStyle.js';

type BarSpecType = {
  'dataKey': NonNullable<React.ComponentProps<typeof Bar>['dataKey']>;
  'fill': NonNullable<React.ComponentProps<typeof Bar>['fill']>;
  'name'?: NonNullable<React.ComponentProps<typeof Bar>['name']>;
  'radius'?: NonNullable<React.ComponentProps<typeof Bar>['radius']>;
  'stackId'?: NonNullable<React.ComponentProps<typeof Bar>['stackId']>;
};

type PropsType = {
  'allowDecimals'?: boolean;
  'bars': readonly BarSpecType[];
  'data': NonNullable<React.ComponentProps<typeof BarChart>['data']>;
  'onClick'?: NonNullable<React.ComponentProps<typeof BarChart>['onClick']>;
  'tickFormatter'?: NonNullable<React.ComponentProps<typeof YAxis>['tickFormatter']>;
  'tooltipFormatter'?: NonNullable<React.ComponentProps<typeof Tooltip>['formatter']>;
  'tooltipLabelFormatter'?: NonNullable<React.ComponentProps<typeof Tooltip>['labelFormatter']>;
  'width': number;
};

export function HorizontalBarChart({ allowDecimals, bars, data, onClick, tickFormatter, tooltipFormatter, tooltipLabelFormatter, width }: PropsType): React.JSX.Element {
  return (
    <ResponsiveContainer height="100%" width="100%">
      <BarChart
        data={data}
        layout="vertical"
        margin={{ 'bottom': 0, 'left': 0, 'right': 8, 'top': 4 }}
        {...(onClick !== undefined ? { 'onClick': onClick } : {})}
      >
        <CartesianGrid horizontal={false} stroke="var(--border-subtle)" strokeDasharray="3 3" />
        <XAxis
          {...(allowDecimals !== undefined ? { 'allowDecimals': allowDecimals } : {})}
          axisLine={false}
          tick={ChartStyle.TICK}
          tickLine={false}
          type="number"
        />
        <YAxis
          axisLine={false}
          dataKey="label"
          tick={ChartStyle.TICK}
          {...(tickFormatter !== undefined ? { 'tickFormatter': tickFormatter } : {})}
          tickLine={false}
          type="category"
          width={width}
        />
        <Tooltip
          contentStyle={ChartStyle.TOOLTIP}
          cursor={{ 'fill': 'var(--surface-raised)' }}
          {...(tooltipFormatter !== undefined ? { 'formatter': tooltipFormatter } : {})}
          {...(tooltipLabelFormatter !== undefined ? { 'labelFormatter': tooltipLabelFormatter } : {})}
        />
        {bars.map((bar) => { return (
          <Bar
            dataKey={bar.dataKey}
            fill={bar.fill}
            key={String(bar.dataKey)}
            radius={bar.radius ?? [0, 2, 2, 0]}
            {...(bar.name !== undefined ? { 'name': bar.name } : {})}
            {...(bar.stackId !== undefined ? { 'stackId': bar.stackId } : {})}
          />
        ); })}
      </BarChart>
    </ResponsiveContainer>
  );
}
