/**
 * SchemaMappingPanel — shows pending schema mapping proposals and lets the
 * operator confirm or adjust the column-to-predicate mapping before the
 * pipeline proceeds.
 *
 * @module
 */

import { useState } from 'react';

import type { SchemaMappingProposalType } from '../machine/SchemaMappingProposalType.js';

import { LeadographyIris } from '../../ontology/LeadographyIris.js';
import { useAppSelector } from '../react/useAppSelector.js';
import { useDispatch } from '../react/useDispatch.js';
import { Button } from '../ui/button.js';
import { Select } from '../ui/Select.js';
import { SelectContent } from '../ui/SelectContent.js';
import { SelectItem } from '../ui/SelectItem.js';
import { SelectTrigger } from '../ui/SelectTrigger.js';
import { SelectValue } from '../ui/SelectValue.js';
import { Humanize } from '../vocab/Humanize.js';
import { MappingSkipCheck } from './MappingSkipCheck.js';
import { VendorVocabulary } from './VendorVocabulary.js';

// ── Constants ─────────────────────────────────────────────────────────────────

/** Overrides for predicate segments whose raw field name is not a camelCase word. */
const PREDICATE_NAME_OVERRIDES: Readonly<Record<string, string>> = {
  'fbclid': 'Facebook Click ID',
  'gclid': 'Google Click ID'
};

const PREDICATE_OPTIONS: string[] = [
  LeadographyIris.recordTypePred,
  LeadographyIris.platformPred,
  LeadographyIris.occurredAtPred,
  LeadographyIris.campaignIdPred,
  LeadographyIris.clickIdPred,
  LeadographyIris.spendPred,
  LeadographyIris.revenuePred,
  LeadographyIris.payoutPred,
  LeadographyIris.statusPred,
  LeadographyIris.countryPred,
  LeadographyIris.regionPred,
  LeadographyIris.devicePred,
  LeadographyIris.latitudePred,
  LeadographyIris.longitudePred,
  LeadographyIris.emailPred,
  LeadographyIris.phonePred,
  LeadographyIris.offerIdPred,
  LeadographyIris.affiliateIdPred,
  LeadographyIris.leadIdPred,
  LeadographyIris.accountIdPred,
  LeadographyIris.adIdPred,
  LeadographyIris.adsetIdPred,
  LeadographyIris.gclidPred,
  LeadographyIris.fbclidPred
];

/** Sentinel value for the "skip this column" option — Radix Select forbids an empty-string item value. */
const SKIP_VALUE = '__skip__';

/** Derive a human-readable label for a predicate IRI's final `:`-segment. */
function _predicateLabel(iri: string): string {
  const segments = iri.split(':');
  const segment = segments[segments.length - 1] ?? iri;
  const override = PREDICATE_NAME_OVERRIDES[segment];
  if (override !== undefined) { return override; }
  return Humanize.label(segment);
}

// ── Sub-component ─────────────────────────────────────────────────────────────

type ProposalFormProps = {
  'proposal': SchemaMappingProposalType;
  'disabled': boolean;
  /** The vendor currently selected in SourceConfirmPanel for this upload, if any — that panel is the single source of truth; this falls back to the induction pass's own guess only when no live selection exists. */
  'vendorSelection': string | undefined;
};

