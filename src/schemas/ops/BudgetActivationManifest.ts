/**
 * BudgetActivationManifest — versioned handoff payload for approved budget
 * movements.
 *
 * @module
 */

import { Ajv } from 'ajv';

const _ajv = new Ajv({ 'allErrors': true, 'strict': false });

export namespace BudgetActivationManifest {
  export type ReadinessType = 'blocked' | 'ready';
  export type OperationType = 'decrease_or_pause' | 'hold_and_makegood' | 'hold_for_test' | 'hold_pending_data' | 'increase';
  export type WorkflowStatusType = 'approved' | 'done' | 'queued' | 'rejected';

  export type SourceRowEvidenceType = {
    readonly 'sourceFileId': string;
    readonly 'sourceRowNumber': number;
  };

  export type WorkflowType = {
    readonly 'note': string | null;
    readonly 'owner': string | null;
    readonly 'pocketId': string;
    readonly 'status': WorkflowStatusType;
    readonly 'updatedAt': number;
  };

  export type WorkflowAuditType = WorkflowType & {
    readonly 'previousStatus': WorkflowStatusType | null;
  };

  export type Type = {
    readonly 'action': 'cut' | 'investigate' | 'negotiate' | 'scale' | 'test';
    readonly 'blocker': string | null;
    readonly 'confidence': number;
    readonly 'drilldownConfig': unknown;
    readonly 'drilldownScope': unknown;
    readonly 'dryRun': true;
    readonly 'evidence': {
      readonly 'campaignIds': readonly string[];
      readonly 'graphPaths': string;
      readonly 'sampleIris': readonly string[];
      readonly 'sourceRows': readonly SourceRowEvidenceType[];
    };
    readonly 'expectedImpact': number;
    readonly 'groupBy': readonly string[];
    readonly 'guardrails': {
      readonly 'impactKind': 'gain' | 'recover' | 'resolve' | 'save';
      readonly 'reason': string;
      readonly 'risk': 'high' | 'low' | 'medium';
      readonly 'spendBasis': number | null;
    };
    readonly 'idempotencyKey': string;
    readonly 'operation': OperationType;
    readonly 'readiness': ReadinessType;
    readonly 'recommendedBudgetDelta': number;
    readonly 'requestVersion': 'leadography.budget-activation.v1';
    readonly 'target': {
      readonly 'campaignIds': readonly string[];
      readonly 'country': string;
      readonly 'daypart': string | null;
      readonly 'device': string | null;
      readonly 'offer': string | null;
      readonly 'page': string | null;
      readonly 'pocketId': string;
      readonly 'source': string | null;
    };
    readonly 'workflow': WorkflowType;
    readonly 'workflowAudit': readonly WorkflowAuditType[];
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

  const _validateFn = _ajv.compile(Schema);

  export function validate(value: unknown): value is Type {
    const result = _validateFn(value);
    return result;
  }

  export function serialize(value: Type): string {
    if (!validate(value)) {
      throw new Error('Invalid budget activation manifest.');
    }
    return JSON.stringify(value);
  }
}
