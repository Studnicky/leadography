/**
 * ConfigEntity — canonical config schema for the Leadography pipeline.
 *
 * Single source of truth for all runtime tuning knobs. Consumers reference
 * `ConfigEntity.CONFIG_DEFAULTS` instead of embedding literals.
 *
 * NOTE: Do NOT register this schema in LeadographyRegistry.
 * The registry has `enableDefaults: false`. This schema carries defaults and
 * must be validated through its own standalone AJV instance.
 *
 * @module
 */

import { Ajv } from 'ajv';

import type { FromSchema } from '../FromSchema.js';

// ── Module-level AJV instance (not inside namespace — one compile per module) ─

const _ajv = new Ajv({ 'allErrors': true, 'strict': false });

// ── Namespace ────────────────────────────────────────────────────────────────

export namespace ConfigEntity {

  // =========================================================================
  // Schema
  // =========================================================================

  export const Schema = {
    '$id': 'urn:leadography:config',
    'additionalProperties': false,
    'description': 'Runtime tuning knobs for the Leadography ingest pipeline. All numeric bounds, weights, and thresholds live here.',
    'properties': {
      'identity': {
        'additionalProperties': false,
        'description': 'Co-reference resolution thresholds controlling when vector matches are auto-confirmed or escalated to LLM disambiguation.',
        'properties': {
          'corefAmbiguousMin': {
            'description': 'Minimum cosine similarity for a vector match to be escalated to LLM disambiguation. Raise to reduce unnecessary LLM calls; lower to catch more potential duplicates. Range [0, 1].',
            'maximum': 1,
            'minimum': 0,
            'type': 'number'
          },
          'corefAutoThreshold': {
            'description': 'Cosine similarity above which a vector match is auto-confirmed as the same record without LLM involvement. Raise for higher certainty before auto-confirming; lower to auto-confirm more matches. Range [0, 1].',
            'maximum': 1,
            'minimum': 0,
            'type': 'number'
          }
        },
        'required': ['corefAmbiguousMin', 'corefAutoThreshold'],
        'type': 'object'
      },
      'llm': {
        'additionalProperties': false,
        'description': 'LLM gate settings controlling when deterministic classification results are accepted without LLM verification.',
        'properties': {
          'llmConfidenceThreshold': {
            'description': 'Minimum confidence for a deterministic classification to pass without LLM assistance. Raise to send more records through the LLM for verification; lower to trust more deterministic results. Range [0, 1].',
            'maximum': 1,
            'minimum': 0,
            'type': 'number'
          }
        },
        'required': ['llmConfidenceThreshold'],
        'type': 'object'
      },
      'performance': {
        'additionalProperties': false,
        'description': 'Adaptive stage clamp bounds controlling batch sizing and FIFO ring capacity on the ingest pipeline.',
        'properties': {
          'batchSizeMax': {
            'description': 'Maximum rows per scatter batch, capping adaptive sizing on high-core-count machines. Raise to allow larger batches; lower to reduce peak memory. Range [1, 100000].',
            'maximum': 100000,
            'minimum': 1,
            'type': 'integer'
          },
          'batchSizeMin': {
            'description': 'Minimum rows per scatter batch, ensuring a floor on single-core machines. Range [1, 100000].',
            'maximum': 100000,
            'minimum': 1,
            'type': 'integer'
          },
          'recordClampMax': {
            'description': 'Maximum records in the SegmentFoldGather FIFO ring. Caps memory use on high-RAM machines. Raise to retain more samples; lower to save memory. Range [1000, 10000000].',
            'maximum': 10000000,
            'minimum': 1000,
            'type': 'integer'
          },
          'recordClampMin': {
            'description': 'Minimum records retained in the SegmentFoldGather FIFO ring on low-RAM machines. Range [1000, 10000000].',
            'maximum': 10000000,
            'minimum': 1000,
            'type': 'integer'
          }
        },
        'required': ['batchSizeMax', 'batchSizeMin', 'recordClampMax', 'recordClampMin'],
        'type': 'object'
      },
      'scoringWeights': {
        'additionalProperties': false,
        'description': 'Dimension weights summing to 1.0 for the composite lead-quality score.',
        'properties': {
          'device': {
            'description': 'Weight for the device dimension in the composite quality score. Mobile vs desktop vs tablet patterns affect lead quality. Range [0, 1].',
            'maximum': 1,
            'minimum': 0,
            'type': 'number'
          },
          'geo': {
            'description': 'Weight for the geographic dimension. Geographic concentration and tier-1 vs tier-3 country mix influence quality. Raise to penalise suspicious geo patterns more. Range [0, 1].',
            'maximum': 1,
            'minimum': 0,
            'type': 'number'
          },
          'offer': {
            'description': 'Weight for the offer dimension. Offer-level historical conversion rates factor here. Raise to bias the composite toward offer quality signals. Range [0, 1].',
            'maximum': 1,
            'minimum': 0,
            'type': 'number'
          },
          'page': {
            'description': 'Weight for the landing-page dimension. Page-level quality signals contribute here. Range [0, 1].',
            'maximum': 1,
            'minimum': 0,
            'type': 'number'
          },
          'source': {
            'description': 'Weight for the traffic-source dimension. Source cadence regularity, burst detection, and drift feed into this. Raise to weight source quality more. Range [0, 1].',
            'maximum': 1,
            'minimum': 0,
            'type': 'number'
          },
          'time': {
            'description': 'Weight for the temporal dimension. Time-of-day and weekday anomalies are scored here. Range [0, 1].',
            'maximum': 1,
            'minimum': 0,
            'type': 'number'
          }
        },
        'required': ['device', 'geo', 'offer', 'page', 'source', 'time'],
        'type': 'object'
      },
      'sourceEval': {
        'additionalProperties': false,
        'description': 'Source evaluation tuning: observation window, bucket width, cadence detection, and anomaly detection thresholds.',
        'properties': {
          'baselineMax': {
            'description': 'Maximum length of the per-dimension baseline series. Oldest nodes drop when the series exceeds this cap. Raise for longer history; lower to react faster to recent changes. Range [1, 10000].',
            'maximum': 10000,
            'minimum': 1,
            'type': 'integer'
          },
          'bucketCount': {
            'description': 'Number of time buckets in the observation window. At 5-minute bucket width, 288 = 24 hours. Raise to extend the window; lower to shorten it. Range [1, 10000].',
            'maximum': 10000,
            'minimum': 1,
            'type': 'integer'
          },
          'bucketMs': {
            'description': 'Width of each time bucket in milliseconds. Default 300,000 ms = 5 minutes. Narrower buckets improve burst-detection resolution but increase memory. Range [1000, 86400000].',
            'maximum': 86400000,
            'minimum': 1000,
            'type': 'integer'
          },
          'cvThreshold': {
            'description': 'Coefficient-of-variation threshold for cadence-regularity detection. Bot posting has CV near 0; human posting has high CV. Lower to flag more sources as bot-like cadence. Range [0, 1].',
            'maximum': 1,
            'minimum': 0,
            'type': 'number'
          },
          'driftSigma': {
            'description': 'z-score sigma for engagement-anomaly detection. Engagement deviating more than this many standard deviations from baseline is flagged. Raise to require larger deviations before flagging; lower to be more sensitive. Range [0, 10].',
            'maximum': 10,
            'minimum': 0,
            'type': 'number'
          },
          'minBaselineSamples': {
            'description': 'Minimum evaluation nodes in history before drift detection reports anomalies. Prevents false positives during source warm-up. Range [1, 1000].',
            'maximum': 1000,
            'minimum': 1,
            'type': 'integer'
          }
        },
        'required': ['baselineMax', 'bucketCount', 'bucketMs', 'cvThreshold', 'driftSigma', 'minBaselineSamples'],
        'type': 'object'
      },
      'tierThresholds': {
        'additionalProperties': false,
        'description': 'Composite score floor thresholds separating the poison, watch, and scale tiers.',
        'properties': {
          'poisonFloor': {
            'description': 'Composite score floor for the poison tier. Records below this are excluded from scale recommendations. Lower to classify fewer records as poison; raise to tighten quality requirements. Range [0, 1].',
            'maximum': 1,
            'minimum': 0,
            'type': 'number'
          },
          'scaleFloor': {
            'description': 'Composite score floor for the scale tier. Records at or above this are recommended for spending scale. Raise for higher certainty before recommending scale; lower to promote more sources. Range [0, 1].',
            'maximum': 1,
            'minimum': 0,
            'type': 'number'
          },
          'watchFloor': {
            'description': 'Composite score floor for the watch tier. Records between poisonFloor and watchFloor are flagged for review. Adjust to widen or narrow the watch band. Range [0, 1].',
            'maximum': 1,
            'minimum': 0,
            'type': 'number'
          }
        },
        'required': ['poisonFloor', 'scaleFloor', 'watchFloor'],
        'type': 'object'
      },
      'vectorCollection': {
        'description': 'Name of the vector store collection for canonical record embeddings. Change to partition records into a different collection (e.g. for A/B testing or multi-tenant isolation).',
        'minLength': 1,
        'type': 'string'
      }
    },
    'required': ['identity', 'llm', 'performance', 'scoringWeights', 'sourceEval', 'tierThresholds', 'vectorCollection'],
    'title': 'Config',
    'type': 'object'
  } as const;

