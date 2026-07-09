/**
 * AnomalyChart — stacked severity-by-metric view for the same
 * drilldown-filtered anomalies rendered by AnomalyPanel.
 *
 * @module
 */

import type React from 'react';

import type { Anomaly } from '../../alerts/Anomaly.js';

import { Humanize } from '../vocab/Humanize.js';
import { AnomalyChartData } from './AnomalyChartData.js';
import { ChartClickPayload } from './ChartClickPayload.js';
import { HorizontalBarChart } from './HorizontalBarChart.js';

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
        <HorizontalBarChart
          allowDecimals={false}
          bars={[
            { 'dataKey': 'critical', 'fill': 'var(--severity-critical)', 'name': 'Critical', 'radius': [0, 0, 0, 0], 'stackId': 'severity' },
            { 'dataKey': 'high', 'fill': 'var(--severity-high)', 'name': 'High', 'radius': [0, 0, 0, 0], 'stackId': 'severity' },
            { 'dataKey': 'medium', 'fill': 'var(--severity-medium)', 'name': 'Medium', 'radius': [0, 2, 2, 0], 'stackId': 'severity' }
          ]}
          data={series}
          onClick={(state) => {
            const metric = AnomalyMetric.parse(ChartClickPayload.string(state, 'metric'));
            if (onMetricSelect !== undefined && metric !== null) { onMetricSelect(metric); }
          }}
          tickFormatter={(value: string) => { const result = Humanize.label(value);
            return result; }}
          tooltipLabelFormatter={(label) => { const result = Humanize.label(String(label));
            return result; }}
          width={96}
        />
      </div>
    </div>
  );
}
