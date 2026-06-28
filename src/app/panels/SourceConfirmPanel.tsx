/**
 * SourceConfirmPanel — lists pending source detections; lets the user confirm
 * or override the detected vendor model before the pipeline proceeds.
 *
 * @module
 */

import { useState } from 'react';

import type { SourceDetectionType } from '../machine/AppState.js';

import { useAppState } from '../react/useAppState.js';
import { useDispatch } from '../react/useDispatch.js';

// ── Constants ─────────────────────────────────────────────────────────────────

const VENDOR_OPTIONS = [
  'unknown',
  'cake',
  'everflow',
  'google',
  'highlevel',
  'hubspot',
  'klaviyo',
  'mailchimp',
  'meta',
  'redtrack',
  'taboola',
  'tiktok',
  'tune'
] as const;

// ── Sub-component ─────────────────────────────────────────────────────────────

type DetectionRowProps = {
  'detection': SourceDetectionType;
};

function DetectionRow({ detection }: DetectionRowProps): React.JSX.Element {
  const dispatch = useDispatch();
  const initialModel =
    detection.detectedModel === 'unknown' || detection.detectedModel === 'ambiguous'
      ? 'unknown'
      : detection.detectedModel;
  const [selectedModel, setSelectedModel] = useState(initialModel);

  const label = `${detection.fileName} — ${detection.detectedModel} (${detection.recordType}) · ${(detection.confidence * 100).toFixed(0)}%`;

  if (detection.autoProceeded) {
    return <li>{label}</li>;
  }

  return (
    <li>
      <span>{label}</span>
      <select
        value={selectedModel}
        onChange={e => { setSelectedModel(e.target.value); }}
      >
        {VENDOR_OPTIONS.map(opt => {return (
          <option key={opt} value={opt}>{opt}</option>
        );})}
      </select>
      <button
        type='button'
        onClick={() => {
          dispatch({ 'model': selectedModel, 'type': 'CONFIRM_SOURCE', 'uploadId': detection.uploadId });
        }}
      >
        Confirm
      </button>
    </li>
  );
}

// ── Panel ─────────────────────────────────────────────────────────────────────

export function SourceConfirmPanel(): React.JSX.Element | null {
  const state = useAppState();

  if (state.pendingSourceConfirm.size === 0) {
    return null;
  }

  return (
    <section aria-label='Source Confirmation'>
      <h3>Confirm Source</h3>
      <ul>
        {Array.from(state.pendingSourceConfirm.values()).map(detection => {return (
          <DetectionRow key={detection.uploadId} detection={detection} />
        );})}
      </ul>
    </section>
  );
}
