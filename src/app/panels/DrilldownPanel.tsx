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
import { Badge } from '../ui/badge.js';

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
    <div className='mt-3 pt-3 border-t border-[var(--border-subtle)]'>
      <p className='text-[11px] font-semibold text-[var(--foreground-muted)] mb-1'>Group order</p>
      {groupBy.map((prop, i) => {return (
        <div key={prop} className='flex items-center gap-1 py-0.5'>
          <span className='text-[12px] font-mono text-[var(--foreground)] flex-1'>{prop}</span>
          <button
            type="button"
            disabled={i === 0}
            onClick={() => { const result = move(i, -1); return result; }}
            className='text-[10px] text-[var(--foreground-muted)] disabled:opacity-30 px-1'
          >▲</button>
          <button
            type="button"
            disabled={i === groupBy.length - 1}
            onClick={() => { const result = move(i, 1); return result; }}
            className='text-[10px] text-[var(--foreground-muted)] disabled:opacity-30 px-1'
          >▼</button>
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
        className='mt-2 text-[11px] px-2 py-1 rounded border border-[var(--border)] text-[var(--foreground-muted)] hover:text-[var(--foreground)] hover:border-[var(--border)] disabled:opacity-40 transition-colors'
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
      <tr
        className='hover:bg-[var(--surface-raised)] cursor-default'
        onClick={() => { if (hasChildren) {setExpanded(p => {return !p;});} }}
      >
        <td className='py-1 pr-2' style={{ 'paddingLeft': `${depth * 16}px` }}>
          <span className='inline-flex items-center gap-1'>
            {hasChildren && (
              <span className='text-[10px] text-[var(--foreground-muted)] w-3 shrink-0'>
                {expanded ? '▾' : '▸'}
              </span>
            )}
            {!hasChildren && <span className='w-3 shrink-0' />}
            <span className='text-[11px] text-[var(--foreground-muted)]'>{node.property ?? ''}</span>
            <span className='text-[12px] font-mono text-[var(--foreground)]'>{label}</span>
          </span>
        </td>
        <td className='py-1 text-right'>
          <Badge variant='outline' className='text-[10px] font-mono'>
            {node.recordCount.toLocaleString()}
          </Badge>
        </td>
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
    return (
      <div className='h-full flex items-center justify-center'>
        <p className='text-[var(--foreground-muted)] text-[13px]'>Select a pocket to drill down.</p>
      </div>
    );
  }

  if (drilldownPocketId !== selectedPocketId) {
    return (
      <div className='h-full flex items-center justify-center'>
        <p className='text-[var(--foreground-muted)] text-[13px]'>Loading drilldown…</p>
      </div>
    );
  }

  return (
    <div className='h-full overflow-y-auto p-3'>
      <div className='flex items-center justify-between mb-3'>
        <button
          type="button"
          onClick={() => { dispatch({ 'type': 'CLOSE_DRILLDOWN' }); }}
          className='text-[11px] px-2 py-1 rounded border border-[var(--border)] text-[var(--foreground-muted)] hover:text-[var(--foreground)] transition-colors'
        >
          Close drilldown scope
        </button>
      </div>
      <section aria-label="Drilldown tree">
        {drilldownTree === null ? (
          <p className='text-center text-[var(--foreground-muted)] text-[13px] py-4'>No records in this pocket.</p>
        ) : (
          <table className='w-full text-left border-collapse'>
            <thead>
              <tr className='border-b border-[var(--border-subtle)]'>
                <th className='text-[11px] font-semibold text-[var(--foreground-muted)] pb-1'>Group</th>
                <th className='text-[11px] font-semibold text-[var(--foreground-muted)] pb-1 text-right'>Records</th>
              </tr>
            </thead>
            <tbody><GroupNode depth={0} node={drilldownTree} /></tbody>
          </table>
        )}
      </section>
      <GroupByPicker />
    </div>
  );
}
