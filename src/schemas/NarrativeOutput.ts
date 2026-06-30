/**
 * NarrativeOutput — JSON Schema and types for NarrativeComposer LLM output.
 *
 * Defines the JSON Schema for the human narrative and buyer-persona framing
 * produced by the NarrativeComposer. The LLM is constrained to this shape via
 * structured-output enforcement; the compiled Ajv validate function is the
 * runtime type-guard used after decoding the LLM response.
 *
 * @module
 */

import { Ajv } from 'ajv';

import type { FromSchema } from './FromSchema.js';

// ── Module-level AJV instance (one compile per module) ───────────────────────

const _ajv = new Ajv({ 'allErrors': true, 'strict': false });

// ── Namespace ────────────────────────────────────────────────────────────────

export namespace NarrativeOutput {

  export const Schema = {
    '$id': 'urn:leadography:narrative:output',
    'additionalProperties': false,
    'description': 'Human narrative and buyer-persona framing produced by the NarrativeComposer from a deterministic EvidencePayload. The narrative field contains evidence-constrained prose; the persona object provides audience context, a recommended action, and a confidence note calibrated to the supplied data.',
    'properties': {
      'narrative': {
        'description': 'Human-readable narrative paragraph(s) describing the pocket evidence. Must be strictly constrained to the evidence provided — no invented metrics, signals, or findings beyond the supplied EvidencePayload.',
        'minLength': 1,
        'type': 'string'
      },
      'persona': {
        'additionalProperties': false,
        'description': 'Buyer-persona framing derived from the evidence.',
        'properties': {
          'audienceFraming': {
            'description': 'Who this pocket likely represents, inferred from the evidence signals.',
            'minLength': 1,
            'type': 'string'
          },
          'confidenceNote': {
            'description': 'How confident the framing is, calibrated to the sample size and signal completeness in the EvidencePayload.',
            'minLength': 1,
            'type': 'string'
          },
          'recommendedAction': {
            'description': 'What a media buyer should do given the evidence — e.g. scale, monitor, or hold budget.',
            'minLength': 1,
            'type': 'string'
          }
        },
        'required': ['audienceFraming', 'confidenceNote', 'recommendedAction'],
        'type': 'object'
      }
    },
    'required': ['narrative', 'persona'],
    'title': 'Narrative Output',
    'type': 'object'
  } as const;

  export type Type = FromSchema<typeof Schema>;

  /** Type-guard — returns true when `value` is a valid `NarrativeOutput.Type`. */
  export const validate = _ajv.compile<Type>(Schema);

}