  // =========================================================================
  // Type
  // =========================================================================

  export type Type = FromSchema<typeof Schema>;

  // =========================================================================
  // Defaults
  // =========================================================================

  export const CONFIG_DEFAULTS: Type = {
    'identity': { 'corefAmbiguousMin': 0.6, 'corefAutoThreshold': 0.9 },
    'llm': { 'llmConfidenceThreshold': 0.7 },
    'performance': { 'batchSizeMax': 2000, 'batchSizeMin': 250, 'recordClampMax': 200_000, 'recordClampMin': 10_000 },
    'scoringWeights': { 'device': 0.1, 'geo': 0.3, 'offer': 0.2, 'page': 0.15, 'source': 0.2, 'time': 0.05 },
    'sourceEval': { 'baselineMax': 50, 'bucketCount': 288, 'bucketMs': 300_000, 'cvThreshold': 0.5, 'driftSigma': 2.0, 'minBaselineSamples': 5 },
    'tierThresholds': { 'poisonFloor': 0.3, 'scaleFloor': 0.75, 'watchFloor': 0.5 },
    'vectorCollection': 'leadography-records'
  };

  // =========================================================================
  // Validate
  // =========================================================================

  const _validateFn = _ajv.compile(Schema);

  /** Type-guard — returns true when `value` is a valid `ConfigEntity.Type`. */
  export function validate(value: unknown): value is Type {
    const result = _validateFn(value);
    return result;
  }

}
