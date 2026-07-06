/**
 * HoldoutSuggester — generates holdout/retest suggestions for traffic pockets
 * whose quality signal is ambiguous.
 *
 * Evaluates each pocket against four detection conditions (borderline-tier,
 * low-confidence, uncertain-tier, small-sample) and produces one
 * RetestSuggestion per matching condition. Output is sorted by
 * expectedInformationGain descending so the highest-value experiments surface
 * first.
 *
 * @module
 */

import type { RetestSuggestion } from '../schemas/analysis/RetestSuggestion.js';

// ── Constants ──────────────────────────────────────────────────────────────────

const SCALE_FLOOR = 0.75;
const WATCH_FLOOR = 0.50;
const POISON_FLOOR = 0.30;
const TIER_BOUNDARIES = [POISON_FLOOR, WATCH_FLOOR, SCALE_FLOOR] as const;
const BORDERLINE_THRESHOLD = 0.05;
const MIN_RELIABLE_SAMPLE = 30;
const CONFIDENCE_THRESHOLD = 0.5;
const UNCERTAIN_EIG = 0.7;
const MIN_DETECTABLE_EFFECT = 0.05;
const TWO_ARM_POWER_CONSTANT = 15.68;

// ── Internal helpers ──────────────────────────────────────────────────────────

function nearestBoundaryInfo(score: number): { 'boundary': number; 'distance': number } {
  let boundary = POISON_FLOOR;
  let distance = Math.abs(score - POISON_FLOOR);
  for (const b of TIER_BOUNDARIES) {
    const d = Math.abs(score - b);
    if (d < distance) {
      distance = d;
      boundary = b;
    }
  }
  return { 'boundary': boundary, 'distance': distance };
}

function clamp01(v: number): number {
  const result = Math.min(1, Math.max(0, v));
  return result;
}

function minimumDetectableEffect(score: number | null): number {
  if (score === null) { return MIN_DETECTABLE_EFFECT; }
  const { distance } = nearestBoundaryInfo(score);
  return Math.max(MIN_DETECTABLE_EFFECT, distance);
}

function recommendedSampleSize(score: number | null, effect: number): number {
  const p = score === null ? 0.5 : clamp01(score);
  const variance = Math.max(0.01, p * (1 - p));
  const perArm = Math.ceil((TWO_ARM_POWER_CONSTANT * variance) / (effect * effect));
  return perArm * 2;
}

function estimatedPower(sampleSize: number, recommended: number): number {
  if (recommended <= 0) { return 1; }
  return clamp01(sampleSize / recommended);
}

function powerReadiness(power: number): 'directional' | 'ready' | 'underpowered' {
  if (power >= 0.8) { return 'ready'; }
  if (power >= 0.5) { return 'directional'; }
  return 'underpowered';
}

function geoTestDesign(category: RetestSuggestion.Type['suggestionCategory']): string {
  const map: Record<RetestSuggestion.Type['suggestionCategory'], string> = {
    'borderline-tier': 'Split comparable geos 50/50 and vary the candidate dimension while holding budget steady.',
    'low-confidence': 'Expand traffic into matched geos until both arms reach the recommended sample size.',
    'small-sample': 'Accumulate more traffic in this geo cluster before moving budget.',
    'uncertain-tier': 'Run a 50/50 geo holdout across traffic sources to separate real quality from source mix.'
  };
  return map[category];
}

// ── Namespace ─────────────────────────────────────────────────────────────────

export namespace HoldoutSuggester {

  /** Caller-supplied summary of a single traffic pocket. */
  export type PocketSummaryType = {
    'confidence': number | null;
    'expectedDollarImpact'?: number;
    'pocketId': string;
    'sampleSize': number;
    'tier': 'poison' | 'scale' | 'uncertain' | 'watchlist' | null;
    'trafficQuality': number | null;
  };

