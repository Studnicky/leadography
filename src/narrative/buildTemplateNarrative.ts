/**
 * buildTemplateNarrative — deterministic, LLM-free narrative from evidence.
 *
 * Produces a coherent paragraph from the EvidencePayload without any
 * LLM call. Used as the fallback inside NarrativeComposer when the LLM
 * is unavailable, times out, or returns malformed output.
 *
 * @module
 */

import type { EvidencePayload } from './EvidencePayload.js';

// ── Tier label map ────────────────────────────────────────────────────────────

const TIER_LABELS: Record<1 | 2 | 3 | 4, string> = {
  '1': 'emerging',
  '2': 'developing',
  '3': 'established',
  '4': 'saturated'
};

// ── Private helpers ───────────────────────────────────────────────────────────

function signalSummary(signals: EvidencePayload.Type['signals']): string {
  const entries = Object.entries(signals);
  entries.sort((a, b) => { return (b[1] ?? 0) - (a[1] ?? 0); });

  const top1 = entries[0];
  const top2 = entries[1];
  const bottom = entries[entries.length - 1];

  if (top1 === undefined || top2 === undefined || bottom === undefined) {
    return '';
  }

  return ` The two strongest signals are ${top1[0]} (${top1[1].toFixed(2)}) and ${top2[0]} (${top2[1].toFixed(2)}); the weakest is ${bottom[0]} (${bottom[1].toFixed(2)}).`;
}

// ── Public export ─────────────────────────────────────────────────────────────

/**
 * Build a deterministic narrative paragraph from the supplied evidence.
 *
 * Pure function — no I/O, no randomness, no LLM. Safe to call in tests and
 * as a fallback path when the LLM is unavailable.
 */
export function buildTemplateNarrative(evidence: EvidencePayload.Type): string {
  const { confidence, dataGaps, sampleSize, signals, tier } = evidence;

  const tierLabel = TIER_LABELS[tier];
  const confidencePct = (confidence * 100).toFixed(0);

  const gapNote =
    dataGaps.length > 0
      ? ` Note: ${dataGaps.length} signal(s) are incomplete (${dataGaps.join(', ')}), which may limit assessment accuracy.`
      : '';

  const sigNote = signalSummary(signals);

  return `This pocket is classified as ${tierLabel} (tier ${tier}) with ${confidencePct}% confidence based on ${sampleSize} samples.${sigNote}${gapNote}`;
}
