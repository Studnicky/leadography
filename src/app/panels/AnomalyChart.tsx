/**
 * AnomalyChart — stacked severity-by-metric view for the same
 * drilldown-filtered anomalies rendered by AnomalyPanel.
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

import type { Anomaly } from '../../alerts/Anomaly.js';

import { Humanize } from '../vocab/Humanize.js';
import { AnomalyChartData } from './AnomalyChartData.js';
import { ChartClickPayload } from './ChartClickPayload.js';

const TOOLTIP_STYLE: React.CSSProperties = {
  'backgroundColor': 'var(--popover)',
  'border': '1px solid var(--border)',
  'borderRadius': 6,
  'color': 'var(--popover-foreground)',
  'fontSize': 11
};

const TICK_STYLE = { 'fill': 'var(--foreground-muted)', 'fontSize': 10 };

type PropsType = {
  'anomalies': readonly Anomaly.Type[];
  'onMetricSelect'?: (metric: Anomaly.Type['metric']) => void;
};

class AnomalyMetric {
  static parse(value: string | null): Anomaly.Type['metric'] | null {
    switch (value) {
      case 'cadence':
      case 'contamination':
      case 'delayedValue':
      case 'monetization':
      case 'platformTruth':
      case 'suppression':
      case 'tierDistribution':
      case 'trafficQuality':
      case 'validity':
        return value;
      default:
        return null;
    }
  }
}

export function AnomalyChart({ anomalies, onMetricSelect }: PropsType): React.JSX.Element | null {
  const series = AnomalyChartData.metricSeverityCountsFrom(anomalies);
  if (series.length === 0) { return null; }

  return (
    <div aria-label="Anomaly severity by metric">
      <h4 className="type-section mb-1">Anomaly Mix</h4>
      <div className="h-48 w-full">
        <ResponsiveContainer height="100%" width="100%">
          <BarChart
            data={series}
            layout="vertical"
            margin={{ 'bottom': 0, 'left': 0, 'right': 8, 'top': 4 }}
            onClick={(state) => {
              const metric = AnomalyMetric.parse(ChartClickPayload.string(state, 'metric'));
              if (onMetricSelect !== undefined && metric !== null) { onMetricSelect(metric); }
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
              width={96}
            />
            <Tooltip
              contentStyle={TOOLTIP_STYLE}
              cursor={{ 'fill': 'var(--surface-raised)' }}
              labelFormatter={(label) => { const result = Humanize.label(String(label));
                return result; }}
            />
            <Bar dataKey="critical" fill="var(--severity-critical)" name="Critical" radius={[0, 0, 0, 0]} stackId="severity" />
            <Bar dataKey="high" fill="var(--severity-high)" name="High" radius={[0, 0, 0, 0]} stackId="severity" />
            <Bar dataKey="medium" fill="var(--severity-medium)" name="Medium" radius={[0, 2, 2, 0]} stackId="severity" />
          </BarChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}
