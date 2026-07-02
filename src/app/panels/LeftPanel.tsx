/**
 * LeftPanel — the data-in rail: upload, demo data, the retained-records cap,
 * and the clear-data footer. Tuning (scoring/performance/quality settings
 * that re-evaluate data already ingested) lives in the bottom drawer's
 * Tuning tab instead — this rail is only ever about getting data into the
 * system, never about analyzing it.
 *
 * @module
 */

import * as React from 'react';
import { useState } from 'react';

import { StageConfig } from '../../orchestration/StageConfig.js';
import { shallowEqual } from '../react/shallowEqual.js';
import { useAppSelector } from '../react/useAppSelector.js';
import { useDispatch } from '../react/useDispatch.js';
import { Button } from '../ui/button.js';
import { Input } from '../ui/input.js';
import { Label } from '../ui/label.js';
import { ScrollArea } from '../ui/ScrollArea.js';
import { AccordionSection } from './AccordionSection.js';
import { DemoDataPanel } from './DemoDataPanel.js';
import { SchemaMappingPanel } from './SchemaMappingPanel.js';
import { SourceConfirmPanel } from './SourceConfirmPanel.js';
import { StageStatus } from './StageStatus.js';
import { UploadPanel } from './UploadPanel.js';

// ── Component ─────────────────────────────────────────────────────────────────

export function LeftPanel(): React.JSX.Element {
  const { cap, config, recordCount } = useAppSelector(
    (s) => {return { 'cap': s.cap, 'config': s.config, 'recordCount': s.recordCount };},
    shallowEqual
  );
  const dispatch = useDispatch();
  const [pendingClear, setPendingClear] = useState(false);
  // Vendor selection lifted here (F-S-12) so SourceConfirmPanel and
  // SchemaMappingPanel — siblings, not parent/child — agree on one value per
  // upload instead of holding independent guesses. SourceConfirmPanel is the
  // source of truth: it writes here on every dropdown change, not just Confirm.
  const [vendorSelections, setVendorSelections] = useState<Record<string, string>>({});
  // Recomputed from current performance config so the suggestion stays in sync
  // with whatever the Tuning tab's Performance group currently holds.
  const adaptiveCap = StageConfig.resolve({ 'performance': config.performance }).recordClamp;

  return (
    <div className='flex flex-col h-full'>
      <StageStatus />
      <ScrollArea className='flex-1 min-h-0'>

        {/* Upload */}
        <AccordionSection
          label='Bring your own export'
          defaultOpen={true}
          headingLevel='h2'
          helpContext='Upload your CSV, JSON, or NDJSON lead files here. Leadography auto-detects the source platform and schema. Confirm the detected source, then resolve any column mapping proposals before ingestion starts.'
        >
          <UploadPanel />
          <SourceConfirmPanel
            selections={vendorSelections}
            onSelectionChange={(uploadId, model) => {
              setVendorSelections(prev => {
                const next = { ...prev };
                next[uploadId] = model;
                return next;
              });
            }}
          />
          <SchemaMappingPanel vendorSelections={vendorSelections} />
        </AccordionSection>

        {/* Demo Data */}
        <AccordionSection
          label='Try it now'
          defaultOpen={true}
          headingLevel='h2'
          helpContext='Generate synthetic lead traffic data from real advertising platform schemas — the fastest way to see the app populated without bringing your own files. A one-click sample loads a curated dataset; the advanced knobs below (platforms, row count, gzip, target countries, geo clustering, approval rates, payout/revenue ranges, blank-fill rate) are optional. All settings are FSM-bound and can be set by Myrm.'
        >
          <DemoDataPanel />
        </AccordionSection>

        {/* Retained Records Cap */}
        <div className='px-3 py-2.5 border-b border-[var(--border-subtle)]'>
          <div className='flex items-center justify-between mb-1'>
            <Label className='text-[10px] uppercase tracking-[0.1em] text-[var(--foreground-muted)] font-semibold'>Retained records cap</Label>
            <span className='font-mono text-[11px] text-[var(--foreground)]'>{recordCount.toLocaleString()} retained / {cap.toLocaleString()} cap</span>
          </div>
          <div className='flex items-center gap-2'>
            <input
              type='range'
              min={config.performance.recordClampMin}
              max={config.performance.recordClampMax}
              step={1_000}
              value={cap}
              aria-label='Retained records cap'
              className='w-full accent-[var(--primary)]'
              onChange={e => { dispatch({ 'cap': Number(e.target.value), 'type': 'SET_CAP' }); }}
            />
            <Input
              type='number'
              min={config.performance.recordClampMin}
              max={config.performance.recordClampMax}
              step={1_000}
              value={cap}
              className='w-24 h-7 shrink-0 text-[11px]'
              onChange={e => { dispatch({ 'cap': Number(e.target.value), 'type': 'SET_CAP' }); }}
            />
          </div>
          <p className='text-[11px] text-[var(--foreground-muted)] mt-1'>
            Sets the hard limit on records held in memory — this value governs retention. System suggestion for this machine (RAM-based): {adaptiveCap.toLocaleString()} records. The{' '}
            <Button
              type='button'
              variant='link'
              size='sm'
              className='h-auto p-0 text-[11px] align-baseline'
              onClick={() => { dispatch({ 'tab': 'tuning', 'type': 'SET_BOTTOM_TAB' }); }}
            >
              &ldquo;Retention cap&rdquo;
            </Button>
            {' '}slider in the Tuning tab&rsquo;s Performance group below sets the slider range and suggestion bounds.
          </p>
        </div>

      </ScrollArea>

      {/* Sticky footer — global rail action: Clear data, always visible regardless of accordion scroll */}
      <div className='border-t border-[var(--border)] px-3 py-2.5 flex-shrink-0 space-y-2'>
        {pendingClear ? (
          <div className='space-y-1.5'>
            <p className='text-[11px] text-[var(--foreground-muted)]'>Remove all ingested records?</p>
            <div className='flex gap-2'>
              <Button type='button' variant='destructive' size='sm' className='flex-1' onClick={() => { setPendingClear(false); dispatch({ 'type': 'CLEAR' }); }}>Confirm clear</Button>
              <Button type='button' variant='outline' size='sm' className='flex-1' onClick={() => { setPendingClear(false); }}>Cancel</Button>
            </div>
          </div>
        ) : (
          <Button type='button' variant='destructive' size='sm' className='w-full' onClick={() => { setPendingClear(true); }}>Clear data</Button>
        )}
      </div>
    </div>
  );
}
