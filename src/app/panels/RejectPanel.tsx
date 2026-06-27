/**
 * RejectPanel — read-only display of rejected rows from AppState.
 *
 * @module
 */

import type React from 'react';

import type { Protocol } from '../worker/protocol.js';

import { useAppState } from '../react/useAppState.js';

// ── RowItem ───────────────────────────────────────────────────────────────────

type RowItemPropsType = {
  'row': Protocol.RejectedRowType;
};

function RowItem({ row }: RowItemPropsType): React.JSX.Element {
  return (
    <li>
      <p>Row #{row.rowIndex} — {row.reason}</p>
      <pre>{JSON.stringify(row.raw, null, 2)}</pre>
      <p>upload: {row.uploadId}</p>
    </li>
  );
}

// ── RejectPanel ───────────────────────────────────────────────────────────────

export function RejectPanel(): React.JSX.Element {
  const state = useAppState();

  return (
    <section aria-label="Rejected rows">
      <h3>Rejected ({state.rejects.length.toLocaleString()})</h3>
      {state.rejects.length === 0 ? (
        <p>No rejected rows.</p>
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
