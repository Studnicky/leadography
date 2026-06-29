/**
 * SchemaMappingPanel — shows pending schema mapping proposals and lets the
 * operator confirm or adjust the column-to-predicate mapping before the
 * pipeline proceeds.
 *
 * @module
 */

import { useState } from 'react';

import type { SchemaMappingProposalType } from '../machine/AppState.js';

import { LeadographyIris } from '../../ontology/LeadographyIris.js';
import { useAppState } from '../react/useAppState.js';
import { useDispatch } from '../react/useDispatch.js';

// ── Constants ─────────────────────────────────────────────────────────────────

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
    <div>
      <p>File: {proposal.fileName}</p>
      {proposal.fingerprintGuess !== null && (
        <p>Best vendor match: {proposal.fingerprintGuess}</p>
      )}
      <table>
        <thead>
          <tr>
            <th>Source Column</th>
            <th>Proposed Predicate</th>
            <th>Confidence</th>
          </tr>
        </thead>
        <tbody>
          {proposal.columns.map(col => {return (
            <tr key={col.column}>
              <td>{col.column}</td>
              <td>
                <select
                  value={mapping[col.column] ?? ''}
                  onChange={e => { handleChange(col.column, e.target.value); }}
                >
                  <option value=''>— skip —</option>
                  {PREDICATE_OPTIONS.map(opt => {return (
                    <option key={opt} value={opt}>{opt}</option>
                  );})}
                </select>
              </td>
              <td>
                {col.confidence !== null ? `${(col.confidence * 100).toFixed(0)}%` : '—'}
              </td>
            </tr>
          );})}
        </tbody>
      </table>
      <button type='button' onClick={handleConfirm}>
        Confirm Mapping
      </button>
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
    <section aria-label='Schema Mapping'>
      <h3>Map Columns to Predicates</h3>
      {Array.from(state.pendingSchemaMapping.values()).map(proposal => {return (
        <ProposalForm key={proposal.uploadId} proposal={proposal} />
      );})}
    </section>
  );
}
