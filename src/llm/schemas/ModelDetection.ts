/**
 * ModelDetection schema — LLM-structured output for record-type and vendor detection.
 *
 * All properties are nullable (REQ-LLM-4): the model may decline any field by
 * returning null. The empty/all-null object is a valid decline.
 *
 * @module
 */

import type { FromSchema } from '../../schemas/FromSchema.js';

export namespace ModelDetection {

  export const Schema = {
    '$id': 'urn:leadography:llm:model-detection',
    'additionalProperties': false,
    'description': 'Fired when deterministic record-type and vendor detection fails or returns low confidence. Inspect the available source data and return the most likely canonical record type and vendor model. This tool fires as a fallback — return null on any field you cannot determine from the data alone.',
    'examples': [
      {
        'confidence': 0.92,
        'recordType': 'spend_fact',
        'vendorModel': 'meta'
      },
      {
        'confidence': null,
        'recordType': null,
        'vendorModel': null
      }
    ],
    'properties': {
      'confidence': {
        'anyOf': [
          { 'maximum': 1, 'minimum': 0, 'type': 'number' },
          { 'type': 'null' }
        ],
        'description': 'Your confidence in this detection as a score between 0 and 1. Return null if you cannot estimate confidence.'
      },
      'recordType': {
        'anyOf': [
          { 'enum': ['spend_fact', 'click_fact', 'lead_fact', 'postback_fact', 'quality_fact'], 'type': 'string' },
          { 'type': 'null' }
        ],
        'description': 'The detected canonical record type. Return null if you cannot determine the type from the source data alone.'
      },
      'vendorModel': {
        'anyOf': [
          {
            'enum': [
              'meta', 'google', 'tiktok', 'taboola',
              'everflow', 'tune', 'cake', 'redtrack',
              'hubspot', 'highlevel', 'klaviyo', 'mailchimp'
            ],
            'type': 'string'
          },
          { 'type': 'null' }
        ],
        'description': 'The detected vendor or platform that produced this data. Return null if you cannot identify the source platform.'
      }
    },
    'required': ['confidence', 'recordType', 'vendorModel'],
    'type': 'object'
  } as const;

  export type Type = FromSchema<typeof Schema>;

}
