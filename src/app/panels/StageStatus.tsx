/**
 * StageStatus — per-stage textual loader/spinner for the ingest pipeline.
 *
 * Renders the current stage phase and progress counts. The map is usable as
 * soon as load:complete arrives (aggregate:delta drives it); reify and embed
 * continue in the background and are shown here while in progress.
 *
 * No CSS beyond inline functional sizing. No callback props.
 *
 * @module
 */

import type React from 'react';

import type { StageContextType } from '../machine/StageContextType.js';
import type { StageProgressType } from '../machine/StageProgressType.js';

import { shallowEqual } from '../react/shallowEqual.js';
import { useAppSelector } from '../react/useAppSelector.js';
import { TermHint } from '../vocab/TermHint.js';

// ── Progress ──────────────────────────────────────────────────────────────────

class Progress {
  static format(progress: StageProgressType): string {
    if (progress === null) {
      return '';
    }
    const processed = progress.processed.toLocaleString();
    if (progress.total !== undefined && progress.total > 0) {
      return `${processed} / ${progress.total.toLocaleString()}`;
    }
    return processed;
  }
}

// ── PhaseRow ──────────────────────────────────────────────────────────────────

type PhaseRowPropsType = {
  'label': React.ReactNode;
  'phase': StageContextType['phase'];
  'progress': StageProgressType;
  'unit': string;
  'visibleIn': StageContextType['phase'][];
};

function PhaseRow({ label, phase, progress, unit, visibleIn }: PhaseRowPropsType): React.JSX.Element | null {
  if (!visibleIn.includes(phase)) {
    return null;
  }
  const counts = Progress.format(progress);
  return (
    <p className="font-mono text-[11px] text-[var(--foreground)] py-0.5">
      <strong className="font-semibold">{label}</strong>{counts !== '' ? ` — ${counts} ${unit}` : '…'}
    </p>
  );
}

// ── StageStatus ───────────────────────────────────────────────────────────────

export function StageStatus(): React.JSX.Element | null {
  const { recordCount, stage } = useAppSelector(
    (s) => {return { 'recordCount': s.recordCount, 'stage': s.stage };},
    shallowEqual
  );
  const { embedProgress, loadProgress, phase, reifyProgress } = stage;

  if (phase === 'idle') {
    return null;
  }

  return (
    <section aria-label="Pipeline status" className="border-b border-[var(--border-subtle)] px-3 py-2.5">
      <h4 className="text-[10px] font-semibold uppercase tracking-[0.1em] text-[var(--foreground-muted)] mb-2">Pipeline</h4>

      <PhaseRow
        label="Loading"
        phase={phase}
        progress={loadProgress}
        unit="rows"
        visibleIn={['loading']}
      />

      {(phase === 'reifying' || phase === 'embedding' || phase === 'ready') && (
        <p className="text-[12px] text-[var(--foreground)] py-0.5">Map ready — {recordCount.toLocaleString()} records</p>
      )}

      <PhaseRow
        label={<TermHint term="reify">Building graph</TermHint>}
        phase={phase}
        progress={reifyProgress}
        unit="batches"
        visibleIn={['reifying', 'embedding']}
      />

      <PhaseRow
        label="Embedding"
        phase={phase}
        progress={embedProgress}
        unit="vectors"
        visibleIn={['embedding']}
      />

      {phase === 'ready' && <p className="text-[12px] text-[var(--foreground)] py-0.5">Index ready — ask and insights enabled</p>}

      {/* The 'error' phase is terminal for this ingest (INGEST_ERROR); records already loaded stay interactive. */}
      {phase === 'error' && (
        <p className="text-[12px] text-[var(--severity-high)] py-0.5">
          Ingest failed — see the notification for details.{recordCount > 0 ? ` ${recordCount.toLocaleString()} records loaded before the failure remain available.` : ''}
        </p>
      )}
    </section>
  );
}
