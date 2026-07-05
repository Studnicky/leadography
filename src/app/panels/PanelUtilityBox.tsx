/**
 * PanelUtilityBox — shared bordered/surface chrome for the left utility
 * aside of bottom-drawer panels.
 *
 * @module
 */
import type React from 'react';

type PanelUtilityBoxPropsType = {
  readonly 'action'?: React.ReactNode;
  readonly 'children': React.ReactNode;
  readonly 'title': React.ReactNode;
};

export function PanelUtilityBox({ action, children, title }: PanelUtilityBoxPropsType): React.JSX.Element {
  return (
    <div className='rounded border border-[var(--border-subtle)] bg-[var(--surface-raised)] p-2'>
      <div className='flex items-center justify-between mb-1.5'>
        <h3 className='type-section'>{title}</h3>
        {action}
      </div>
      {children}
    </div>
  );
}
