/**
 * TrafficPocketScore — JSON-schema for the derived quality metrics of a
 * traffic pocket.
 *
 * Mirrors `GeoSegmentMetrics.MetricsType` — the per-bucket derived metrics
 * computed from `CountersType` after each fold cycle. Fields are null when the
 * denominator is zero or when insufficient data is available to compute a
 * signal. Used by the map, pocket list, and evidence panels to surface
 * per-pocket quality detail to the media buyer.
 *
 * @module
 */

import { Ajv } from 'ajv';

import type { FromSchema } from '../FromSchema.js';

// ── Module-level AJV instance (one compile per module) ───────────────────────

const _ajv = new Ajv({ 'allErrors': true, 'strict': false });

// ── Namespace ────────────────────────────────────────────────────────────────

export namespace TrafficPocketScore {

  // Private tuple — source of truth for the Tier enum; drives FromSchema inference.
  const _TIER = ['poison', 'scale', 'uncertain', 'watchlist'] as const;

  /** Named enum for the four traffic-quality tier bands. */
  export const Tier = Object.freeze(
    Object.fromEntries(_TIER.map((v) => {return [v, v];})) as { readonly [K in typeof _TIER[number]]: K }
  );
  export type TierType = typeof _TIER[number];

  export const Schema = {
    '$id': 'urn:leadography:analysis:traffic-pocket-score',
    'additionalProperties': false,
    'description': 'Derived quality metrics for a single traffic pocket, computed from the raw fold counters after each ingest cycle. These metrics translate raw event counts into actionable media-buying signals: approval rate, CPL, margin, revenue per lead, and the seven-signal composite score. All fields are null until at least one fold cycle has produced enough data to compute them.',
    'properties': {
      'approvedLeadRate': {
        'description': 'Fraction of lead records that received a downstream approval postback — approved leads ÷ total leads. Null when leadCount is zero. The primary conversion-quality signal: high values indicate the source is delivering purchasers rather than tire-kickers.',
        'maximum': 1,
        'minimum': 0,
        'type': ['number', 'null']
      },
      'confidence': {
        'description': 'Statistical confidence in the quality assessment for this pocket, in [0, 1]. Derived from the sample size and the completeness of signal coverage. Low confidence means the score is provisional — a small number of records or missing signal data. Do not act on pockets with confidence below your operational threshold.',
        'maximum': 1,
        'minimum': 0,
        'type': ['number', 'null']
      },
      'cpl': {
        'description': 'Cost per lead: ad spend ÷ lead count. Null when leadCount is zero or no spend data is available. Compare against your target CPL to assess source efficiency; combine with approvedLeadRate to compute cost-per-approved-lead.',
        'minimum': 0,
        'type': ['number', 'null']
      },
      'margin': {
        'description': 'Estimated margin for this pocket: revenue minus payout. Positive values indicate the pocket is profitable; negative values indicate payout exceeds revenue. Always computed when revenue and payout counters have been accumulated, even if zero.',
        'type': ['number', 'null']
      },
      'revenuePerLead': {
        'description': 'Average revenue generated per lead record: total revenue ÷ lead count. Null when leadCount is zero. Combine with CPL to determine pocket-level profitability before scaling.',
        'minimum': 0,
        'type': ['number', 'null']
      },
      'signals': {
        'anyOf': [
          {
            'additionalProperties': false,
            'properties': {
              'cadence': {
                'description': 'Click-cadence stability score [0, 1]: 1 = steady, human-like delivery; 0 = fully bursty or bot-like. Computed from the coefficient of variation of the rolling click-delta series. Low values suggest automated or incentivised traffic.',
                'maximum': 1,
                'minimum': 0,
                'type': ['number', 'null']
              },
              'contamination': {
                'description': 'Contamination penalty [0, 1]: combined fraction of rejected records, duplicate leads, and Kalman-detected click spikes. High values indicate fraud or data quality problems that reduce the reliability of the source.',
                'maximum': 1,
                'minimum': 0,
                'type': ['number', 'null']
              },
              'delayedValue': {
                'description': 'Delayed-value penalty [0, 1]: approval-latency penalty relative to the 7-day reference window for this pocket. Sources with fast approvals score near 0 (low penalty); slow approvers score near 1 (high penalty). Signals poor match quality or slow advertiser review.',
                'maximum': 1,
                'minimum': 0,
                'type': ['number', 'null']
              },
              'monetization': {
                'description': 'Monetization signal [0, 1]: ROAS (revenue ÷ spend) or CPL-stability score depending on available data. High values indicate the source converts ad spend into revenue efficiently. Null when neither spend nor revenue data is available.',
                'maximum': 1,
                'minimum': 0,
                'type': ['number', 'null']
              },
              'platformTruth': {
                'description': 'Platform-truth signal [0, 1]: agreement between platform-reported conversions and actual postback count. Low values flag platforms that over- or under-report conversions, making their own attribution unreliable for budget optimisation.',
                'maximum': 1,
                'minimum': 0,
                'type': ['number', 'null']
              },
              'suppression': {
                'description': 'Suppression penalty [0, 1]: unsubscribe rate plus complaint rate for leads from this source. High values signal downstream engagement problems — the leads are deliverable but unresponsive or hostile, increasing long-term list-health risk.',
                'maximum': 1,
                'minimum': 0,
                'type': ['number', 'null']
              },
              'validity': {
                'description': 'Validity signal [0, 1]: product of valid-contact-rate (email or phone passes validation) and approved-lead-rate. High values mean contacts are both deliverable and converting. Null when no lead data is available.',
                'maximum': 1,
                'minimum': 0,
                'type': ['number', 'null']
              }
            },
            'required': ['cadence', 'contamination', 'delayedValue', 'monetization', 'platformTruth', 'suppression', 'validity'],
            'type': 'object'
          },
          { 'type': 'null' }
        ],
        'description': 'Per-signal breakdown of the seven quality dimensions that feed the composite traffic-quality score. Each value is in [0, 1]; null means insufficient data to compute that specific signal for this pocket. Null for the entire signals object until the first scoring cycle completes.'
      },
      'tier': {
        'description': 'Four-tier traffic-quality band derived from the composite score and the configured threshold floors. "scale" = high-quality, increase spend; "watchlist" = borderline, monitor closely; "uncertain" = insufficient signal, hold budget; "poison" = fraudulent or low-quality, cut immediately. Null until the first scoring cycle.',
        'enum': [..._TIER, null]
      },
      'trafficQuality': {
        'description': 'Weighted composite traffic-quality score in [0, 1], computed from the seven named signals. Positive signals (validity, monetization, platformTruth, cadence) contribute to the base; penalty signals (contamination, suppression, delayedValue) are subtracted. Higher is better. Null until the first scoring cycle.',
        'maximum': 1,
        'minimum': 0,
        'type': ['number', 'null']
      }
    },
    'required': [
      'approvedLeadRate',
      'confidence',
      'cpl',
      'margin',
      'revenuePerLead',
      'signals',
      'tier',
      'trafficQuality'
    ],
    'title': 'Traffic Pocket Score',
    'type': 'object'
  } as const;

  export type Type = FromSchema<typeof Schema>;

  const _validateFn = _ajv.compile(Schema);

  /** Type-guard — returns true when `value` is a valid `TrafficPocketScore.Type`. */
  export function validate(value: unknown): value is Type {
    const result = _validateFn(value);
    return result;
  }

}
