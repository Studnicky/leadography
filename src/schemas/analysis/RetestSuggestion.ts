/**
 * RetestSuggestion — JSON-schema for a holdout/retest recommendation for a
 * traffic pocket.
 *
 * A RetestSuggestion is produced when a pocket's quality signal is ambiguous
 * enough that a controlled experiment would yield meaningful information gain.
 * The suggestion names the reason the pocket was flagged
 * (suggestionCategory), the dimension to hold out or vary (holdoutDimension),
 * and a heuristic estimate of how much resolving the uncertainty would
 * contribute to media-buying decisions (expectedInformationGain).
 *
 * @module
 */

import { Ajv } from 'ajv';

import type { FromSchema } from '../FromSchema.js';

// ── Module-level AJV instance (one compile per module) ───────────────────────

const _ajv = new Ajv({ 'allErrors': true, 'strict': false });

// ── Namespace ─────────────────────────────────────────────────────────────────

export namespace RetestSuggestion {

  export const Schema = {
    '$id': 'urn:leadography:experiments:retest-suggestion',
    'additionalProperties': false,
    'description': 'A holdout or retest recommendation for a traffic pocket whose quality signal is ambiguous. Produced when a pocket is near a tier boundary, has low confidence, is classified as uncertain, or has an insufficient sample size. The suggestionCategory discriminates the reason for the recommendation.',
    'properties': {
      'currentConfidence': {
        'description': 'Statistical confidence of the current quality assessment at the time the suggestion was generated. Null when no confidence score has been computed.',
        'maximum': 1,
        'minimum': 0,
        'type': ['number', 'null']
      },
      'currentScore': {
        'description': 'trafficQuality composite score at the time the suggestion was generated. Null when no scoring cycle has completed.',
        'maximum': 1,
        'minimum': 0,
        'type': ['number', 'null']
      },
      'currentTier': {
        'description': 'Tier classification of the pocket at the time the suggestion was generated. Null when insufficient data exists for tier assignment.',
        'enum': ['poison', 'scale', 'uncertain', 'watchlist', null]
      },
      'expectedInformationGain': {
        'description': 'Heuristic estimate [0, 1] of how much information would be gained by running the suggested holdout experiment. Higher values indicate the experiment would more materially resolve the current ambiguity.',
        'maximum': 1,
        'minimum': 0,
        'type': 'number'
      },
      'expectedDollarImpact': {
        'description': 'Estimated dollar value currently blocked or affected by the suggested holdout. Derived from the pocket profit-action projection when available.',
        'minimum': 0,
        'type': 'number'
      },
      'holdoutDimension': {
        'description': 'The dimension to hold out or vary in the suggested experiment (e.g. "creative", "daypart", "traffic-volume"). Guides the media buyer in structuring the holdout test.',
        'minLength': 1,
        'type': 'string'
      },
      'estimatedPower': {
        'description': 'Approximate current statistical power [0, 1] for the recommended two-arm holdout at the suggested minimum detectable effect.',
        'maximum': 1,
        'minimum': 0,
        'type': 'number'
      },
      'geoTestDesign': {
        'description': 'Human-readable experiment design recommendation for splitting or expanding traffic geographically.',
        'minLength': 1,
        'type': 'string'
      },
      'minimumDetectableEffect': {
        'description': 'Minimum absolute score/rate lift the suggested holdout is sized to detect.',
        'maximum': 1,
        'minimum': 0,
        'type': 'number'
      },
      'pocketId': {
        'description': 'Identifier of the traffic pocket being suggested for holdout or retest. Corresponds to the map key of the GeoSegmentMetrics entry (serialised dimension key).',
        'minLength': 1,
        'type': 'string'
      },
      'priorityScore': {
        'description': 'Combined information-gain and dollar-impact priority score. Higher values should appear first in holdout planning queues.',
        'minimum': 0,
        'type': 'number'
      },
      'powerReadiness': {
        'description': 'Readiness band for running the recommended holdout with the current sample size.',
        'enum': ['directional', 'ready', 'underpowered']
      },
      'rationale': {
        'description': 'Human-readable explanation of why this pocket was flagged for a holdout experiment. Describes the specific metric or condition that triggered the suggestion.',
        'minLength': 1,
        'type': 'string'
      },
      'recommendedSampleSize': {
        'description': 'Recommended total sample size across both holdout arms for approximately 80% power at 5% alpha.',
        'minimum': 0,
        'type': 'number'
      },
      'sampleShortfall': {
        'description': 'Additional total samples needed to reach the recommendedSampleSize. Zero when the current sample is sufficient.',
        'minimum': 0,
        'type': 'number'
      },
      'suggestionCategory': {
        'description': 'Domain-informative discriminator that identifies the reason for the holdout recommendation. "borderline-tier" means the score is near a tier boundary; "low-confidence" means the confidence estimate is too low to act; "uncertain-tier" means the pocket was classified as uncertain due to insufficient signal; "small-sample" means the pocket has fewer records than the minimum reliable threshold.',
        'enum': ['borderline-tier', 'low-confidence', 'small-sample', 'uncertain-tier']
      }
    },
    'required': [
      'currentConfidence',
      'currentScore',
      'currentTier',
      'expectedInformationGain',
      'holdoutDimension',
      'pocketId',
      'rationale',
      'suggestionCategory'
    ],
    'title': 'Retest Suggestion',
    'type': 'object'
  } as const;

  export type Type = FromSchema<typeof Schema>;

  const _validateFn = _ajv.compile(Schema);

  /** Type-guard — returns true when `value` is a valid `RetestSuggestion.Type`. */
  export function validate(value: unknown): value is Type {
    const result = _validateFn(value);
    return result;
  }

}
