/**
 * SourceConfirmPanel — lists pending source detections; lets the user confirm
 * or override the detected vendor model before the pipeline proceeds.
 *
 * @module
 */

import { useState } from 'react';

import type { SourceDetectionType } from '../machine/SourceDetectionType.js';

import { useAppState } from '../react/useAppState.js';
import { useDispatch } from '../react/useDispatch.js';
import { Button } from '../ui/button.js';
import { Select } from '../ui/Select.js';
import { SelectContent } from '../ui/SelectContent.js';
import { SelectItem } from '../ui/SelectItem.js';
import { SelectTrigger } from '../ui/SelectTrigger.js';
import { SelectValue } from '../ui/SelectValue.js';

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
    return (
      <li className="text-[12px] text-[var(--foreground-muted)] py-0.5 list-none">
        {label}
      </li>
    );
  }

  return (
    <li className="list-none">
      <div className="bg-[var(--surface-raised)] rounded p-2 space-y-2">
        <p className="text-[11px] text-[var(--foreground)] leading-snug">{label}</p>
        <div className="flex items-center gap-2">
          <Select value={selectedModel} onValueChange={setSelectedModel}>
            <SelectTrigger size="sm" className="flex-1 text-[11px]">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {VENDOR_OPTIONS.map(opt => {return (
                <SelectItem key={opt} value={opt}>{opt}</SelectItem>
              );})}
            </SelectContent>
          </Select>
          <Button
            type='button'
            size="sm"
            onClick={() => {
              dispatch({ 'model': selectedModel, 'type': 'CONFIRM_SOURCE', 'uploadId': detection.uploadId });
            }}
          >
            Confirm
          </Button>
        </div>
      </div>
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
    <section aria-label='Source Confirmation' className="border-b border-[var(--border-subtle)] px-3 py-2.5">
      <h3 className="text-[10px] font-semibold uppercase tracking-[0.1em] text-[var(--foreground-muted)] mb-2">Confirm Source</h3>
      <ul className="space-y-2 p-0">
        {Array.from(state.pendingSourceConfirm.values()).map(detection => {return (
          <DetectionRow key={detection.uploadId} detection={detection} />
        );})}
      </ul>
    </section>
  );
}
