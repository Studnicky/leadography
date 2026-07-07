import assert from 'node:assert/strict';
import { test } from 'node:test';

import type { GeoSegmentMetrics } from '../../src/dags/state/GeoSegmentMetrics.js';

import { FinalizeDerivedStateJob } from '../../src/orchestration/FinalizeDerivedStateJob.js';

function buildBucket(
  dimensionKey: GeoSegmentMetrics.DimensionKeyType,
  sampleIris: string[]
): GeoSegmentMetrics.Type {
  return {
    'attributedSpend': null,
    'clickSeries': [],
    'counters': {
      'approvalLatencyCount': 0,
      'approvalLatencyMsSum': 0,
      'approvedCount': 0,
      'clickCount': 0,
      'complaintCount': 0,
      'duplicateCount': 0,
      'leadCount': 0,
      'payout': 0,
      'postbackCount': 0,
      'refundValue': 0,
      'rejectedCount': 0,
      'reportedConversions': 0,
      'revenue': 0,
      'saleValue': 0,
      'spend': 0,
      'totalCount': 1,
      'unsubscribeCount': 0,
      'validContactCount': 0
    },
    'cplSeries': [],
    'dimensionKey': dimensionKey,
    'facets': {
      'offerIds': [],
      'regions': []
    },
    'metrics': {
      'approvedLeadRate': null,
      'confidence': null,
      'cpl': null,
      'margin': 0,
      'revenuePerLead': null,
      'signals': null,
      'tier': null,
      'trafficQuality': null
    },
    'platforms': [],
    'sampleIris': sampleIris,
    'sourceRows': [],
    'updatedAt': 0
  };
}

test('FinalizeDerivedStateJob preserves untouched pocket record arrays while recomputing touched pockets', () => {
  const existingTouchedRecord = {
    'country': 'US',
    'geohash': 'abc',
    'localHour': 3,
    'page': null,
    'sourceFileId': 'file-0',
    'sourceRowNumber': 0
  };
  const touchedRecord = {
    'country': 'US',
    'geohash': 'abc',
    'localHour': 3,
    'page': null,
    'sourceFileId': 'file-1',
    'sourceRowNumber': 1
  };
  const untouchedRecord = {
    'country': 'CA',
    'geohash': 'def',
    'localHour': 7,
    'page': null,
    'sourceFileId': 'file-2',
    'sourceRowNumber': 2
  };
  const existingTouchedPocketRecords = [existingTouchedRecord];
  const untouchedPocketRecords = [untouchedRecord];

  const result = FinalizeDerivedStateJob.run({
    'candidateSampleRecords': [touchedRecord],
    'existingSampleRecordIds': new Set<string>(),
    'existingSampleRecordIriIndex': new Map<string, { 'lat': number; 'lng': number; 'pocketId': string }>(),
    'existingSampleRecordPocketIriIndex': new Map<string, ReadonlySet<string>>(),
    'existingSampleRecordPocketRecordsIndex': new Map<string, GeoSegmentMetrics.SampleRecordsType>([
      ['touched-pocket', existingTouchedPocketRecords],
      ['untouched-pocket', untouchedPocketRecords]
    ]),
    'existingSampleRecords': [existingTouchedRecord, untouchedRecord],
    'metrics': {
      'touched-pocket': buildBucket({
        'country': 'US',
        'daypart': 3,
        'device': null,
        'geohash': 'abc',
        'page': null
      }, [])
    },
    'pocketIds': new Set(['touched-pocket']),
    'recordClamp': 10
  });

  assert.equal(
    result.sampleRecordIndexCommitPlan.nextSampleRecordPocketRecordsIndex.get('untouched-pocket'),
    untouchedPocketRecords
  );
  assert.deepEqual(
    result.sampleRecordIndexCommitPlan.nextSampleRecordPocketRecordsIndex.get('touched-pocket'),
    [existingTouchedRecord, touchedRecord]
  );
});

