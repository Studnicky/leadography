/**
 * BudgetActivationManifest — versioned handoff payload for approved budget
 * movements.
 *
 * @module
 */

import { compileValidator } from '../ValidatorFactory.js';

export namespace BudgetActivationManifest {
  export type ReadinessType = 'blocked' | 'ready';
  export type OperationType = 'decrease_or_pause' | 'hold_and_makegood' | 'hold_for_test' | 'hold_pending_data' | 'increase';
  export type WorkflowStatusType = 'approved' | 'done' | 'queued' | 'rejected';

  export type SourceRowEvidenceType = {
    'sourceFileId': string;
    'sourceRowNumber': number;
  };

  export type WorkflowType = {
    'note': string | null;
    'owner': string | null;
    'pocketId': string;
    'status': WorkflowStatusType;
    'updatedAt': number;
  };

  export type WorkflowAuditType = WorkflowType & {
    'previousStatus': WorkflowStatusType | null;
  };

  export type Type = {
    'action': 'cut' | 'investigate' | 'negotiate' | 'scale' | 'test';
    'blocker': string | null;
    'confidence': number;
    'drilldownConfig': unknown;
    'drilldownScope': unknown;
    'dryRun': true;
    'evidence': {
      'campaignIds': string[];
      'graphPaths': string;
      'sampleIris': string[];
      'sourceRows': SourceRowEvidenceType[];
    };
    'expectedImpact': number;
    'groupBy': string[];
    'guardrails': {
      'impactKind': 'gain' | 'recover' | 'resolve' | 'save';
      'reason': string;
      'risk': 'high' | 'low' | 'medium';
      'spendBasis': number | null;
    };
    'idempotencyKey': string;
    'operation': OperationType;
    'readiness': ReadinessType;
    'recommendedBudgetDelta': number;
    'requestVersion': 'leadography.budget-activation.v1';
    'target': {
      'campaignIds': string[];
      'country': string;
      'daypart': string | null;
      'device': string | null;
      'offer': string | null;
      'page': string | null;
      'pocketId': string;
      'source': string | null;
    };
    'workflow': WorkflowType;
    'workflowAudit': WorkflowAuditType[];
  };

  export const Schema = {
    '$id': 'urn:leadography:ops:budget-activation-manifest',
    'additionalProperties': false,
    'properties': {
      'action': { 'enum': ['cut', 'investigate', 'negotiate', 'scale', 'test'] },
      'blocker': { 'type': ['string', 'null'] },
      'confidence': { 'maximum': 1, 'minimum': 0, 'type': 'number' },
      'drilldownConfig': {},
      'drilldownScope': {},
      'dryRun': { 'const': true },
      'evidence': {
        'additionalProperties': false,
        'properties': {
          'campaignIds': { 'items': { 'type': 'string' }, 'type': 'array' },
          'graphPaths': { 'minLength': 1, 'type': 'string' },
          'sampleIris': { 'items': { 'type': 'string' }, 'type': 'array' },
          'sourceRows': {
            'items': {
              'additionalProperties': false,
              'properties': {
                'sourceFileId': { 'minLength': 1, 'type': 'string' },
                'sourceRowNumber': { 'minimum': 0, 'type': 'number' }
              },
              'required': ['sourceFileId', 'sourceRowNumber'],
              'type': 'object'
            },
            'type': 'array'
          }
        },
        'required': ['campaignIds', 'graphPaths', 'sampleIris', 'sourceRows'],
        'type': 'object'
      },
      'expectedImpact': { 'minimum': 0, 'type': 'number' },
      'groupBy': { 'items': { 'type': 'string' }, 'type': 'array' },
      'guardrails': {
        'additionalProperties': false,
        'properties': {
          'impactKind': { 'enum': ['gain', 'recover', 'resolve', 'save'] },
          'reason': { 'minLength': 1, 'type': 'string' },
          'risk': { 'enum': ['high', 'low', 'medium'] },
          'spendBasis': { 'minimum': 0, 'type': ['number', 'null'] }
        },
        'required': ['impactKind', 'reason', 'risk', 'spendBasis'],
        'type': 'object'
      },
      'idempotencyKey': { 'minLength': 1, 'type': 'string' },
      'operation': { 'enum': ['decrease_or_pause', 'hold_and_makegood', 'hold_for_test', 'hold_pending_data', 'increase'] },
      'readiness': { 'enum': ['blocked', 'ready'] },
      'recommendedBudgetDelta': { 'type': 'number' },
      'requestVersion': { 'const': 'leadography.budget-activation.v1' },
      'target': {
        'additionalProperties': false,
        'properties': {
          'campaignIds': { 'items': { 'type': 'string' }, 'type': 'array' },
          'country': { 'minLength': 1, 'type': 'string' },
          'daypart': { 'type': ['string', 'null'] },
          'device': { 'type': ['string', 'null'] },
          'offer': { 'type': ['string', 'null'] },
          'page': { 'type': ['string', 'null'] },
          'pocketId': { 'minLength': 1, 'type': 'string' },
          'source': { 'type': ['string', 'null'] }
        },
        'required': ['campaignIds', 'country', 'daypart', 'device', 'offer', 'page', 'pocketId', 'source'],
        'type': 'object'
      },
      'workflow': {
        'additionalProperties': false,
        'properties': {
          'note': { 'type': ['string', 'null'] },
          'owner': { 'type': ['string', 'null'] },
          'pocketId': { 'minLength': 1, 'type': 'string' },
          'status': { 'enum': ['approved', 'done', 'queued', 'rejected'] },
          'updatedAt': { 'minimum': 0, 'type': 'number' }
        },
        'required': ['note', 'owner', 'pocketId', 'status', 'updatedAt'],
        'type': 'object'
      },
      'workflowAudit': {
        'items': {
          'additionalProperties': false,
          'properties': {
            'note': { 'type': ['string', 'null'] },
            'owner': { 'type': ['string', 'null'] },
            'pocketId': { 'minLength': 1, 'type': 'string' },
            'previousStatus': { 'enum': ['approved', 'done', 'queued', 'rejected', null] },
            'status': { 'enum': ['approved', 'done', 'queued', 'rejected'] },
            'updatedAt': { 'minimum': 0, 'type': 'number' }
          },
          'required': ['note', 'owner', 'pocketId', 'previousStatus', 'status', 'updatedAt'],
          'type': 'object'
        },
        'type': 'array'
      }
    },
    'required': [
      'action',
      'blocker',
      'confidence',
      'drilldownConfig',
      'drilldownScope',
      'dryRun',
      'evidence',
      'expectedImpact',
      'groupBy',
      'guardrails',
      'idempotencyKey',
      'operation',
      'readiness',
      'recommendedBudgetDelta',
      'requestVersion',
      'target',
      'workflow',
      'workflowAudit'
    ],
    'title': 'Budget Activation Manifest',
    'type': 'object'
  } as const;

  export const validate = compileValidator<Type>(Schema);

  export function serialize(value: Type): string {
    if (!validate(value)) {
      throw new Error('Invalid budget activation manifest.');
    }
    return JSON.stringify(value);
  }
}
