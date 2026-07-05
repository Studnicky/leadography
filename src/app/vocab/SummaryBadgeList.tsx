/**
 * SummaryBadgeList — vocabulary-driven label/count badge row list used by
 * the Pockets and Anomalies bottom panels' utility summaries; built on
 * PanelUtilityBox.
 *
 * @module
 */
import React from 'react';

import type { SummaryBadgeItemType } from './SummaryBadgeItemType.js';

import { PanelUtilityBox } from '../panels/PanelUtilityBox.js';
import { TaxonomyBadge } from '../templates/vocab/TaxonomyBadge.js';
import { Button } from '../ui/button.js';

type SummaryBadgeListPropsType = {
  readonly 'activeKey'?: string | null;
  readonly 'items': readonly SummaryBadgeItemType[];
  readonly 'onSelect'?: (key: string) => void;
  readonly 'title': React.ReactNode;
};

export function SummaryBadgeList({ activeKey, items, onSelect, title }: SummaryBadgeListPropsType): React.JSX.Element {
  const visibleItems = items.filter(item => { return item.count > 0; });
  const clearAction = onSelect !== undefined && activeKey !== null && activeKey !== undefined ? (
    <Button type='button' variant='link' onClick={() => { onSelect(activeKey); }} className='h-auto p-0 text-[10px]'>
      Clear filter
    </Button>
  ) : undefined;

  return (
    <PanelUtilityBox title={title} action={clearAction}>
      <ul className='space-y-0.5'>
        {visibleItems.map(item => {
          const isActive = activeKey === item.key;
          const row = (
            <>
              <span className='type-label'>{item.label}</span>
              <TaxonomyBadge className={item.badgeClassName} label={item.count} selected={isActive} />
            </>
          );
          return (
            <li key={item.key} className='flex flex-col items-start gap-0.5'>
              {onSelect !== undefined ? (
                <Button
                  type='button'
                  variant='ghost'
                  onClick={() => { onSelect(item.key); }}
                  aria-pressed={isActive}
                  className={[
                    'w-full h-auto justify-between gap-2 rounded px-1 py-0.5 text-left font-normal',
                    isActive ? 'bg-[var(--primary)]/15 hover:bg-[var(--primary)]/15' : 'hover:bg-[var(--border-subtle)]'
                  ].join(' ')}
                >
                  {row}
                </Button>
              ) : (
                <div className='w-full flex items-center justify-between gap-2 px-1 py-0.5'>{row}</div>
              )}
              {item.hint !== undefined && <span className='type-hint leading-tight px-1'>{item.hint}</span>}
            </li>
          );
        })}
      </ul>
    </PanelUtilityBox>
  );
}
