/**
 * EvidencePayloadMapper — maps a worker EvidencePayloadType to the narrative
 * EvidencePayload.Type consumed by NarrativeComposer.
 *
 * Maps the worker's string tier to the numeric 1–4 tier used by the
 * NarrativeComposer, extracts the seven audience signals from the evidence
 * inputs record (defaulting missing signals to 0.5 and recording them as data
 * gaps), and passes confidence and sample size through directly.
 *
 * @module
 */

import type { Protocol } from '../app/worker/protocol.js';
import type { EvidencePayload } from './EvidencePayload.js';

// ── Signal keys the NarrativeComposer expects ────────────────────────────────

const SIGNAL_KEYS: readonly (keyof EvidencePayload.Type['signals'])[] = [
  'companyDiversity',
  'engagementDepth',
  'geographicSpread',
  'industryFocus',
  'occupationDiversity',
  'seniorityConcentration',
  'tenureVariance'
] as const;

// ── Neutral signal value used when a key is absent from inputs ───────────────

const SIGNAL_DEFAULT = 0.5;

// ── Tier string → numeric mapping ────────────────────────────────────────────

const TIER_MAP: Record<Protocol.LeadTierType, 1 | 2 | 3 | 4> = {
  'poison': 1,
  'scale': 4,
  'uncertain': 2,
  'watchlist': 3
};

// ── EvidencePayloadMapper ────────────────────────────────────────────────────

/**
 * Maps a `Protocol.EvidencePayloadType` (worker output) to the
 * `EvidencePayload.Type` shape consumed by `NarrativeComposer`.
 *
 * The mapping is lossless for the fields shared between the two types
 * (confidence, sampleSize). The string tier is converted to a numeric tier.
 * Audience signals not present in `inputs` are defaulted to 0.5 and added to
 * `dataGaps` so the NarrativeComposer knows which signals are absent.
 */
export class EvidencePayloadMapper {

  map(worker: Protocol.EvidencePayloadType): EvidencePayload.Type {
    const tier = TIER_MAP[worker.tier];
    const dataGaps: string[] = [];

    const signalValues: Record<string, number> = {};
    for (const key of SIGNAL_KEYS) {
      const raw = (worker.inputs)[key];
      if (typeof raw === 'number' && isFinite(raw) && raw >= 0 && raw <= 1) {
        signalValues[key] = raw;
      } else {
        signalValues[key] = SIGNAL_DEFAULT;
        dataGaps.push(key);
      }
    }

    return {
      'confidence': worker.confidence,
      'dataGaps': dataGaps,
      'sampleSize': worker.sampleSize,
      'signals': signalValues as EvidencePayload.Type['signals'],
      'tier': tier
    };
  }

}
