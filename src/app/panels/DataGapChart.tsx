/**
 * DataGapChart — categorical distribution of missing quality signals for the
 * same drilldown-filtered rows rendered by DataGapPanel.
 *
 * @module
 */

import type React from 'react';

import type { DataGap } from '../../schemas/analysis/DataGap.js';

import { Humanize } from '../vocab/Humanize.js';
import { ChartClickPayload } from './ChartClickPayload.js';
import { DataGapChartData } from './DataGapChartData.js';
import { HorizontalBarChart } from './HorizontalBarChart.js';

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
        <HorizontalBarChart
          allowDecimals={false}
          bars={[{ 'dataKey': 'count', 'fill': 'var(--chart-1)', 'name': 'Gaps' }]}
          data={series}
          onClick={(state) => {
            const signal = GapSignal.parse(ChartClickPayload.string(state, 'signal'));
            if (onSignalSelect !== undefined && signal !== null) { onSignalSelect(signal); }
          }}
          tickFormatter={(value: string) => { const result = Humanize.label(value);
            return result; }}
          tooltipFormatter={(value) => { return [value, 'Gaps']; }}
          tooltipLabelFormatter={(label) => { const result = Humanize.label(String(label));
            return result; }}
          width={92}
        />
      </div>
    </div>
  );
}
