/**
 * scoreBandTier — classify a normalized score [0, 1] into a Leadography tier.
 *
 * Four tiers (highest to lowest):
 *   scale     — high-confidence lead, ready to scale outreach
 *   watchlist — promising but needs monitoring
 *   uncertain — insufficient signal; hold
 *   poison    — disqualified; do not engage
 *
 * Ported and extended from shortslop scoreBandTier (3-band) to Leadography's
 * 4-tier model. The classification logic is identical in structure; the tier
 * names and threshold interface are Leadography-specific.
 *
 * Pure function — no side effects, no external I/O. Throws ValidationError on
 * invalid thresholds.
 */

import { ValidationError } from '@studnicky/errors';

// ─────────────────────────────────────────────────────────────────────────────
// File-local types (structural shapes; not exported at module level)
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Thresholds that partition [0, 1] into the four lead tiers.
 *
 * Must satisfy: 0 ≤ poisonFloor ≤ watchFloor ≤ scaleFloor ≤ 1
 */
type LeadTierThresholdsType = {
  /** Minimum score before a lead is classified as poison. */
  readonly 'poisonFloor': number
  /** Minimum score to qualify as scale-ready. */
  readonly 'scaleFloor': number
  /** Minimum score to qualify for the watchlist. */
  readonly 'watchFloor': number
};

/** The four Leadography scoring tiers, from highest to lowest. */
type LeadTierType = 'poison' | 'scale' | 'uncertain' | 'watchlist';

// ─────────────────────────────────────────────────────────────────────────────
// scoreBandTier
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Classify a normalized score into a Leadography lead tier.
 *
 * Classification rules (score in [0, 1]):
 *   score ≥ scaleFloor               → 'scale'
 *   watchFloor ≤ score < scaleFloor  → 'watchlist'
 *   poisonFloor ≤ score < watchFloor → 'uncertain'
 *   score < poisonFloor              → 'poison'
 *
 * Throws `ValidationError` if thresholds violate:
 *   0 ≤ poisonFloor ≤ watchFloor ≤ scaleFloor ≤ 1
 *
 * @param score      - normalized score in [0, 1]
 * @param thresholds - tier floor values
 * @returns the lead tier for this score
 */
export function scoreBandTier(score: number, thresholds: LeadTierThresholdsType): LeadTierType {
  const { poisonFloor, scaleFloor, watchFloor } = thresholds;

  if (
    poisonFloor < 0
    || scaleFloor > 1
    || poisonFloor > watchFloor
    || watchFloor > scaleFloor
  ) {
    throw ValidationError.create({
      'message': `Invalid thresholds: must satisfy 0 ≤ poisonFloor (${String(poisonFloor)}) ≤ watchFloor (${String(watchFloor)}) ≤ scaleFloor (${String(scaleFloor)}) ≤ 1`,
      'path': 'scoreBandTier.thresholds'
    });
  }

  if (score >= scaleFloor) {
    return 'scale';
  }
  if (score >= watchFloor) {
    return 'watchlist';
  }
  if (score >= poisonFloor) {
    return 'uncertain';
  }
  return 'poison';
}
