/**
 * SourceConfirmPanel — lists pending source detections; lets the user confirm
 * or override the detected vendor model before the pipeline proceeds. The
 * single source of truth for "which vendor is currently selected for this
 * upload" — SchemaMappingPanel reads the same lifted selection (passed down
 * from LeftPanel) instead of holding its own parallel guess.
 *
 * @module
 */

import type { SourceDetectionType } from '../machine/SourceDetectionType.js';

import { useAppSelector } from '../react/useAppSelector.js';
import { useDispatch } from '../react/useDispatch.js';
import { Button } from '../ui/button.js';
import { Select } from '../ui/Select.js';
import { SelectContent } from '../ui/SelectContent.js';
import { SelectItem } from '../ui/SelectItem.js';
import { SelectTrigger } from '../ui/SelectTrigger.js';
import { SelectValue } from '../ui/SelectValue.js';
import { VendorVocabulary } from './VendorVocabulary.js';

// ── Sub-component ─────────────────────────────────────────────────────────────

type DetectionRowProps = {
  'detection': SourceDetectionType;
  'onSelectionChange': (uploadId: string, model: string) => void;
  'selectedModel': string;
};

function DetectionRow({ detection, onSelectionChange, selectedModel }: DetectionRowProps): React.JSX.Element {
  const dispatch = useDispatch();

  const label = `${detection.fileName} — ${VendorVocabulary.label(selectedModel)} (${detection.recordType}) · ${(detection.confidence * 100).toFixed(0)}%`;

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
          <Select value={selectedModel} onValueChange={(v) => { onSelectionChange(detection.uploadId, v); }}>
            <SelectTrigger size="sm" className="flex-1 text-[11px]">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {VendorVocabulary.SLUGS.map(opt => {return (
                <SelectItem key={opt} value={opt}>{VendorVocabulary.label(opt)}</SelectItem>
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

type SourceConfirmPanelProps = {
  'onSelectionChange': (uploadId: string, model: string) => void;
  'selections': Readonly<Record<string, string>>;
};

export function SourceConfirmPanel({ onSelectionChange, selections }: SourceConfirmPanelProps): React.JSX.Element | null {
  const pendingSourceConfirm = useAppSelector((s) => { const result = s.pendingSourceConfirm; return result; });

  if (pendingSourceConfirm.size === 0) {
    return null;
  }

  return (
    <section aria-label='Source Confirmation' className="border-b border-[var(--border-subtle)] px-3 py-2.5">
      <ul className="space-y-2 p-0">
        {Array.from(pendingSourceConfirm.values()).map(detection => {
          const initialModel =
            detection.detectedModel === 'unknown' || detection.detectedModel === 'ambiguous'
              ? 'unknown'
              : detection.detectedModel;
          const selectedModel = selections[detection.uploadId] ?? initialModel;
          return (
            <DetectionRow
              key={detection.uploadId}
              detection={detection}
              selectedModel={selectedModel}
              onSelectionChange={onSelectionChange}
            />
          );
        })}
      </ul>
    </section>
  );
}
