/**
 * AnomalySchema — JSON-schema for a statistical deviation detected across a
 * pocket population.
 *
 * An `Anomaly` describes a single pocket whose observed metric value is
 * statistically extreme relative to the current session's pocket population.
 * The detection method is z-score over the cohort: each signal and the
 * composite quality score are compared against the population mean and standard
 * deviation; pockets exceeding the configured sigma threshold are flagged.
 *
 * The `category` field is the domain-informative discriminator:
 *   - `'signal-outlier'`   — one of the seven quality signals deviates sharply
 *                            from the cohort (contamination spike, cadence drop, etc.)
 *   - `'composite-outlier'` — the composite traffic-quality score is a population
 *                             outlier, indicating unusual overall pocket behaviour.
 *
 * The `metric` field names the specific dimension that triggered the anomaly,
 * enabling the consumer to route signal-outlier and composite-outlier records
 * through different handling paths without inspecting the `zScore` direction.
 *
 * @module
 */

import { Ajv } from 'ajv';

import type { FromSchema } from '../schemas/FromSchema.js';

// ── Module-level AJV instance (one compile per module) ───────────────────────

const _ajv = new Ajv({ 'allErrors': true, 'strict': false });

// ── Namespace ────────────────────────────────────────────────────────────────

export namespace Anomaly {

  export const Schema = {
    '$id': 'urn:leadography:alerts:anomaly',
    'additionalProperties': false,
    'description': 'A statistical deviation detected in a single traffic pocket relative to the current session\'s pocket population. Produced by the AnomalyDetector using z-score analysis over the seven quality signals and the composite traffic-quality score. Each anomaly names the specific deviating metric, the direction and magnitude of the deviation, and a human-readable reason string suitable for an in-app toast notification.',
    'properties': {
      'category': {
        'description': 'Domain-informative discriminator for the anomaly type. "signal-outlier" means one of the seven quality signals (cadence, contamination, delayedValue, monetization, platformTruth, suppression, or validity) deviates sharply from the population distribution for that signal. "composite-outlier" means the weighted composite traffic-quality score is a population outlier — the pocket\'s overall quality assessment is unusually high or low relative to all other pockets in the session.',
        'enum': ['signal-outlier', 'composite-outlier']
      },
      'metric': {
        'description': 'The specific metric dimension that triggered this anomaly. One of the seven quality signal names for "signal-outlier" anomalies, or "trafficQuality" for "composite-outlier" anomalies. Use to group, filter, and route anomaly alerts by domain area.',
        'enum': [
          'cadence',
          'contamination',
          'delayedValue',
          'monetization',
          'platformTruth',
          'suppression',
          'validity',
          'trafficQuality'
        ]
      },
      'observedValue': {
        'description': 'The observed value of the deviating metric for this pocket at detection time. For quality signals this is in [0, 1]; for the composite trafficQuality score this is also in [0, 1]. Compare against populationMean and populationStdDev to understand the magnitude of the deviation.',
        'type': 'number'
      },
      'pocketId': {
        'description': 'Stable identifier of the traffic pocket that triggered this anomaly. Matches the pocketId used in TrafficSegment and Recommendation records so the alert can be correlated with the pocket\'s full evidence context.',
        'minLength': 1,
        'type': 'string'
      },
      'populationMean': {
        'description': 'Arithmetic mean of the metric across all pockets in the session that had a non-null value for this metric at detection time. Used together with populationStdDev to reproduce the z-score and verify the anomaly threshold externally.',
        'type': 'number'
      },
      'populationStdDev': {
        'description': 'Sample standard deviation (Bessel-corrected, n−1) of the metric across the population. A low standard deviation means the population is tightly clustered and even small absolute deviations produce large z-scores; a high standard deviation means the population is spread and only large absolute deviations qualify.',
        'minimum': 0,
        'type': 'number'
      },
      'reason': {
        'description': 'Human-readable explanation of why this pocket was flagged: names the metric, the observed value, the signed z-score, the direction of deviation, and the population statistics. Formatted for direct display in an in-app toast notification.',
        'minLength': 1,
        'type': 'string'
      },
      'severity': {
        'description': 'Alert severity derived from the absolute z-score magnitude. "medium" = |z| ≥ 2.5 (default threshold); "high" = |z| ≥ 3.0; "critical" = |z| ≥ 3.5. Higher severity signals should be routed to on-call or escalation channels. The z-score itself is available in the zScore field for custom thresholding.',
        'enum': ['critical', 'high', 'medium']
      },
      'zScore': {
        'description': 'Signed z-score: (observedValue − populationMean) / populationStdDev. Positive values indicate the pocket is above the cohort mean for this metric; negative values indicate it is below. For penalty signals (contamination, suppression, delayedValue) a positive z-score is the more concerning direction; for positive signals (validity, monetization, platformTruth, cadence) a negative z-score is the more concerning direction.',
        'type': 'number'
      }
    },
    'required': [
      'category',
      'metric',
      'observedValue',
      'pocketId',
      'populationMean',
      'populationStdDev',
      'reason',
      'severity',
      'zScore'
    ],
    'title': 'Anomaly',
    'type': 'object'
  } as const;

  export type Type = FromSchema<typeof Schema>;

  const _validateFn = _ajv.compile(Schema);

  /** Type-guard — returns true when `value` is a valid `Anomaly.Type`. */
  export function validate(value: unknown): value is Type {
    const result = _validateFn(value);
    return result;
  }

}
