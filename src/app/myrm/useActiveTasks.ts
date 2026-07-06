/**
 * useActiveTasks — every currently-active async task across the whole app,
 * derived directly from AppState's status/pending fields, for Myrm's HUD to
 * render as a list. Multiple tasks can legitimately be in flight at once
 * (ingest running AND an insight preset AND a drilldown load) — this hook
 * generalizes the old single-most-recent-status readout into a full list,
 * one entry per active task, so the HUD can show all of them simultaneously
 * instead of one replacing another.
 *
 * @module
 */

import type { StageContextType } from '../machine/StageContextType.js';

import { shallowEqual } from '../react/shallowEqual.js';
import { useAppSelector } from '../react/useAppSelector.js';
import { ExperimentAnalysisVocab } from '../vocab/ExperimentAnalysisVocab.js';

type ActiveTaskType = { 'id': string; 'label': string };

function _progressCounts(progress: StageContextType['loadProgress']): string {
  if (progress === null) { return ''; }
  const processed = progress.processed.toLocaleString();
  if (progress.total !== undefined && progress.total > 0) { return `${processed} / ${progress.total.toLocaleString()}`; }
  return processed;
}

/** The ingest pipeline's own label, folding in its live row/batch/vector counts — the one task most other panels' own loading state is actually just a reflection of. */
function _ingestLabel(stage: StageContextType): string | null {
  if (stage.phase === 'loading') {
    const counts = _progressCounts(stage.loadProgress);
    return `Loading${counts !== '' ? ` — ${counts} rows` : '…'}`;
  }
  if (stage.phase === 'reifying') {
    const counts = _progressCounts(stage.reifyProgress);
    return `Building graph${counts !== '' ? ` — ${counts} batches` : '…'}`;
  }
  if (stage.phase === 'embedding') {
    const counts = _progressCounts(stage.embedProgress);
    return `Embedding${counts !== '' ? ` — ${counts} vectors` : '…'}`;
  }
  return null;
}

/**
 * Every active task, ingest first (the most fundamental — everything else
 * queries data ingest produced), then panel-driven queries in the order
 * their AppState fields are declared. A task absent from the list is simply
 * not running; there is no separate "none active" sentinel.
 */
export function useActiveTasks(): readonly ActiveTaskType[] {
  const state = useAppSelector(
    (s) => {return {
      'askStatus': s.askStatus,
      'drilldownStatus': s.drilldownStatus,
      'evidenceStatus': s.evidence.status,
      'experimentPending': s.experimentPending,
      'experimentStatus': s.experimentStatus,
      'insightCatalog': s.insightCatalog,
      'insightPendingPreset': s.insightPendingPreset,
      'insightStatus': s.insightStatus,
      'stage': s.stage,
      'timelineStatus': s.timelineStatus,
      'tripsPending': s.tripsPending
    };},
    shallowEqual
  );

  const tasks: ActiveTaskType[] = [];

  const ingestLabel = _ingestLabel(state.stage);
  if (ingestLabel !== null) { tasks.push({ 'id': 'ingest', 'label': ingestLabel }); }

  if (state.askStatus.status === 'loading') { tasks.push({ 'id': 'ask', 'label': 'Searching…' }); }

  if (state.insightStatus.status === 'loading') {
    const preset = state.insightCatalog.find((p) => { return p.id === state.insightPendingPreset; });
    tasks.push({ 'id': 'insight', 'label': `Running ${preset?.label ?? state.insightPendingPreset ?? 'insight'}…` });
  }

  if (state.experimentStatus.status === 'loading' && state.experimentPending !== null) {
    tasks.push({ 'id': 'experiment', 'label': `Refreshing ${ExperimentAnalysisVocab.label(state.experimentPending)}…` });
  }

  if (state.drilldownStatus.status === 'loading') { tasks.push({ 'id': 'drilldown', 'label': 'Loading drilldown tree…' }); }

  if (state.evidenceStatus === 'loading') { tasks.push({ 'id': 'evidence', 'label': 'Loading evidence…' }); }

  if (state.timelineStatus.status === 'loading') { tasks.push({ 'id': 'timeline', 'label': 'Loading timeline…' }); }

  if (state.tripsPending) { tasks.push({ 'id': 'trips', 'label': 'Loading trips…' }); }

  return tasks;
}
