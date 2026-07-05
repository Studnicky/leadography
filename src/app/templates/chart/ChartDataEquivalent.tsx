import React from 'react';

import { DataValueCell } from '../data/DataValueCell.js';

type ChartDataEquivalentPropsType = {
  readonly 'caption': string;
  readonly 'rows': readonly Record<string, number | string | null | undefined>[];
};

export function ChartDataEquivalent({ caption, rows }: ChartDataEquivalentPropsType): React.JSX.Element {
  const columns = Object.keys(rows[0] ?? {});
  return (
    <div className='layout-horizontal-scroll-shell'>
      <table className='w-full min-w-max text-xs'>
        <caption className='sr-only'>{caption}</caption>
        <thead>
          <tr>
            {columns.map((column) => {
              return <th key={column} scope='col' className='px-2 py-1 text-left font-semibold text-[var(--foreground-muted)]'>{column}</th>;
            })}
          </tr>
        </thead>
        <tbody>
          {rows.map((row, index) => {
            return (
              <tr key={String(index)} className='border-t border-[var(--border-subtle)]'>
                {columns.map((column) => {
                  return (
                    <td key={column} className='px-2 py-1'>
                      <DataValueCell value={row[column]} />
                    </td>
                  );
                })}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
