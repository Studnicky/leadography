/**
 * ServerJobManifest — versioned handoff payload for server-side ingest,
 * persistence, and ledger refresh jobs.
 *
 * @module
 */

import { Ajv } from 'ajv';

import type { BudgetActivationManifest } from './BudgetActivationManifest.js';

const _ajv = new Ajv({ 'allErrors': true, 'strict': false });

export namespace ServerJobManifest {
  export type BudgetActivationRunEntryType = {
    readonly 'action': BudgetActivationManifest.Type['action'];
    readonly 'expectedImpact': number;
    readonly 'idempotencyKey': string;
    readonly 'message': string;
    readonly 'pocketId': string;
    readonly 'recommendedBudgetDelta': number;
    readonly 'source': string | null;
    readonly 'status': 'executed' | 'failed' | 'skipped';
  };

  export type BudgetActivationRunType = {
    readonly 'entries': readonly BudgetActivationRunEntryType[];
    readonly 'executedAt': number;
    readonly 'expectedImpact': number;
    readonly 'failed': number;
    readonly 'id': string;
    readonly 'skipped': number;
    readonly 'succeeded': number;
    readonly 'total': number;
  };

  export type SnapshotStatusType = {
    readonly 'expiresAt': number | null;
    readonly 'message': string | null;
    readonly 'savedAt': number | null;
    readonly 'stateVersion': number | null;
    readonly 'status': 'cleared' | 'error' | 'persisted' | 'ready' | 'restored';
  };

  export type ScheduledIngestJobType = {
    readonly 'connectorState': {
      readonly 'lastMessage': string | null;
      readonly 'lastRunAt': number | null;
      readonly 'runCount': number;
      readonly 'status': 'error' | 'idle' | 'paused' | 'running' | 'scheduled';
    };
    readonly 'genConfig': unknown;
    readonly 'intervalMs': number;
    readonly 'kind': 'scheduled-ingest';
    readonly 'nextRunAt': number | null;
    readonly 'source': 'sample-generator';
    readonly 'status': 'paused' | 'scheduled';
  };

  export type DurableGraphVectorSnapshotJobType = {
    readonly 'artifactKeys': readonly ['worker:fold', 'worker:graph', 'worker:vec', 'worker:keyword', 'worker:sample', 'worker:loaded-date-window', 'worker:meta'];
    readonly 'kind': 'durable-graph-vector-snapshot';
    readonly 'retention': {
      readonly 'recordCap': number;
      readonly 'snapshotTtlMs': number;
    };
    readonly 'snapshotStatus': SnapshotStatusType;
    readonly 'vectorCollection': string;
  };

  export type ProfitLedgerRefreshJobType = {
    readonly 'drilldownConfig': unknown;
    readonly 'drilldownScope': unknown;
    readonly 'kind': 'profit-ledger-refresh';
    readonly 'thresholds': unknown;
  };

  export type JobType = DurableGraphVectorSnapshotJobType | ProfitLedgerRefreshJobType | ScheduledIngestJobType;

  export type TopProfitActionType = {
    readonly 'action': 'cut' | 'investigate' | 'negotiate' | 'scale' | 'test';
    readonly 'campaignIds': readonly string[];
    readonly 'confidence': number;
    readonly 'country': string;
    readonly 'device': string | null;
    readonly 'expectedImpact': number;
    readonly 'graphPaths': readonly string[];
    readonly 'impactKind': 'gain' | 'recover' | 'resolve' | 'save';
    readonly 'pocketId': string;
    readonly 'reason': string;
    readonly 'risk': 'high' | 'low' | 'medium';
    readonly 'score': number;
    readonly 'source': string | null;
    readonly 'tier': 'poison' | 'scale' | 'uncertain' | 'watchlist';
  };

  export type Type = {
    readonly 'budgetActivations': readonly BudgetActivationManifest.Type[];
    readonly 'budgetActivationRuns': readonly BudgetActivationRunType[];
    readonly 'currentState': {
      readonly 'actionCounts': Record<'cut' | 'investigate' | 'negotiate' | 'scale' | 'test', number>;
      readonly 'drilldownConfig': unknown;
      readonly 'drilldownScope': unknown;
      readonly 'expectedImpact': number;
      readonly 'groupBy': readonly string[];
      readonly 'loadedDateWindow': { readonly 'end': number | null; readonly 'start': number | null } | null;
      readonly 'pocketCount': number;
      readonly 'recordCount': number;
      readonly 'rejectCount': number;
      readonly 'topActions': readonly TopProfitActionType[];
    };
    readonly 'jobs': readonly JobType[];
    readonly 'requestVersion': 'leadography.server-job-manifest.v2';
  };

