/**
 * DrilldownPanel (S5) — real explorer for the selected pocket.
 *
 * Renders the HierarchicalGrouper tree returned as `groupRoot` in
 * DrilldownPayloadType. Expand/collapse per node. A group-order picker
 * lets the operator reorder propertyPriority and re-query.
 *
 * @module
 */

import { useCallback, useState } from 'react';

import type { Protocol } from '../worker/protocol.js';

import { useDrilldownStore } from '../stores/drilldownStore.js';
import { useViewStore } from '../stores/viewStore.js';

// ── Types ─────────────────────────────────────────────────────────────────────

type DrilldownPanelPropsType = {
  'onDrilldownQuery'?: (pocketId: string, groupBy?: string[]) => void;
};

// ── Group node tree renderer ──────────────────────────────────────────────────

type GroupNodePropsType = {
  'depth': number;
  'node': Protocol.DrilldownGroupNodeType;
};

function GroupNode({ depth, node }: GroupNodePropsType): React.JSX.Element {
  const [expanded, setExpanded] = useState(depth === 0);
  const hasChildren = node.grouped !== null && node.grouped.length > 0;
  const label = node.value ?? node.property ?? '(root)';

  if (depth === 0 && node.property === null) {
    // Root sentinel — render children directly
    return (
      <>
        {node.grouped?.map((child, i) => {
          return <GroupNode key={`${child.property ?? ''}-${child.value ?? ''}-${String(i)}`} depth={1} node={child} />;
        })}
      </>
    );
  }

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
        <td
          style={{
            'color': '#ccc',
            'fontSize': '11px',
            'padding': '4px 8px',
            'paddingLeft': `${String(8 + (depth - 1) * 16)}px`
          }}
        >
          {hasChildren && (
            <span style={{ 'marginRight': '4px' }}>{expanded ? '▾' : '▸'}</span>
          )}
          <span style={{ 'color': '#555', 'fontSize': '10px', 'marginRight': '4px' }}>
            {node.property ?? ''}
          </span>
          {label}
        </td>
        <td style={{ 'color': '#888', 'fontSize': '11px', 'padding': '4px 8px', 'textAlign': 'right' }}>
          {node.recordCount.toLocaleString()}
        </td>
      </tr>
      {expanded && node.grouped?.map((child, i) => {
        return (
          <GroupNode
            key={`${child.property ?? ''}-${child.value ?? ''}-${String(i)}`}
            depth={depth + 1}
            node={child}
          />
        );
      })}
    </>
  );
}

// ── GroupBy order picker ──────────────────────────────────────────────────────

const DEFAULT_GROUP_BY = ['platform', 'campaignId', 'offerId', 'device'];

type GroupByPickerPropsType = {
  'groupBy': string[];
  'onApply': (groupBy: string[]) => void;
  'onOrderChange': (groupBy: string[]) => void;
};

function GroupByPicker({ groupBy, onApply, onOrderChange }: GroupByPickerPropsType): React.JSX.Element {
  const move = useCallback((index: number, direction: -1 | 1) => {
    const next = [...groupBy];
    const targetIndex = index + direction;
    if (targetIndex < 0 || targetIndex >= next.length) {
      return;
    }
    const a = next[index];
    const b = next[targetIndex];
    if (a === undefined || b === undefined) {
      return;
    }
    next[index] = b;
    next[targetIndex] = a;
    onOrderChange(next);
  }, [groupBy, onOrderChange]);

  return (
    <div style={{ 'borderTop': '1px solid #222', 'padding': '8px 8px 4px' }}>
      <div style={{ 'color': '#777', 'fontSize': '10px', 'marginBottom': '4px' }}>Group order</div>
      {groupBy.map((prop, i) => {
        return (
          <div
            key={prop}
            style={{ 'alignItems': 'center', 'display': 'flex', 'gap': '4px', 'marginBottom': '2px' }}
          >
            <span style={{ 'color': '#aaa', 'flex': 1, 'fontSize': '10px' }}>{prop}</span>
            <button
              disabled={i === 0}
              style={{
                'background': 'transparent',
                'border': 'none',
                'color': i === 0 ? '#333' : '#888',
                'cursor': i === 0 ? 'default' : 'pointer',
                'fontSize': '10px',
                'padding': '0 2px'
              }}
              type='button'
              onClick={() => { move(i, -1); }}
            >
              ▲
            </button>
            <button
              disabled={i === groupBy.length - 1}
              style={{
                'background': 'transparent',
                'border': 'none',
                'color': i === groupBy.length - 1 ? '#333' : '#888',
                'cursor': i === groupBy.length - 1 ? 'default' : 'pointer',
                'fontSize': '10px',
                'padding': '0 2px'
              }}
              type='button'
              onClick={() => { move(i, 1); }}
            >
              ▼
            </button>
          </div>
        );
      })}
      <button
        style={{
          'background': 'transparent',
          'border': '1px solid #444',
          'borderRadius': '3px',
          'color': '#888',
          'cursor': 'pointer',
          'fontSize': '10px',
          'marginTop': '4px',
          'padding': '3px 8px'
        }}
        type='button'
        onClick={() => { onApply(groupBy); }}
      >
        Re-group
      </button>
    </div>
  );
}

