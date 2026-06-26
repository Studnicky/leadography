/**
 * DrilldownPanel (S5) — drilldown table for the selected pocket.
 *
 * Reads the DrilldownPayloadType from drilldownStore (populated by
 * `query:result` messages with type='drilldown') and synthesizes
 * hierarchical rows from the counter totals for the selected pocket.
 *
 * @module
 */

import { useState } from 'react';

import type { Protocol } from '../worker/protocol.js';

import { useDrilldownStore } from '../stores/drilldownStore.js';
import { useEvidenceStore } from '../stores/evidenceStore.js';
import { useViewStore } from '../stores/viewStore.js';

type DrilldownRowType = {
  'children'?: readonly DrilldownRowType[];
  'count': number;
  'id': string;
  'label': string;
  'level': 'campaign' | 'creative' | 'offer' | 'page';
  'score': number;
};

type RowItemPropsType = {
  'depth': number;
  'row': DrilldownRowType;
};

function DrilldownItem({ depth, row }: RowItemPropsType): React.JSX.Element {
  const [expanded, setExpanded] = useState(false);
  const hasChildren = (row.children?.length ?? 0) > 0;

  return (
    <>
      <tr
        style={{
          'background': depth % 2 === 0 ? 'transparent' : 'rgba(255,255,255,0.02)',
          'cursor': hasChildren ? 'pointer' : 'default'
        }}
        onClick={() => {
          if (hasChildren) {
            setExpanded((prev) => { return !prev; });
          }
        }}
      >
        <td style={{ 'color': '#ccc', 'fontSize': '11px', 'padding': '4px 8px', 'paddingLeft': `${String(8 + depth * 16)}px` }}>
          {hasChildren && <span style={{ 'marginRight': '4px' }}>{expanded ? '▾' : '▸'}</span>}
          {row.label}
        </td>
        <td style={{ 'color': '#888', 'fontSize': '11px', 'padding': '4px 8px', 'textAlign': 'right' }}>
          {row.count.toLocaleString()}
        </td>
        <td style={{ 'color': '#888', 'fontSize': '11px', 'padding': '4px 8px', 'textAlign': 'right' }}>
          {(row.score * 100).toFixed(0)}%
        </td>
      </tr>
      {expanded && row.children?.map((child) => {
        return <DrilldownItem key={child.id} depth={depth + 1} row={child} />;
      })}
    </>
  );
}

/**
 * Synthesize DrilldownRowType[] from the worker's DrilldownPayloadType.
 * The real hierarchical grouper (HierarchicalGrouper, STATUS item 5) is not yet
 * wired; this derives meaningful top-level rows from the bucket counters.
 */
function synthesizeRows(payload: Protocol.DrilldownPayloadType): DrilldownRowType[] {
  const { counters, pocketId } = payload;
  const total = Math.max(counters.totalCount, 1);
  const rows: DrilldownRowType[] = [];

  if (counters.clickCount > 0) {
    rows.push({
      'count': counters.clickCount,
      'id': `${pocketId}-clicks`,
      'label': 'Clicks',
      'level': 'campaign',
      'score': counters.clickCount / total
    });
  }
  if (counters.leadCount > 0) {
    const approvedChildren: DrilldownRowType[] = counters.approvedCount > 0
      ? [{
        'count': counters.approvedCount,
        'id': `${pocketId}-approved`,
        'label': 'Approved',
        'level': 'creative',
        'score': counters.approvedCount / Math.max(counters.leadCount, 1)
      }]
      : [];
    rows.push({
      'children': approvedChildren,
      'count': counters.leadCount,
      'id': `${pocketId}-leads`,
      'label': 'Leads',
      'level': 'campaign',
      'score': counters.leadCount / total
    });
  }
  if (counters.postbackCount > 0) {
    rows.push({
      'count': counters.postbackCount,
      'id': `${pocketId}-postbacks`,
      'label': 'Postbacks',
      'level': 'page',
      'score': counters.postbackCount / total
    });
  }
  if (counters.rejectedCount > 0) {
    rows.push({
      'count': counters.rejectedCount,
      'id': `${pocketId}-rejected`,
      'label': 'Rejected',
      'level': 'offer',
      'score': 0
    });
  }
  if (counters.spend > 0) {
    rows.push({
      'count': 1,
      'id': `${pocketId}-spend`,
      'label': `Spend $${counters.spend.toFixed(2)}`,
      'level': 'offer',
      'score': 0
    });
  }

  return rows;
}

export function DrilldownPanel(): React.JSX.Element {
  const selectedPocketId = useViewStore((s) => { const result = s.selectedPocketId; return result; });
  const evidenceState = useEvidenceStore((s) => { const result = s.loadState; return result; });
  const byPocketId = useDrilldownStore((s) => { const result = s.byPocketId; return result; });

  if (selectedPocketId === null) {
    return (
      <div style={{ 'color': '#555', 'fontSize': '12px', 'padding': '12px' }}>
        Select a pocket on the map or from the pockets list to drill down.
      </div>
    );
  }

  if (evidenceState.status === 'loading') {
    return (
      <div style={{ 'color': '#555', 'fontSize': '12px', 'padding': '12px' }}>
        Loading drilldown…
      </div>
    );
  }

  const drilldownPayload = byPocketId.get(selectedPocketId);
  const displayRows = drilldownPayload !== undefined ? synthesizeRows(drilldownPayload) : [];

  return (
    <section aria-label='Drilldown table' style={{ 'height': '100%', 'overflow': 'auto' }}>
      {displayRows.length === 0 ? (
        <div style={{ 'color': '#555', 'fontSize': '12px', 'padding': '12px' }}>
          No drilldown data available for this pocket.
        </div>
      ) : (
        <table style={{ 'borderCollapse': 'collapse', 'fontSize': '11px', 'width': '100%' }}>
          <thead>
            <tr style={{ 'borderBottom': '1px solid #333' }}>
              <th style={{ 'color': '#777', 'fontWeight': 400, 'padding': '6px 8px', 'textAlign': 'left' }}>
                Campaign / Creative / Page / Offer
              </th>
              <th style={{ 'color': '#777', 'fontWeight': 400, 'padding': '6px 8px', 'textAlign': 'right' }}>
                Leads
              </th>
              <th style={{ 'color': '#777', 'fontWeight': 400, 'padding': '6px 8px', 'textAlign': 'right' }}>
                Score
              </th>
            </tr>
          </thead>
          <tbody>
            {displayRows.map((row) => {
              return <DrilldownItem key={row.id} depth={0} row={row} />;
            })}
          </tbody>
        </table>
      )}
    </section>
  );
}
