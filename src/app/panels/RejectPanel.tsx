/**
 * RejectPanel — read-only display of rejected rows from AppState.
 *
 * @module
 */

import type React from 'react';

import type { Protocol } from '../worker/protocol.js';

import { Badge } from '../ui/badge.js';
import { useAppState } from '../react/useAppState.js';

// ── RowItem ───────────────────────────────────────────────────────────────────

type RowItemPropsType = {
  'row': Protocol.RejectedRowType;
};

function RowItem({ row }: RowItemPropsType): React.JSX.Element {
  return (
    <li className='py-2 border-b border-[var(--border-subtle)]'>
      <p className='text-[12px] text-[var(--foreground)]'>
        Row #{row.rowIndex} — {row.reason}
      </p>
      <pre className='text-[10px] font-mono bg-[var(--surface-raised)] rounded p-2 mt-1 overflow-x-auto max-h-32 text-[var(--foreground-muted)]'>
        {JSON.stringify(row.raw, null, 2)}
      </pre>
      <p className='text-[10px] text-[var(--foreground-faint)] mt-0.5'>upload: {row.uploadId}</p>
    </li>
  );
}

// ── RejectPanel ───────────────────────────────────────────────────────────────

export function RejectPanel(): React.JSX.Element {
  const state = useAppState();

  return (
    <section aria-label="Rejected rows" className='p-3 h-full overflow-y-auto'>
      <h3 className='text-[13px] font-semibold text-[var(--foreground)] flex items-center gap-2 mb-2'>
        Rejected
        <Badge variant='outline' className='font-mono text-[11px]'>
          {state.rejects.length.toLocaleString()}
        </Badge>
      </h3>
      {state.rejects.length === 0 ? (
        <p className='flex items-center justify-center h-[calc(100%-2rem)] text-[var(--foreground-muted)] text-[13px]'>
          No rejected rows.
        </p>
      ) : (
        <ul>
          {state.rejects.slice(0, 50).map(row => {return (
            <RowItem key={`${row.uploadId}-${String(row.rowIndex)}`} row={row} />
          );})}
        </ul>
      )}
    </section>
  );
}
