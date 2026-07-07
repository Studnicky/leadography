/**
 * LeftPanel — the data-in rail: upload, demo data, drilldown controls, and
 * the clear-data footer. Tuning (scoring/performance/quality settings that
 * re-evaluate data already ingested, including the retained-records cap)
 * lives in the bottom drawer's Tuning tab instead; this rail stays focused on
 * getting data in and shaping the active drilldown scope.
 *
 * @module
 */

import { useState } from 'react';

import { useDispatch } from '../react/useDispatch.js';
import { Button } from '../ui/button.js';
import { ScrollArea } from '../ui/ScrollArea.js';
import { AccordionSection } from './AccordionSection.js';
import { DemoDataPanel } from './DemoDataPanel.js';
import { DrilldownConfigPanel, DrilldownControlsPanel, DrilldownFiltersPanel, DrilldownReadoutPanel } from './DrilldownControlsPanel.js';
import { SchemaMappingPanel } from './SchemaMappingPanel.js';
import { SourceConfirmPanel } from './SourceConfirmPanel.js';
import { UploadPanel } from './UploadPanel.js';

// ── Component ─────────────────────────────────────────────────────────────────

type LeftPanelPropsType = {
  readonly 'disabled'?: boolean;
};

export function LeftPanel({ disabled = false }: LeftPanelPropsType): React.JSX.Element {
  const dispatch = useDispatch();
  const [pendingClear, setPendingClear] = useState(false);
  // Vendor selection lifted here (F-S-12) so SourceConfirmPanel and
  // SchemaMappingPanel — siblings, not parent/child — agree on one value per
  // upload instead of holding independent guesses. SourceConfirmPanel is the
  // source of truth: it writes here on every dropdown change, not just Confirm.
  const [vendorSelections, setVendorSelections] = useState<Record<string, string>>({});

  return (
    <div className='flex min-w-0 flex-col h-full'>
      <ScrollArea className='flex-1 min-h-0 min-w-0'>

        {/* Drilldown */}
        <AccordionSection
          label='Current readout'
          defaultOpen={true}
          headingLevel='h2'
          helpContext='This card shows the active drilldown scope and the filters currently shaping the readout.'
        >
          <DrilldownReadoutPanel disabled={disabled} />
          <DrilldownFiltersPanel disabled={disabled} />
        </AccordionSection>

        <AccordionSection
          label='Active groups'
          defaultOpen={true}
          headingLevel='h2'
          helpContext='This card controls the grouping order and grouping toggles for the current data view.'
        >
          <DrilldownControlsPanel disabled={disabled} />
        </AccordionSection>

        <AccordionSection
          label='Drilldown config'
          defaultOpen={true}
          headingLevel='h2'
          helpContext='This card tunes the drilldown behavior that shapes the current data view.'
        >
          <DrilldownConfigPanel disabled={disabled} />
        </AccordionSection>

        {/* Upload */}
        <AccordionSection
          label='Bring your own export'
          defaultOpen={true}
          headingLevel='h2'
          helpContext='Upload your CSV, JSON, or NDJSON lead files here. Leadography auto-detects the source platform and schema. Confirm the detected source, then resolve any column mapping proposals before ingestion starts.'
        >
          <UploadPanel disabled={disabled} />
          <SourceConfirmPanel
            disabled={disabled}
            selections={vendorSelections}
            onSelectionChange={(uploadId, model) => {
              setVendorSelections(prev => {
                const next = { ...prev };
                next[uploadId] = model;
                return next;
              });
            }}
          />
          <SchemaMappingPanel disabled={disabled} vendorSelections={vendorSelections} />
        </AccordionSection>

        {/* Demo Data */}
        <AccordionSection
          label='Try it now'
          defaultOpen={true}
          headingLevel='h2'
          helpContext='Generate synthetic lead traffic data from real advertising platform schemas — the fastest way to see the app populated without bringing your own files. A one-click sample loads a curated dataset; the advanced knobs below (platforms, row count, gzip, target countries, geo clustering, approval rates, payout/revenue ranges, blank-fill rate) are optional. All settings are FSM-bound and can be set by Myrm.'
        >
          <DemoDataPanel disabled={disabled} />
        </AccordionSection>

      </ScrollArea>

      {/* Sticky footer — global rail action: Clear data, always visible regardless of accordion scroll */}
      <div className='border-t border-[var(--border)] px-3 py-2.5 flex-shrink-0 space-y-2 min-w-0'>
        {pendingClear ? (
          <div className='space-y-1.5'>
            <p className='type-label'>Remove all ingested records?</p>
            <div className='flex gap-2'>
              <Button type='button' variant='destructive' size='sm' className='flex-1' disabled={disabled} onClick={() => { setPendingClear(false); dispatch({ 'type': 'CLEAR' }); }}>Confirm clear</Button>
              <Button type='button' variant='outline' size='sm' className='flex-1' disabled={disabled} onClick={() => { setPendingClear(false); }}>Cancel</Button>
            </div>
          </div>
        ) : (
          <Button type='button' variant='destructive' size='sm' className='w-full' disabled={disabled} onClick={() => { setPendingClear(true); }}>Clear data</Button>
        )}
      </div>
    </div>
  );
}
