/**
 * Unit tests for MyrmCapabilityExecutor's trace-lineage and provenance handlers.
 */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import type { Protocol } from '../../src/app/worker/protocol.js';

import { MyrmCapabilityExecutor } from '../../src/app/myrm/MyrmCapabilityExecutor.js';
import { MyrmState } from '../../src/app/myrm/MyrmState.js';
import { ConfigEntity } from '../../src/schemas/config/ConfigEntity.js';

function makePocket(overrides: Partial<Protocol.GeoSegmentMetricsType>): Protocol.GeoSegmentMetricsType {
  return {
    'count': 10,
    'daypart': null,
    'device': null,
    'geoType': 'derived',
    'h3Cell': '8928308280fffff',
    'lat': 32.7767,
    'lng': -96.797,
    'offer': null,
    'page': null,
    'pocketId': 'geo:us:tx:dallas',
    'sampleIris': ['urn:leadography:record:click:abc123'],
    'score': 0.9,
    'source': null,
    'tier': 'scale',
    ...overrides
  };
}

function makeState(pockets: Protocol.GeoSegmentMetricsType[]): MyrmState {
  return MyrmState.create({
    'anomalies': [],
    'config': ConfigEntity.CONFIG_DEFAULTS,
    'conversation': [],
    'pockets': pockets,
    'question': 'test question'
  });
}

type LineageCallType = { 'entityIri': string };

function makeDeps(overrides?: {
  'lineageResult'?: Protocol.LineageResultMsgType;
  'onLineage'?: (args: LineageCallType) => void;
  'queryResult'?: Protocol.QueryResultMsgType;
}): {
  'llm': { 'chat': () => Promise<never> };
  'lookup': () => null;
  'makeQueryId': () => string;
  'queryClient': {
    'explainBadData': () => Promise<never>;
    'graph': () => Promise<never>;
    'insight': () => Promise<never>;
    'insightList': () => Promise<never>;
    'lineage': (args: LineageCallType) => Promise<Protocol.LineageResultMsgType>;
    'query': () => Promise<Protocol.QueryResultMsgType>;
    'semantic': () => Promise<never>;
  };
} {
  const lineageResult: Protocol.LineageResultMsgType = overrides?.lineageResult ?? {
    'entries': [],
    'queryId': 'q1',
    'type': 'lineage:result'
  };
  const queryResult: Protocol.QueryResultMsgType = overrides?.queryResult ?? {
    'payload': null,
    'queryId': 'q1',
    'type': 'query:result'
  };
  return {
    'llm': { 'chat': () => { return Promise.reject(new Error('not implemented')); } },
    'lookup': () => { return null; },
    'makeQueryId': () => { return 'q1'; },
    'queryClient': {
      'explainBadData': () => { return Promise.reject(new Error('not implemented')); },
      'graph': () => { return Promise.reject(new Error('not implemented')); },
      'insight': () => { return Promise.reject(new Error('not implemented')); },
      'insightList': () => { return Promise.reject(new Error('not implemented')); },
      'lineage': (args: LineageCallType) => {
        overrides?.onLineage?.(args);
        return Promise.resolve(lineageResult);
      },
      'query': () => { return Promise.resolve(queryResult); },
      'semantic': () => { return Promise.reject(new Error('not implemented')); }
    }
  };
}

describe('MyrmCapabilityExecutor trace-lineage', () => {
  it('resolves entityIri from pocketId via sampleIris[0]', async () => {
    const executor = new MyrmCapabilityExecutor();
    const pockets = [makePocket({ 'pocketId': 'geo:us:tx:dallas', 'sampleIris': ['urn:leadography:record:click:resolved'] })];
    const state = makeState(pockets);
    let capturedArgs: LineageCallType | null = null;
    const deps = makeDeps({
      'onLineage': (args) => { capturedArgs = args; },
      'lineageResult': {
        'entries': [{ 'iri': 'urn:leadography:record:click:other', 'relation': 'identity' }],
        'queryId': 'q1',
        'type': 'lineage:result'
      }
    });

    const result = await executor.execute('trace-lineage', { 'pocketId': 'geo:us:tx:dallas' }, state, deps);

    assert.deepStrictEqual(capturedArgs, { 'entityIri': 'urn:leadography:record:click:resolved' });
    assert.ok(result.includes('urn:leadography:record:click:resolved'));
    assert.ok(result.includes('identity cluster'));
  });

  it('returns a not-found message for an unknown pocketId', async () => {
    const executor = new MyrmCapabilityExecutor();
    const state = makeState([makePocket({ 'pocketId': 'geo:us:tx:dallas' })]);
    const deps = makeDeps();

    const result = await executor.execute('trace-lineage', { 'pocketId': 'geo:us:ca:sf' }, state, deps);

    assert.strictEqual(result, 'trace-lineage: pocket geo:us:ca:sf not found');
  });

  it('returns a no-samples message for a pocket with empty sampleIris', async () => {
    const executor = new MyrmCapabilityExecutor();
    const state = makeState([makePocket({ 'pocketId': 'geo:us:tx:dallas', 'sampleIris': [] })]);
    const deps = makeDeps();

    const result = await executor.execute('trace-lineage', { 'pocketId': 'geo:us:tx:dallas' }, state, deps);

    assert.strictEqual(result, 'trace-lineage: pocket geo:us:tx:dallas has no sample records to trace');
  });

  it('still accepts an explicit entityIri (backward compatible)', async () => {
    const executor = new MyrmCapabilityExecutor();
    const state = makeState([]);
    let capturedArgs: LineageCallType | null = null;
    const deps = makeDeps({ 'onLineage': (args) => { capturedArgs = args; } });

    await executor.execute('trace-lineage', { 'entityIri': 'urn:leadography:record:click:direct' }, state, deps);

    assert.deepStrictEqual(capturedArgs, { 'entityIri': 'urn:leadography:record:click:direct' });
  });

  it('returns a missing-args message when neither entityIri nor pocketId is given', async () => {
    const executor = new MyrmCapabilityExecutor();
    const state = makeState([]);
    const deps = makeDeps();

    const result = await executor.execute('trace-lineage', {}, state, deps);

    assert.strictEqual(result, 'trace-lineage: missing entityIri or pocketId arg');
  });
});

describe('MyrmCapabilityExecutor provenance', () => {
  it('renders a full structural summary with a multi-source breakdown, no raw JSON truncation', async () => {
    const executor = new MyrmCapabilityExecutor();
    const state = makeState([]);
    const payload: Protocol.EvidencePayloadType = {
      'confidence': 0.876,
      'inputs': { 'platform': 'everflow, google' },
      'lat': 32.7767,
      'lng': -96.797,
      'pocketId': 'geo:us:tx:dallas',
      'sampleSize': 42,
      'thresholdCrossed': 'scaleFloor',
      'tier': 'scale'
    };
    const deps = makeDeps({
      'queryResult': { 'payload': payload, 'queryId': 'q1', 'type': 'query:result' }
    });

    const result = await executor.execute('provenance', { 'pocketId': 'geo:us:tx:dallas' }, state, deps);

    assert.ok(result.includes('sources (2): everflow, google'));
    assert.ok(result.includes('tier=scale'));
    assert.ok(result.includes('confidence=0.876'));
    assert.ok(result.includes('sampleSize=42'));
    assert.ok(!result.includes('{'));
    assert.ok(!result.includes('JSON'));
  });
});
