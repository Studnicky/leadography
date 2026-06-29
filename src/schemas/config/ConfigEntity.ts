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

// ── Signal entry sub-schema (reused for all 7 signals) ───────────────────────

const _signalEntry = (label: string, description: string, weightDefault: string) => {return {
  'additionalProperties': false,
  'description': description,
  'properties': {
    'enabled': {
      'description': `Whether the ${label} signal participates in scoring. Disable to exclude it entirely from composite computation.`,
      'type': 'boolean' as const
    },
    'weight': {
      'description': `Relative importance of the ${label} signal in the composite score. ${weightDefault} Range [0, 1].`,
      'maximum': 1,
      'minimum': 0,
      'type': 'number' as const
    }
  },
  'required': ['enabled', 'weight'] as const,
  'type': 'object' as const
};};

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
          },
          'vectorStore': {
            'description': "Vector store backend. 'memory' (default, the supported browser path): an in-memory cosine index — embeddings survive reload via the IndexedDB snapshot persistence layer (matches Dagonizer's browser pattern of in-memory vectors + IndexedDB/OPFS persistence). 'sqlite': a wa-sqlite/sqlite-vec store for headless/Node-scale persistence (uses MemoryVFS headless); its browser wasm path is unverified, so the browser falls back to 'memory' on any failure. Changing backends requires re-embedding on first run.",
            'enum': ['memory', 'sqlite'],
            'type': 'string'
          }
        },
        'required': ['batchSizeMax', 'batchSizeMin', 'recordClampMax', 'recordClampMin', 'vectorStore'],
        'type': 'object'
      },
      'signals': {
        'additionalProperties': false,
        'description': 'Per-signal weights and enable toggles for the 7-signal composite lead-quality model. Each signal has an independent weight and can be disabled individually.',
        'properties': {
          'cadence': _signalEntry(
            'cadence',
            'Click-cadence stability signal: rewards consistent, human-like click delivery patterns. High CV (bursty) sources score low; steady delivery scores high.',
            'Higher values amplify the cadence penalty for erratic traffic.'
          ),
          'contamination': _signalEntry(
            'contamination',
            'Contamination penalty: subtracted from the composite for rejected records and Kalman-detected click spikes. Higher means more aggressive fraud penalization.',
            'Raise to penalise rejection and spike contamination more heavily.'
          ),
          'delayedValue': _signalEntry(
            'delayedValue',
            'Delayed-value penalty: subtracted for slow approval latency relative to a 7-day reference window. Sources with fast approvals score better.',
            'Raise to penalise long approval latency more heavily.'
          ),
          'monetization': _signalEntry(
            'monetization',
            'Monetization signal: rewards sources with strong ROAS (revenue/spend) or stable CPL relative to baseline. Null when no spend or revenue data is available.',
            'Raise to weight revenue quality more in the composite.'
          ),
          'platformTruth': _signalEntry(
            'platformTruth',
            'Platform-truth signal: measures agreement between platform-reported conversions and actual postback count. Low values indicate the platform over- or under-reports conversions.',
            'Raise to weight platform data integrity more in the composite.'
          ),
          'suppression': _signalEntry(
            'suppression',
            'Suppression penalty: subtracted for high unsubscribe and complaint rates. Sources generating downstream engagement problems score lower.',
            'Raise to penalise unsubscribes and complaints more heavily.'
          ),
          'validity': _signalEntry(
            'validity',
            'Validity signal: product of valid-contact-rate and approved-lead-rate. High when contacts are deliverable and approvals are strong. Null when no lead data is available.',
            'Raise to weight contact quality and approval rate more in the composite.'
          )
        },
        'required': ['cadence', 'contamination', 'delayedValue', 'monetization', 'platformTruth', 'suppression', 'validity'],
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
          },
          'spikeContaminationMax': {
            'description': 'Maximum contamination boost contributed by a single Kalman spike. Caps the penalty any one spike can apply to the composite score. Raise to allow spikes to impose a heavier contamination penalty; lower to limit their impact. Range [0, 1].',
            'maximum': 1,
            'minimum': 0,
            'type': 'number'
          },
          'spikeContaminationSlope': {
            'description': 'Contamination boost per unit of spike magnitude beyond the sigma cutoff. Controls how steeply additional spike severity translates into contamination. Raise to penalise large spikes more aggressively; lower to soften the gradient. Range [0, 1].',
            'maximum': 1,
            'minimum': 0,
            'type': 'number'
          }
        },
        'required': ['baselineMax', 'bucketCount', 'bucketMs', 'cvThreshold', 'driftSigma', 'minBaselineSamples', 'spikeContaminationMax', 'spikeContaminationSlope'],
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
    'required': ['identity', 'llm', 'performance', 'signals', 'sourceEval', 'tierThresholds', 'vectorCollection'],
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
    'performance': { 'batchSizeMax': 2000, 'batchSizeMin': 250, 'recordClampMax': 200_000, 'recordClampMin': 10_000, 'vectorStore': 'memory' },
    'signals': {
      'cadence': { 'enabled': true, 'weight': 0.20 },
      'contamination': { 'enabled': true, 'weight': 0.25 },
      'delayedValue': { 'enabled': true, 'weight': 0.10 },
      'monetization': { 'enabled': true, 'weight': 0.30 },
      'platformTruth': { 'enabled': true, 'weight': 0.20 },
      'suppression': { 'enabled': true, 'weight': 0.15 },
      'validity': { 'enabled': true, 'weight': 0.30 }
    },
    'sourceEval': { 'baselineMax': 50, 'bucketCount': 288, 'bucketMs': 300_000, 'cvThreshold': 0.5, 'driftSigma': 2.0, 'minBaselineSamples': 5, 'spikeContaminationMax': 0.5, 'spikeContaminationSlope': 0.05 },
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
