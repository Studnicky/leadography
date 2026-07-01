/**
 * RejectPanel — read-only display of rejected rows from AppState.
 *
 * Groups rejects by reason category with counts, shows a "Showing N of M"
 * cap indicator, and renders a readable field summary per reject entry
 * instead of dumping raw row JSON.
 *
 * @module
 */

import type React from 'react';

import { Fragment } from 'react';

import type { Protocol } from '../worker/protocol.js';

import { useAppState } from '../react/useAppState.js';
import { Badge } from '../ui/badge.js';
import { Humanize } from '../vocab/Humanize.js';

const MAX_ROWS = 50;

/**
 * Raw-row keys surfaced in the per-reject readable summary.
 * Ordered by diagnostic relevance.
 */
const SUMMARY_KEYS: readonly string[] = [
  'recordType',
  'source',
  'country',
  'geo',
  'platform',
  'publisherId',
  'offerId',
  'device'
];

// ── helpers ───────────────────────────────────────────────────────────────────

type ReasonGroupType = {
  'count': number;
  'label': string;
};

/**
 * Extract a short category label from a reason string.
 * Reasons take the form "category: detail …" — the category is taken as
 * everything before the first colon when the colon falls within 60 chars.
 * Long reasons without a colon are truncated at 60 chars.
 */
function reasonCategory(reason: string): string {
  const colonIdx = reason.indexOf(':');
  if (colonIdx > 0 && colonIdx < 60) {
    return reason.slice(0, colonIdx).trim();
  }
  if (reason.length > 60) {
    return `${reason.slice(0, 57).trimEnd()}…`;
  }
  return reason;
}

function groupByReason(rows: readonly Protocol.RejectedRowType[]): ReasonGroupType[] {
  const counts = new Map<string, number>();
  for (const row of rows) {
    const label = reasonCategory(row.reason);
    counts.set(label, (counts.get(label) ?? 0) + 1);
  }
  return Array.from(counts.entries())
    .map(([label, count]) => { return { 'count': count, 'label': label }; })
    .sort((a, b) => { return b.count - a.count; });
}

type SummaryFieldType = {
  'key': string;
  'value': string;
};

function pickSummaryFields(raw: Record<string, unknown>): SummaryFieldType[] {
  const result = SUMMARY_KEYS.flatMap(k => {
    const v = raw[k];
    if (v === undefined || v === null || v === '') { return []; }
    return [{ 'key': k, 'value': String(v) }];
  });
  return result;
}

// ── ReasonSummary ─────────────────────────────────────────────────────────────

type ReasonSummaryPropsType = {
  'groups': ReasonGroupType[];
  'total': number;
};

function ReasonSummary({ groups, total }: ReasonSummaryPropsType): React.JSX.Element {
  return (
    <div className='mb-3 rounded border border-[var(--border-subtle)] bg-[var(--surface-raised)] p-2'>
      <p className='text-[11px] font-semibold text-[var(--foreground-muted)] uppercase tracking-wide mb-1.5'>
        By reason — {total.toLocaleString()} total
      </p>
      <ul className='space-y-0.5'>
        {groups.map(g => {
          return (
            <li key={g.label} className='flex items-center justify-between gap-2'>
              <span className='text-[12px] text-[var(--foreground)] min-w-0 truncate'>{g.label}</span>
              <Badge variant='outline' className='font-mono text-[10px] shrink-0'>
                {g.count.toLocaleString()}
              </Badge>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

// ── RejectEntry ───────────────────────────────────────────────────────────────

type RejectEntryPropsType = {
  'row': Protocol.RejectedRowType;
};

function RejectEntry({ row }: RejectEntryPropsType): React.JSX.Element {
  const fields = pickSummaryFields(row.raw);
  return (
    <li className='py-2 border-b border-[var(--border-subtle)]'>
      <div className='flex items-start justify-between gap-2 mb-0.5'>
        <p className='text-[12px] font-medium text-[var(--foreground)]'>
          Row #{row.rowIndex}
        </p>
        <p className='text-[10px] text-[var(--foreground-faint)] font-mono shrink-0'>{row.uploadId}</p>
      </div>
      <p className='text-[11px] text-[var(--foreground-muted)] mb-1'>{row.reason}</p>
      {fields.length > 0 && (
        <dl className='grid grid-cols-[auto_1fr] gap-x-3 gap-y-0.5'>
          {fields.map(f => {
            return (
              <Fragment key={f.key}>
                <dt className='text-[10px] text-[var(--foreground-faint)]'>
                  {Humanize.label(f.key)}
                </dt>
                <dd className='text-[10px] text-[var(--foreground-muted)] font-mono truncate'>
                  {f.value}
                </dd>
              </Fragment>
            );
          })}
        </dl>
      )}
    </li>
  );
}

// ── RejectPanel ───────────────────────────────────────────────────────────────

export function RejectPanel(): React.JSX.Element {
  const state = useAppState();
  const total = state.rejects.length;
  const shown = Math.min(total, MAX_ROWS);
  const groups = groupByReason(state.rejects);

  return (
    <section aria-label='Rejected rows' className='p-3 h-full overflow-y-auto'>
      <h3 className='text-[13px] font-semibold text-[var(--foreground)] flex items-center gap-2 mb-2'>
        Rejected
        <Badge variant='outline' className='font-mono text-[11px]'>
          {total.toLocaleString()}
        </Badge>
      </h3>
      {total === 0 ? (
        <p className='flex items-center justify-center h-[calc(100%-2rem)] text-[var(--foreground-muted)] text-[13px]'>
          No rejected rows.
        </p>
      ) : (
        <>
          <ReasonSummary groups={groups} total={total} />
          {shown < total && (
            <p className='text-[11px] text-[var(--foreground-muted)] mb-2'>
              Showing {shown.toLocaleString()} of {total.toLocaleString()}
            </p>
          )}
          <ul>
            {state.rejects.slice(0, MAX_ROWS).map(row => {
              return (
                <RejectEntry key={`${row.uploadId}-${String(row.rowIndex)}`} row={row} />
              );
            })}
          </ul>
        </>
      )}
    </section>
  );
}
