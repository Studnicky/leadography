/**
 * RejectChart — reason-category distribution for the same filtered rejects
 * rendered by RejectPanel.
 *
 * @module
 */

import type React from 'react';

import type { Protocol } from '../worker/protocol.js';

import { ChartClickPayload } from './ChartClickPayload.js';
import { HorizontalBarChart } from './HorizontalBarChart.js';
import { RejectChartData } from './RejectChartData.js';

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
        <HorizontalBarChart
          allowDecimals={false}
          bars={[{ 'dataKey': 'count', 'fill': 'var(--chart-1)', 'name': 'Rows' }]}
          data={series}
          onClick={(state) => {
            const label = ChartClickPayload.string(state, 'label');
            if (onReasonSelect !== undefined && label !== null) { onReasonSelect(label); }
          }}
          tickFormatter={(value: string) => { return value.length > 18 ? `${value.slice(0, 18)}...` : value; }}
          tooltipFormatter={(value) => { return [value, 'Rows']; }}
          width={112}
        />
      </div>
    </div>
  );
}
