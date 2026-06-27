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
    'properties': {
      'confidence': {
        'anyOf': [
          { 'maximum': 1, 'minimum': 0, 'type': 'number' },
          { 'type': 'null' }
        ]
      },
      'recordType': {
        'anyOf': [
          { 'enum': ['spend_fact', 'click_fact', 'lead_fact', 'postback_fact', 'quality_fact'], 'type': 'string' },
          { 'type': 'null' }
        ]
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
        ]
      }
    },
    'required': ['confidence', 'recordType', 'vendorModel'],
    'type': 'object'
  } as const;

  export type Type = FromSchema<typeof Schema>;

}
