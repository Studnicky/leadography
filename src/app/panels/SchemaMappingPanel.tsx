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
import { useAppState } from '../react/useAppState.js';
import { useDispatch } from '../react/useDispatch.js';
import { Button } from '../ui/button.js';
import { Humanize } from '../vocab/Humanize.js';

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
};

function ProposalForm({ proposal }: ProposalFormProps): React.JSX.Element {
  const dispatch = useDispatch();

  const initial: Record<string, string> = {};
  for (const col of proposal.columns) {
    initial[col.column] = col.predicateIRI ?? '';
  }
  const [mapping, setMapping] = useState<Record<string, string>>(initial);

  function handleChange(column: string, predicateIRI: string): void {
    setMapping(prev => {
      const next = { ...prev };
      next[column] = predicateIRI;
      return next;
    });
  }

  function handleConfirm(): void {
    const confirmed: Record<string, string> = {};
    for (const [col, iri] of Object.entries(mapping)) {
      if (iri !== '') {
        confirmed[col] = iri;
      }
    }
    dispatch({ 'mapping': confirmed, 'type': 'CONFIRM_MAPPING', 'uploadId': proposal.uploadId });
  }

  return (
    <div className="bg-[var(--surface-raised)] rounded p-2 mb-2 space-y-2">
      <p className="text-[11px] text-[var(--foreground)]">
        <span className="text-[var(--foreground-muted)]">File:</span> {proposal.fileName}
      </p>
      {proposal.fingerprintGuess !== null && (
        <p className="text-[11px] text-[var(--foreground-muted)]">
          Best vendor match: <span className="text-[var(--foreground)]">{proposal.fingerprintGuess}</span>
        </p>
      )}
      <table className="w-full text-[11px] border-collapse">
        <thead>
          <tr>
            <th className="text-left text-[var(--foreground-muted)] font-medium pb-1 pr-2">Column</th>
            <th className="text-left text-[var(--foreground-muted)] font-medium pb-1 pr-2">Maps to</th>
            <th className="text-left text-[var(--foreground-muted)] font-medium pb-1">Confidence</th>
          </tr>
        </thead>
        <tbody>
          {proposal.columns.map(col => {return (
            <tr key={col.column} className="border-t border-[var(--border-subtle)]">
              <td className="py-1 pr-2 text-[var(--foreground)] font-mono align-middle">{col.column}</td>
              <td className="py-1 pr-2 align-middle">
                <select
                  className="w-full h-7 rounded border border-input bg-transparent px-2 text-[11px] text-[var(--foreground)] focus:outline-none focus:border-ring"
                  value={mapping[col.column] ?? ''}
                  onChange={e => { handleChange(col.column, e.target.value); }}
                >
                  <option value=''>— skip —</option>
                  {PREDICATE_OPTIONS.map(opt => {return (
                    <option key={opt} title={opt} value={opt}>{_predicateLabel(opt)}</option>
                  );})}
                </select>
                {mapping[col.column] !== '' ? (
                  <div className="text-[9px] text-[var(--foreground-faint)] font-mono mt-0.5 truncate">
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
      <Button type='button' size="sm" className="w-full" onClick={handleConfirm}>
        Confirm Mapping
      </Button>
    </div>
  );
}

// ── Panel ─────────────────────────────────────────────────────────────────────

export function SchemaMappingPanel(): React.JSX.Element | null {
  const state = useAppState();

  if (state.pendingSchemaMapping.size === 0) {
    return null;
  }

  return (
    <section aria-label='Schema Mapping' className="border-b border-[var(--border-subtle)] px-3 py-2.5">
      <h3 className="text-[10px] font-semibold uppercase tracking-[0.1em] text-[var(--foreground-muted)] mb-2">Map Columns to Predicates</h3>
      {Array.from(state.pendingSchemaMapping.values()).map(proposal => {return (
        <ProposalForm key={proposal.uploadId} proposal={proposal} />
      );})}
    </section>
  );
}