// ── DrilldownPanel ────────────────────────────────────────────────────────────

export function DrilldownPanel({ onDrilldownQuery }: DrilldownPanelPropsType): React.JSX.Element {
  const [groupBy, setGroupBy] = useState<string[]>(DEFAULT_GROUP_BY);

  const selectedPocketId = useViewStore((s) => { const result = s.selectedPocketId; return result; });
  const byPocketId = useDrilldownStore((s) => { const result = s.byPocketId; return result; });

  const handleApply = useCallback((newGroupBy: string[]) => {
    if (selectedPocketId !== null) {
      onDrilldownQuery?.(selectedPocketId, newGroupBy);
    }
  }, [onDrilldownQuery, selectedPocketId]);

  if (selectedPocketId === null) {
    return (
      <div style={{ 'color': '#555', 'fontSize': '12px', 'padding': '12px' }}>
        Select a pocket on the map or from the pockets list to drill down.
      </div>
    );
  }

  const payload = byPocketId.get(selectedPocketId);

  if (payload === undefined) {
    return (
      <div style={{ 'color': '#555', 'fontSize': '12px', 'padding': '12px' }}>
        Loading drilldown…
      </div>
    );
  }

  const { counters, groupRoot } = payload;

  return (
    <div style={{ 'display': 'flex', 'flexDirection': 'column', 'height': '100%' }}>
      {/* Counters bar */}
      <div
        style={{
          'borderBottom': '1px solid #1a1a1a',
          'color': '#666',
          'display': 'flex',
          'fontSize': '10px',
          'gap': '12px',
          'padding': '6px 8px'
        }}
      >
        <span><span style={{ 'color': '#aaa' }}>{counters.clickCount.toLocaleString()}</span> clicks</span>
        <span><span style={{ 'color': '#aaa' }}>{counters.leadCount.toLocaleString()}</span> leads</span>
        <span><span style={{ 'color': '#aaa' }}>{counters.approvedCount.toLocaleString()}</span> approved</span>
        <span><span style={{ 'color': '#aaa' }}>${counters.spend.toFixed(0)}</span> spend</span>
      </div>

      {/* Tree table */}
      <section
        aria-label='Drilldown tree'
        style={{ 'flex': 1, 'minHeight': 0, 'overflow': 'auto' }}
      >
        {groupRoot === null ? (
          <div style={{ 'color': '#555', 'fontSize': '12px', 'padding': '12px' }}>
            No records in this pocket.
          </div>
        ) : (
          <table style={{ 'borderCollapse': 'collapse', 'width': '100%' }}>
            <thead>
              <tr style={{ 'borderBottom': '1px solid #333' }}>
                <th style={{ 'color': '#777', 'fontWeight': 400, 'padding': '6px 8px', 'textAlign': 'left' }}>
                  Group
                </th>
                <th style={{ 'color': '#777', 'fontWeight': 400, 'padding': '6px 8px', 'textAlign': 'right' }}>
                  Records
                </th>
              </tr>
            </thead>
            <tbody>
              <GroupNode depth={0} node={groupRoot} />
            </tbody>
          </table>
        )}
      </section>

      {/* GroupBy picker */}
      <GroupByPicker
        groupBy={groupBy}
        onApply={handleApply}
        onOrderChange={setGroupBy}
      />
    </div>
  );
}