test('FinalizeDerivedStateJob rebuilds all pocket record buckets when clamp eviction occurs', () => {
  const evictedRecord = {
    'country': 'CA',
    'geohash': 'def',
    'localHour': 7,
    'page': null,
    'sourceFileId': 'file-2',
    'sourceRowNumber': 2
  };
  const retainedRecord = {
    'country': 'US',
    'geohash': 'abc',
    'localHour': 3,
    'page': null,
    'sourceFileId': 'file-1',
    'sourceRowNumber': 1
  };
  const untouchedPocketRecords = [evictedRecord];

  const result = FinalizeDerivedStateJob.run({
    'candidateSampleRecords': [],
    'existingSampleRecordIds': new Set<string>(),
    'existingSampleRecordIriIndex': new Map<string, { 'lat': number; 'lng': number; 'pocketId': string }>(),
    'existingSampleRecordPocketIriIndex': new Map<string, ReadonlySet<string>>(),
    'existingSampleRecordPocketRecordsIndex': new Map<string, GeoSegmentMetrics.SampleRecordsType>([
      ['touched-pocket', [retainedRecord]],
      ['untouched-pocket', untouchedPocketRecords]
    ]),
    'existingSampleRecords': [evictedRecord, retainedRecord],
    'metrics': {
      'touched-pocket': buildBucket({
        'country': 'US',
        'daypart': 3,
        'device': null,
        'geohash': 'abc',
        'page': null
      }, []),
      'untouched-pocket': buildBucket({
        'country': 'CA',
        'daypart': 7,
        'device': null,
        'geohash': 'def',
        'page': null
      }, [])
    },
    'pocketIds': new Set(['touched-pocket']),
    'recordClamp': 1
  });

  assert.equal(result.sampleRecordCommitPlan.evictedSampleRecords.length, 1);
  assert.equal(
    result.sampleRecordIndexCommitPlan.nextSampleRecordPocketRecordsIndex.get('untouched-pocket'),
    undefined
  );
  assert.deepEqual(
    result.sampleRecordIndexCommitPlan.nextSampleRecordPocketRecordsIndex.get('touched-pocket'),
    [retainedRecord]
  );
});

test('FinalizeDerivedStateJob output is unchanged by derived bucket metrics mutations', () => {
  const touchedRecord = {
    'country': 'US',
    'geohash': 'abc',
    'localHour': 3,
    'page': null,
    'sourceFileId': 'file-1',
    'sourceRowNumber': 1
  };
  const baseBucket = buildBucket({
    'country': 'US',
    'daypart': 3,
    'device': null,
    'geohash': 'abc',
    'page': null
  }, ['iri:1']);
  const rescoredBucket = {
    ...baseBucket,
    'attributedSpend': 42,
    'metrics': {
      ...baseBucket.metrics,
      'cpl': 12,
      'margin': 7,
      'tier': 'scale'
    }
  } satisfies GeoSegmentMetrics.Type;

  const run = (bucket: GeoSegmentMetrics.Type) => {
    return FinalizeDerivedStateJob.run({
      'candidateSampleRecords': [touchedRecord],
      'existingSampleRecordIds': new Set<string>(),
      'existingSampleRecordIriIndex': new Map<string, { 'lat': number; 'lng': number; 'pocketId': string }>(),
      'existingSampleRecordPocketIriIndex': new Map<string, ReadonlySet<string>>(),
      'existingSampleRecordPocketRecordsIndex': new Map<string, GeoSegmentMetrics.SampleRecordsType>(),
      'existingSampleRecords': [],
      'metrics': { 'touched-pocket': bucket },
      'pocketIds': new Set(['touched-pocket']),
      'recordClamp': 10
    });
  };

  assert.deepEqual(
    run(baseBucket),
    run(rescoredBucket),
    'sample derivation must depend on pocket identity/sample membership, not derived spend-score fields'
  );
});