  /**
   * Evaluate each pocket against four detection conditions and return one
   * RetestSuggestion per matching condition, sorted by
   * expectedInformationGain descending.
   */
  export function suggest(pockets: readonly PocketSummaryType[]): RetestSuggestion.Type[] {
    const results: RetestSuggestion.Type[] = [];

    for (const pocket of pockets) {
      const { confidence, pocketId, sampleSize, tier, trafficQuality } = pocket;
      const expectedDollarImpact = pocket.expectedDollarImpact ?? 0;
      const enrich = (suggestion: RetestSuggestion.Type): RetestSuggestion.Type => {
        const moneyWeight = Math.log10(expectedDollarImpact + 1);
        const effect = minimumDetectableEffect(trafficQuality);
        const recommended = recommendedSampleSize(trafficQuality, effect);
        const power = estimatedPower(sampleSize, recommended);
        return {
          ...suggestion,
          'estimatedPower': power,
          'expectedDollarImpact': expectedDollarImpact,
          'geoTestDesign': geoTestDesign(suggestion.suggestionCategory),
          'minimumDetectableEffect': effect,
          'powerReadiness': powerReadiness(power),
          'priorityScore': suggestion.expectedInformationGain * (1 + moneyWeight),
          'recommendedSampleSize': recommended,
          'sampleShortfall': Math.max(0, recommended - sampleSize)
        };
      };

      // 1. borderline-tier — score is within 0.05 of any tier boundary
      if (trafficQuality !== null) {
        const { boundary, distance } = nearestBoundaryInfo(trafficQuality);
        if (distance < BORDERLINE_THRESHOLD) {
          results.push(enrich({
            'currentConfidence': confidence,
            'currentScore': trafficQuality,
            'currentTier': tier,
            'expectedInformationGain': clamp01(1 - distance / BORDERLINE_THRESHOLD),
            'holdoutDimension': 'creative',
            'pocketId': pocketId,
            'rationale': `Score ${trafficQuality} is within the borderline margin of the ${boundary} tier boundary. A holdout test on the top-performing creative would resolve whether the pocket qualifies for the next tier.`,
            'suggestionCategory': 'borderline-tier'
          }));
        }
      }

      // 2. low-confidence — confidence below 0.5
      if (confidence !== null && confidence < CONFIDENCE_THRESHOLD) {
        results.push(enrich({
          'currentConfidence': confidence,
          'currentScore': trafficQuality,
          'currentTier': tier,
          'expectedInformationGain': 1 - confidence,
          'holdoutDimension': 'traffic-volume',
          'pocketId': pocketId,
          'rationale': `Confidence ${confidence} is below threshold. Additional controlled traffic would tighten the estimate.`,
          'suggestionCategory': 'low-confidence'
        }));
      }

      // 3. uncertain-tier — pocket is classified as uncertain
      if (tier === 'uncertain') {
        results.push(enrich({
          'currentConfidence': confidence,
          'currentScore': trafficQuality,
          'currentTier': tier,
          'expectedInformationGain': UNCERTAIN_EIG,
          'holdoutDimension': 'traffic-split',
          'pocketId': pocketId,
          'rationale': 'Pocket is classified as uncertain due to insufficient signal. A 50/50 A/B holdout across traffic sources would disambiguate quality.',
          'suggestionCategory': 'uncertain-tier'
        }));
      }

      // 4. small-sample — fewer than 30 records
      if (sampleSize < MIN_RELIABLE_SAMPLE) {
        results.push(enrich({
          'currentConfidence': confidence,
          'currentScore': trafficQuality,
          'currentTier': tier,
          'expectedInformationGain': 1 - Math.min(1, sampleSize / MIN_RELIABLE_SAMPLE),
          'holdoutDimension': 'sample-expansion',
          'pocketId': pocketId,
          'rationale': `Sample size ${sampleSize} is below the minimum reliable threshold of 30. A retest with expanded traffic volume is needed before acting on this pocket.`,
          'suggestionCategory': 'small-sample'
        }));
      }
    }

    results.sort((a, b) => {return (b.priorityScore ?? b.expectedInformationGain) - (a.priorityScore ?? a.expectedInformationGain);});

    return results;
  }

}
