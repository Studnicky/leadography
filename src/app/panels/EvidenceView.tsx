/**
 * EvidenceView — renders the evidence load state from machine state.
 *
 * @module
 */

import React from 'react';

import { useAppState } from '../react/useAppState.js';

export function EvidenceView(): React.JSX.Element {
  const state = useAppState();
  const ev = state.evidence;

  if (ev.status === 'idle') {return <></>;}

  return (
    <section aria-label="Evidence">
      <h4>Evidence</h4>
      {ev.status === 'loading' && <p>Loading…</p>}
      {ev.status === 'error' && <p>Error: {ev.message}</p>}
      {ev.status === 'loaded' && (
        <dl>
          <dt>Tier</dt><dd>{ev.evidence.tier}</dd>
          <dt>Confidence</dt><dd>{(ev.evidence.confidence * 100).toFixed(0)}%</dd>
          <dt>Sample</dt><dd>{ev.evidence.sampleSize.toLocaleString()} records</dd>
          <dt>Threshold</dt><dd>{ev.evidence.thresholdCrossed}</dd>
        </dl>
      )}
    </section>
  );
}