  export const Schema = {
    '$id': 'urn:leadography:ops:server-job-manifest',
    'additionalProperties': false,
    'properties': {
      'budgetActivations': { 'items': { 'type': 'object' }, 'type': 'array' },
      'budgetActivationRuns': {
        'items': {
          'additionalProperties': false,
          'properties': {
            'entries': {
              'items': {
                'additionalProperties': false,
                'properties': {
                  'action': { 'enum': ['cut', 'investigate', 'negotiate', 'scale', 'test'] },
                  'expectedImpact': { 'minimum': 0, 'type': 'number' },
                  'idempotencyKey': { 'minLength': 1, 'type': 'string' },
                  'message': { 'minLength': 1, 'type': 'string' },
                  'pocketId': { 'minLength': 1, 'type': 'string' },
                  'recommendedBudgetDelta': { 'type': 'number' },
                  'source': { 'type': ['string', 'null'] },
                  'status': { 'enum': ['executed', 'failed', 'skipped'] }
                },
                'required': [
                  'action',
                  'expectedImpact',
                  'idempotencyKey',
                  'message',
                  'pocketId',
                  'recommendedBudgetDelta',
                  'source',
                  'status'
                ],
                'type': 'object'
              },
              'type': 'array'
            },
            'executedAt': { 'minimum': 0, 'type': 'number' },
            'expectedImpact': { 'minimum': 0, 'type': 'number' },
            'failed': { 'minimum': 0, 'type': 'number' },
            'id': { 'minLength': 1, 'type': 'string' },
            'skipped': { 'minimum': 0, 'type': 'number' },
            'succeeded': { 'minimum': 0, 'type': 'number' },
            'total': { 'minimum': 0, 'type': 'number' }
          },
          'required': ['entries', 'executedAt', 'expectedImpact', 'failed', 'id', 'skipped', 'succeeded', 'total'],
          'type': 'object'
        },
        'type': 'array'
      },
      'currentState': {
        'additionalProperties': false,
        'properties': {
          'actionCounts': {
            'additionalProperties': false,
            'properties': {
              'cut': { 'minimum': 0, 'type': 'number' },
              'investigate': { 'minimum': 0, 'type': 'number' },
              'negotiate': { 'minimum': 0, 'type': 'number' },
              'scale': { 'minimum': 0, 'type': 'number' },
              'test': { 'minimum': 0, 'type': 'number' }
            },
            'required': ['cut', 'investigate', 'negotiate', 'scale', 'test'],
            'type': 'object'
          },
          'drilldownConfig': {},
          'drilldownScope': {},
          'expectedImpact': { 'minimum': 0, 'type': 'number' },
          'groupBy': { 'items': { 'type': 'string' }, 'type': 'array' },
          'loadedDateWindow': {
            'anyOf': [
              { 'type': 'null' },
              {
                'additionalProperties': false,
                'properties': {
                  'end': { 'type': ['number', 'null'] },
                  'start': { 'type': ['number', 'null'] }
                },
                'required': ['end', 'start'],
                'type': 'object'
              }
            ]
          },
          'pocketCount': { 'minimum': 0, 'type': 'number' },
          'recordCount': { 'minimum': 0, 'type': 'number' },
          'rejectCount': { 'minimum': 0, 'type': 'number' },
          'topActions': {
            'items': {
              'additionalProperties': false,
              'properties': {
                'action': { 'enum': ['cut', 'investigate', 'negotiate', 'scale', 'test'] },
                'campaignIds': { 'items': { 'type': 'string' }, 'type': 'array' },
                'confidence': { 'maximum': 1, 'minimum': 0, 'type': 'number' },
                'country': { 'minLength': 1, 'type': 'string' },
                'device': { 'type': ['string', 'null'] },
                'expectedImpact': { 'minimum': 0, 'type': 'number' },
                'graphPaths': { 'items': { 'minLength': 1, 'type': 'string' }, 'type': 'array' },
                'impactKind': { 'enum': ['gain', 'recover', 'resolve', 'save'] },
                'pocketId': { 'minLength': 1, 'type': 'string' },
                'reason': { 'minLength': 1, 'type': 'string' },
                'risk': { 'enum': ['high', 'low', 'medium'] },
                'score': { 'maximum': 1, 'minimum': 0, 'type': 'number' },
                'source': { 'type': ['string', 'null'] },
                'tier': { 'enum': ['poison', 'scale', 'uncertain', 'watchlist'] }
              },
              'required': [
                'action',
                'campaignIds',
                'confidence',
                'country',
                'device',
                'expectedImpact',
                'graphPaths',
                'impactKind',
                'pocketId',
                'reason',
                'risk',
                'score',
                'source',
                'tier'
              ],
              'type': 'object'
            },
            'type': 'array'
          }
        },
        'required': [
          'actionCounts',
          'drilldownConfig',
          'drilldownScope',
          'expectedImpact',
          'groupBy',
          'loadedDateWindow',
          'pocketCount',
          'recordCount',
          'rejectCount',
          'topActions'
        ],
        'type': 'object'
      },
      'jobs': {
        'items': {
          'oneOf': [
            {
              'additionalProperties': false,
              'properties': {
                'genConfig': {},
                'intervalMs': { 'minimum': 1, 'type': 'number' },
                'kind': { 'const': 'scheduled-ingest' },
                'nextRunAt': { 'type': ['number', 'null'] },
                'source': { 'const': 'sample-generator' },
                'status': { 'enum': ['paused', 'scheduled'] },
                'connectorState': {
                  'additionalProperties': false,
                  'properties': {
                    'lastMessage': { 'type': ['string', 'null'] },
                    'lastRunAt': { 'type': ['number', 'null'] },
                    'runCount': { 'minimum': 0, 'type': 'number' },
                    'status': { 'enum': ['error', 'idle', 'paused', 'running', 'scheduled'] }
                  },
                  'required': ['lastMessage', 'lastRunAt', 'runCount', 'status'],
                  'type': 'object'
                }
              },
              'required': ['connectorState', 'genConfig', 'intervalMs', 'kind', 'nextRunAt', 'source', 'status'],
              'type': 'object'
            },
            {
              'additionalProperties': false,
              'properties': {
                'artifactKeys': {
                  'items': [
                    { 'const': 'worker:fold' },
                    { 'const': 'worker:graph' },
                    { 'const': 'worker:vec' },
                    { 'const': 'worker:keyword' },
                    { 'const': 'worker:sample' },
                    { 'const': 'worker:loaded-date-window' },
                    { 'const': 'worker:meta' }
                  ],
                  'maxItems': 7,
                  'minItems': 7,
                  'type': 'array'
                },
                'kind': { 'const': 'durable-graph-vector-snapshot' },
                'retention': {
                  'additionalProperties': false,
                  'properties': {
                    'recordCap': { 'minimum': 0, 'type': 'number' },
                    'snapshotTtlMs': { 'minimum': 1, 'type': 'number' }
                  },
                  'required': ['recordCap', 'snapshotTtlMs'],
                  'type': 'object'
                },
                'snapshotStatus': {
                  'additionalProperties': false,
                  'properties': {
                    'expiresAt': { 'type': ['number', 'null'] },
                    'message': { 'type': ['string', 'null'] },
                    'savedAt': { 'type': ['number', 'null'] },
                    'stateVersion': { 'type': ['number', 'null'] },
                    'status': { 'enum': ['cleared', 'error', 'persisted', 'ready', 'restored'] }
                  },
                  'required': ['expiresAt', 'message', 'savedAt', 'stateVersion', 'status'],
                  'type': 'object'
                },
                'vectorCollection': { 'minLength': 1, 'type': 'string' }
              },
              'required': ['artifactKeys', 'kind', 'retention', 'snapshotStatus', 'vectorCollection'],
              'type': 'object'
            },
            {
              'additionalProperties': false,
              'properties': {
                'drilldownConfig': {},
                'drilldownScope': {},
                'kind': { 'const': 'profit-ledger-refresh' },
                'thresholds': {}
              },
              'required': ['drilldownConfig', 'drilldownScope', 'kind', 'thresholds'],
              'type': 'object'
            }
          ]
        },
        'type': 'array'
      },
      'requestVersion': { 'const': 'leadography.server-job-manifest.v2' }
    },
    'required': ['budgetActivations', 'budgetActivationRuns', 'currentState', 'jobs', 'requestVersion'],
    'title': 'Server Job Manifest',
    'type': 'object'
  } as const;

  const _validateFn = _ajv.compile(Schema);

  export function validate(value: unknown): value is Type {
    const result = _validateFn(value);
    return result;
  }

  export function serialize(value: Type): string {
    if (!validate(value)) {
      throw new Error('Invalid server job manifest.');
    }
    return JSON.stringify(value);
  }
}
