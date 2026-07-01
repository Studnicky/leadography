/**
 * GenConfigEntity — canonical config schema for the Leadography demo-data generator.
 *
 * Single source of truth for ALL generation knobs. Consumers reference
 * `GenConfigEntity.DEFAULTS` instead of embedding literals. Constants that
 * were previously hardcoded in Scenario.ts, Breakdown.ts, and FieldSchemas.ts
 * are now user-facing fields with sensible defaults.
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

export namespace GenConfigEntity {

  // =========================================================================
  // Schema
  // =========================================================================

  export const Schema = {
    '$id': 'urn:leadography:gen-config',
    'additionalProperties': false,
    'description': 'All demo-data generation knobs. Every constant that was previously hardcoded in Scenario.ts, Breakdown.ts, or FieldSchemas.ts is a user-facing field here.',
    'properties': {

      'anchorJitterDeg': {
        'description': 'Jitter radius in degrees (±) applied to each click\'s lat/lng around the campaign\'s geo anchor. Smaller values cluster traffic tighter around anchor cities; larger values spread it further. Range [0, 5].',
        'maximum': 5,
        'minimum': 0,
        'type': 'number'
      },

      'approvalRateTierA': {
        'description': 'Postback approval probability for Tier-A (US) geo markets. Range [0, 1]. Higher values produce more approved leads and stronger scale/watchlist differentiation.',
        'maximum': 1,
        'minimum': 0,
        'type': 'number'
      },

      'approvalRateTierB': {
        'description': 'Postback approval probability for Tier-B (CA, GB, AU) geo markets. Range [0, 1]. Lower than Tier-A creates the scoring differentiation between domestic and international traffic.',
        'maximum': 1,
        'minimum': 0,
        'type': 'number'
      },

      'blankFillRate': {
        'anyOf': [
          { 'type': 'null' },
          { 'description': 'Fixed optional-field emptiness rate, overriding the random per-run draw. Range [0, 0.9]. When null, each generator independently draws a random rate in [emptyRateMin, emptyRateMax].', 'maximum': 0.9, 'minimum': 0, 'type': 'number' }
        ],
        'description': 'Fixed optional-field emptiness override, or null to use the random per-run draw.'
      },

      'count': {
        'description': 'Total number of synthetic records to generate across all selected platforms. Range [0, 50000].',
        'maximum': 50000,
        'minimum': 0,
        'type': 'integer'
      },

      'emptyRateMax': {
        'description': 'Upper bound of the per-run random optional-field emptiness rate when blankFillRate is null. Range [0, 1]. Each generator draws one rate in [emptyRateMin, emptyRateMax] at init and applies it to all its optional columns.',
        'maximum': 1,
        'minimum': 0,
        'type': 'number'
      },

      'emptyRateMin': {
        'description': 'Lower bound of the per-run random optional-field emptiness rate when blankFillRate is null. Range [0, 1]. Must be ≤ emptyRateMax.',
        'maximum': 1,
        'minimum': 0,
        'type': 'number'
      },

      'geoClusterProb': {
        'description': 'Probability that a click draws its geo from the campaign\'s 1–2 area anchors rather than from the full geo table. Higher values produce tighter geographic pockets with more records per pocket; lower values spread traffic globally. Range [0, 1].',
        'maximum': 1,
        'minimum': 0,
        'type': 'number'
      },

      'geoTierBias': {
        'description': 'Fraction of ad-platform breakdown rows (Google, Meta, TikTok, Taboola) that draw from Tier-1 markets (US, CA, GB, AU) versus the full 30-city global table. Range [0, 1]. Higher bias concentrates traffic in English-speaking lead-gen markets so pockets accumulate enough volume to score.',
        'maximum': 1,
        'minimum': 0,
        'type': 'number'
      },

      'gzip': {
        'description': 'Whether to gzip-compress the generated output files before download or ingest.',
        'type': 'boolean'
      },

      'payoutMax': {
        'description': 'Upper bound of the affiliate payout per approved conversion (CPL). Range [0, 10000]. Must be ≥ payoutMin.',
        'maximum': 10000,
        'minimum': 0,
        'type': 'number'
      },

      'payoutMin': {
        'description': 'Lower bound of the affiliate payout per approved conversion (CPL). Range [0, 10000].',
        'maximum': 10000,
        'minimum': 0,
        'type': 'number'
      },

      'revenueMax': {
        'description': 'Upper bound of the gross revenue attributed per approved conversion. Range [0, 10000]. Must be ≥ revenueMin.',
        'maximum': 10000,
        'minimum': 0,
        'type': 'number'
      },

      'revenueMin': {
        'description': 'Lower bound of the gross revenue attributed per approved conversion. Range [0, 10000].',
        'maximum': 10000,
        'minimum': 0,
        'type': 'number'
      },

      'seed': {
        'description': 'Deterministic seed for the pseudo-random generator. All generators sharing the same seed produce byte-identical output on every run. Change the seed to get a different but equally deterministic dataset. Range [0, 2147483647].',
        'maximum': 2147483647,
        'minimum': 0,
        'type': 'integer'
      },

      'selections': {
        'description': 'Ordered list of platform selections to include in the generation bundle. Each entry specifies the platform identifier, native output format, and relative weight (weightPct) for row allocation.',
        'items': {
          'additionalProperties': false,
          'properties': {
            'format': {
              'description': 'Output file format for this platform.',
              'enum': ['csv', 'json', 'ndjson'],
              'type': 'string'
            },
            'platform': {
              'description': 'Platform generator identifier.',
              'enum': ['cake', 'everflow', 'google', 'highlevel', 'hubspot', 'klaviyo', 'mailchimp', 'meta', 'redtrack', 'taboola', 'tiktok', 'tune'],
              'type': 'string'
            },
            'weightPct': {
              'description': 'Relative weight for row allocation. Records are distributed proportionally to weightPct across all selections.',
              'maximum': 100,
              'minimum': 1,
              'type': 'number'
            }
          },
          'required': ['platform', 'format', 'weightPct'],
          'type': 'object'
        },
        'type': 'array'
      },

      'targetCountries': {
        'description': 'ISO 3166-1 alpha-2 country codes to bias geo distribution toward. When exactly one country is provided, all campaign anchors target that country. When empty, the weighted tier-1 distribution applies.',
        'items': { 'type': 'string' },
        'type': 'array'
      }

    },
    'required': [
      'anchorJitterDeg',
      'approvalRateTierA',
      'approvalRateTierB',
      'blankFillRate',
      'count',
      'emptyRateMax',
      'emptyRateMin',
      'geoClusterProb',
      'geoTierBias',
      'gzip',
      'payoutMax',
      'payoutMin',
      'revenueMax',
      'revenueMin',
      'seed',
      'selections',
      'targetCountries'
    ],
    'title': 'GenConfig',
    'type': 'object'
  } as const;

  // =========================================================================
  // Type
  // =========================================================================

  export type Type = FromSchema<typeof Schema>;

  // =========================================================================
  // Defaults  (sensible starting point — all existing hardcoded constants)
  // =========================================================================

  export const DEFAULTS: Type = {
    'anchorJitterDeg': 0.10,
    'approvalRateTierA': 0.78,
    'approvalRateTierB': 0.62,
    'blankFillRate': null,
    'count': 10_000,
    'emptyRateMax': 0.30,
    'emptyRateMin': 0.10,
    'geoClusterProb': 0.80,
    'geoTierBias': 0.70,
    'gzip': false,
    'payoutMax': 65.0,
    'payoutMin': 12.0,
    'revenueMax': 100.0,
    'revenueMin': 18.0,
    'seed': 1337,
    'selections': [],
    'targetCountries': []
  };

  // =========================================================================
  // GOOD_SAMPLE — a transparent recommended config for rich demo exploration.
  //
  // Produces a dataset that surfaces all three tiers (scale / watchlist / poison)
  // plus all three planted findings (rotten publisher, Phoenix geo×daypart,
  // lying campaign). Config values are explicit — not a hidden seed mechanism.
  // Myrm applies this via GEN_CONFIG_CHANGE so every value appears in the UI.
  // =========================================================================

  export const GOOD_SAMPLE: Type = {
    'anchorJitterDeg': 0.10,
    'approvalRateTierA': 0.78,
    'approvalRateTierB': 0.62,
    'blankFillRate': 0.12,
    'count': 5000,
    'emptyRateMax': 0.30,
    'emptyRateMin': 0.10,
    'geoClusterProb': 0.80,
    'geoTierBias': 0.70,
    'gzip': false,
    'payoutMax': 65.0,
    'payoutMin': 12.0,
    'revenueMax': 100.0,
    'revenueMin': 18.0,
    'seed': 1337,
    'selections': [
      { 'format': 'csv', 'platform': 'everflow', 'weightPct': 60 },
      { 'format': 'csv', 'platform': 'google', 'weightPct': 40 }
    ],
    'targetCountries': []
  };

  // =========================================================================
  // Validate
  // =========================================================================

  const _validateFn = _ajv.compile(Schema);

  /** Type-guard — returns true when `value` is a valid `GenConfigEntity.Type`. */
  export function validate(value: unknown): value is Type {
    const result = _validateFn(value);
    return result;
  }

}
