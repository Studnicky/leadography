/**
 * DrilldownPanel — drilldown tree explorer for the selected pocket.
 *
 * @module
 */

import React, { useState } from 'react';

import type { GroupNodeValueType } from '../../drilldown/types/index.js';
import type { Protocol } from '../worker/protocol.js';

import {
  isAlphabeticRange,
  isCidrRange,
  isDateRange,
  isOutlierMarker,
  isRange,
  isSemverRange,
  isSequentialRange
} from '../../drilldown/typeguards/index.js';
import { useAppState } from '../react/useAppState.js';
import { useDispatch } from '../react/useDispatch.js';

const DEFAULT_GROUP_BY = ['platform', 'campaignId', 'offerId', 'device'];

class GroupLabel {
  static format(richValue: GroupNodeValueType | null | undefined): null | string {
    if (richValue === null || richValue === undefined) {
      return null;
    }
    if (typeof richValue === 'string') {
      return richValue;
    }
    if (isOutlierMarker(richValue)) {
      return '(other)';
    }
    if (isDateRange(richValue)) {
      return `${richValue.after} … ${richValue.before}`;
    }
    if (isCidrRange(richValue)) {
      return richValue.cidr;
    }
    if (isSemverRange(richValue)) {
      return richValue.semver;
    }
    if (isSequentialRange(richValue)) {
      const paddedMin = String(richValue.min).padStart(richValue.padding, '0');
      const paddedMax = String(richValue.max).padStart(richValue.padding, '0');
      return `${richValue.prefix}${paddedMin} – ${richValue.prefix}${paddedMax}`;
    }
    if (isRange(richValue)) {
      return `${richValue.min} – ${richValue.max}`;
    }
    if (isAlphabeticRange(richValue)) {
      return `${richValue.start} – ${richValue.end}`;
    }
    return JSON.stringify(richValue);
  }
}

function GroupByPicker(): React.JSX.Element {
  const state = useAppState();
  const dispatch = useDispatch();
  const groupBy = state.groupBy.length > 0 ? state.groupBy : DEFAULT_GROUP_BY;
  const pocketId = state.drilldownPocketId ?? state.selectedPocketId;

  const move = (index: number, direction: -1 | 1) => {
    const next = [...groupBy];
    const targetIndex = index + direction;
    if (targetIndex < 0 || targetIndex >= next.length) {return;}
    const a = next[index];
    const b = next[targetIndex];
    if (a === undefined || b === undefined) {return;}
    next[index] = b;
    next[targetIndex] = a;
    dispatch({ 'groupBy': next, 'type': 'SET_GROUP_BY' });
  };

  return (
    <div>
      <p>Group order</p>
      {groupBy.map((prop, i) => {return (
        <div key={prop}>
          <span>{prop}</span>
          <button type="button" disabled={i === 0} onClick={() => { const result = move(i, -1); return result; }}>▲</button>
          <button type="button" disabled={i === groupBy.length - 1} onClick={() => { const result = move(i, 1); return result; }}>▼</button>
        </div>
      );})}
      <button
        type="button"
        disabled={pocketId === null}
        onClick={() => {
          if (pocketId !== null) {
            dispatch({ 'drilldownConfig': { 'maxDepth': groupBy.length, 'propertyPriority': groupBy }, 'pocketId': pocketId, 'queryId': `dd-${Date.now()}`, 'type': 'RUN_DRILLDOWN' });
          }
        }}
      >
        Re-group
      </button>
    </div>
  );
}

type GroupNodePropsType = {
  'depth': number;
  'node': Protocol.DrilldownGroupNodeType;
};

function GroupNode({ depth, node }: GroupNodePropsType): React.JSX.Element {
  const [expanded, setExpanded] = useState(depth === 0);
  const hasChildren = node.grouped !== null && node.grouped.length > 0;
  const richLabel = GroupLabel.format(node.richValue);
  const label = richLabel ?? node.value ?? node.property ?? '(root)';

  if (depth === 0 && node.property === null) {
    return (
      <>
        {node.grouped?.map((child, i) => {return (
          <GroupNode key={`${child.property ?? ''}-${child.value ?? ''}-${String(i)}`} depth={1} node={child} />
        );})}
      </>
    );
  }

  return (
    <>
      <tr onClick={() => { if (hasChildren) {setExpanded(p => {return !p;});} }}>
        <td>
          {hasChildren && <span>{expanded ? '▾' : '▸'}</span>}
          <span>{node.property ?? ''}</span>
          {label}
        </td>
        <td>{node.recordCount.toLocaleString()}</td>
      </tr>
      {expanded && node.grouped?.map((child, i) => {return (
        <GroupNode
          key={`${child.property ?? ''}-${child.value ?? ''}-${String(i)}`}
          depth={depth + 1}
          node={child}
        />
      );})}
    </>
  );
}

export function DrilldownPanel(): React.JSX.Element {
  const state = useAppState();
  const dispatch = useDispatch();
  const { drilldownPocketId, drilldownTree, selectedPocketId } = state;

  if (selectedPocketId === null) {
    return <p>Select a pocket to drill down.</p>;
  }

  if (drilldownPocketId !== selectedPocketId) {
    return <p>Loading drilldown…</p>;
  }

  return (
    <div>
      <button type="button" onClick={() => { dispatch({ 'type': 'CLOSE_DRILLDOWN' }); }}>
        Close drilldown scope
      </button>
      <section aria-label="Drilldown tree">
        {drilldownTree === null ? (
          <p>No records in this pocket.</p>
        ) : (
          <table>
            <thead><tr><th>Group</th><th>Records</th></tr></thead>
            <tbody><GroupNode depth={0} node={drilldownTree} /></tbody>
          </table>
        )}
      </section>
      <GroupByPicker />
    </div>
  );
}