function ProposalForm({ disabled, proposal, vendorSelection }: ProposalFormProps): React.JSX.Element {
  const dispatch = useDispatch();

  const initial: Record<string, string> = {};
  for (const col of proposal.columns) {
    initial[col.column] = col.predicateIRI ?? SKIP_VALUE;
  }
  const [mapping, setMapping] = useState<Record<string, string>>(initial);

  const allSkipped = MappingSkipCheck.allSkipped(
    proposal.columns.map(col => { const result = col.column;
      return result; }),
    mapping,
    SKIP_VALUE
  );

  const bestVendorMatch = vendorSelection ?? proposal.fingerprintGuess;

  function handleChange(column: string, predicateIRI: string): void {
    setMapping(prev => {
      const next = { ...prev };
      next[column] = predicateIRI;
      return next;
    });
  }

  function handleConfirm(): void {
    if (allSkipped) { return; }
    const confirmed: Record<string, string> = {};
    for (const [col, iri] of Object.entries(mapping)) {
      if (iri !== SKIP_VALUE) {
        confirmed[col] = iri;
      }
    }
    dispatch({ 'mapping': confirmed, 'type': 'CONFIRM_MAPPING', 'uploadId': proposal.uploadId });
  }

  function handleRemove(): void {
    dispatch({ 'fileName': proposal.fileName, 'type': 'REJECT_MAPPING', 'uploadId': proposal.uploadId });
  }

  return (
    <div className="bg-[var(--surface-raised)] rounded p-2 mb-2 space-y-2">
      <p className="text-[11px] text-[var(--foreground)]">
        <span className="text-[var(--foreground-muted)]">File:</span> {proposal.fileName}
      </p>
      {bestVendorMatch !== null && (
        <p className="type-label">
          Best vendor match: <span className="text-[var(--foreground)]">{VendorVocabulary.label(bestVendorMatch)}</span>
        </p>
      )}
      <div className='layout-horizontal-scroll-shell'>
        <table className="w-full min-w-[20rem] text-[11px] border-collapse">
          <thead>
            <tr>
              <th className="text-left type-section pb-1 pr-2">Column</th>
              <th className="text-left type-section pb-1 pr-2">Maps to</th>
              <th className="text-left type-section pb-1">Confidence</th>
            </tr>
          </thead>
          <tbody>
            {proposal.columns.map(col => {return (
              <tr key={col.column} className="border-t border-[var(--border-subtle)]">
                <td className="py-1 pr-2 align-middle type-value">{col.column}</td>
                <td className="py-1 pr-2 align-middle min-w-0">
                  <Select
                    value={mapping[col.column] ?? SKIP_VALUE}
                    disabled={disabled}
                    onValueChange={v => { handleChange(col.column, v); }}
                  >
                    <SelectTrigger size="sm" className="w-full min-w-32 text-[11px]">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value={SKIP_VALUE}>— skip —</SelectItem>
                      {PREDICATE_OPTIONS.map(opt => {return (
                        <SelectItem key={opt} title={opt} value={opt}>{_predicateLabel(opt)}</SelectItem>
                      );})}
                    </SelectContent>
                  </Select>
                  {mapping[col.column] !== SKIP_VALUE ? (
                    <div className="type-hint font-mono mt-0.5 min-w-0 break-words">
                      {mapping[col.column]}
                    </div>
                  ) : null}
                </td>
                <td className="py-1 text-[var(--foreground-muted)] font-mono align-middle">
                  {col.confidence !== null ? `${(col.confidence * 100).toFixed(0)}%` : '—'}
                </td>
              </tr>
            );})}
          </tbody>
        </table>
      </div>
      {allSkipped && (
        <div role='alert' className="px-2 py-1.5 rounded bg-[var(--severity-high)]/15 text-[var(--severity-high)] text-[11px] space-y-1.5">
          <p>Every column is set to Skip — map at least one column, or remove the file.</p>
          <Button type='button' size='sm' variant='outline' disabled={disabled} onClick={handleRemove}>
            Remove file
          </Button>
        </div>
      )}
      <Button type='button' size="sm" className="w-full" disabled={disabled || allSkipped} onClick={handleConfirm}>
        Confirm Mapping
      </Button>
    </div>
  );
}

// ── Panel ─────────────────────────────────────────────────────────────────────

type SchemaMappingPanelProps = {
  'disabled': boolean;
  /** Vendor selections lifted from SourceConfirmPanel, keyed by uploadId — the single source of truth for "best vendor match" when a source-confirm row is live for the same upload. */
  'vendorSelections': Readonly<Record<string, string>>;
};

export function SchemaMappingPanel({ disabled, vendorSelections }: SchemaMappingPanelProps): React.JSX.Element | null {
  const pendingSchemaMapping = useAppSelector((s) => { const result = s.pendingSchemaMapping; return result; });

  if (pendingSchemaMapping.size === 0) {
    return null;
  }

  return (
    <section aria-label='Schema Mapping' className="border-b border-[var(--border-subtle)] px-3 py-2.5">
      {Array.from(pendingSchemaMapping.values()).map(proposal => {return (
        <ProposalForm key={proposal.uploadId} disabled={disabled} proposal={proposal} vendorSelection={vendorSelections[proposal.uploadId]} />
      );})}
    </section>
  );
}
