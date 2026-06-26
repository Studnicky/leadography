/**
 * RejectPanel (S3) — rejected-rows inspector.
 *
 * @module
 */

import type { Protocol } from '../worker/protocol.js';

import { useRejectStore } from '../stores/rejectStore.js';

type RejectPanelPropsType = {
  'onRemapRequest'?: (uploadId: string) => void;
};

type RowItemPropsType = {
  'row': Protocol.RejectedRowType;
};

function RowItem({ row }: RowItemPropsType): React.JSX.Element {
  return (
    <li
      style={{
        'background': 'rgba(220,50,50,0.06)',
        'border': '1px solid #3a1a1a',
        'borderRadius': '4px',
        'marginBottom': '6px',
        'padding': '8px'
      }}
    >
      <div style={{ 'color': '#f88', 'fontSize': '11px', 'marginBottom': '4px' }}>
        Row #{row.rowIndex} — {row.reason}
      </div>
      <pre
        style={{
          'color': '#888',
          'fontSize': '10px',
          'margin': 0,
          'maxHeight': '80px',
          'overflow': 'auto',
          'whiteSpace': 'pre-wrap',
          'wordBreak': 'break-all'
        }}
      >
        {JSON.stringify(row.raw, null, 2)}
      </pre>
      <div style={{ 'color': '#555', 'fontSize': '10px', 'marginTop': '4px' }}>
        upload: {row.uploadId}
      </div>
    </li>
  );
}

export function RejectPanel({ onRemapRequest }: RejectPanelPropsType): React.JSX.Element {
  const rows = useRejectStore((s) => { const result = s.rows;
    return result; });
  const totalCount = useRejectStore((s) => { const result = s.totalCount;
    return result; });

  return (
    <section aria-label='Rejected rows' style={{ 'display': 'flex', 'flexDirection': 'column', 'height': '100%', 'padding': '12px' }}>
      <div style={{ 'alignItems': 'center', 'display': 'flex', 'justifyContent': 'space-between', 'marginBottom': '8px' }}>
        <h3 style={{ 'color': '#ccc', 'fontSize': '12px', 'margin': 0, 'textTransform': 'uppercase' }}>
          Rejected
        </h3>
        <span style={{ 'color': '#f88', 'fontSize': '12px' }}>{totalCount.toLocaleString()}</span>
      </div>

      {rows.length === 0 ? (
        <p style={{ 'color': '#555', 'fontSize': '12px', 'margin': 0 }}>No rejected rows.</p>
      ) : (
        <>
          <ul style={{ 'flex': 1, 'listStyle': 'none', 'margin': 0, 'overflow': 'auto', 'padding': 0 }}>
            {rows.slice(0, 50).map((row) => {
              return <RowItem key={`${row.uploadId}-${String(row.rowIndex)}`} row={row} />;
            })}
          </ul>
          {onRemapRequest !== undefined && (
            <button
              style={{
                'background': 'transparent',
                'border': '1px solid #444',
                'borderRadius': '4px',
                'color': '#ccc',
                'cursor': 'pointer',
                'fontSize': '12px',
                'marginTop': '8px',
                'padding': '6px 12px'
              }}
              type='button'
              onClick={() => {
                const firstRow = rows[0];
                if (firstRow !== undefined) {
                  onRemapRequest(firstRow.uploadId);
                }
              }}
            >
              Fix mapping &amp; re-run
            </button>
          )}
        </>
      )}
    </section>
  );
}
