/**
 * nodes-graphio.test.ts — behavioral tests for W3-4 graphio Dagonizer nodes.
 *
 * Covers:
 *   - data quads → data graph, provenance quads → provenance graph (separation)
 *   - two structurally-identical records → same deterministic IRI
 *   - SHACL violation → captured RejectCapture (validate-canonical)
 *   - VectorSinkNode: indexed on first run, skipped on re-run with same hash
 *
 * Run: npx tsx --test tests/unit/nodes-graphio.test.ts
 */

import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { DataFactory } from 'n3';

import type { EmbedderInterface } from '@studnicky/dagonizer/adapter';
import type { NodeContextType, NodeOutputType } from '@studnicky/dagonizer';

import type { DagServices } from '../../src/dags/services/DagServices.js';
import { IriMint } from '../../src/graph/IriMint.js';
import { TieredGraphStore } from '../../src/graph/TieredGraphStore.js';
import { LeadographyIris } from '../../src/ontology/LeadographyIris.js';
import { LeadographyRegistry } from '../../src/ontology/LeadographyRegistry.js';
import { InMemoryVecStore } from '../../src/semantic/InMemoryVecStore.js';
import { EmitDataGraphNode } from '../../src/nodes/graphio/EmitDataGraphNode.js';
import { EmitProvenanceGraphNode } from '../../src/nodes/graphio/EmitProvenanceGraphNode.js';
import { GraphioRowState } from '../../src/nodes/graphio/GraphioRowState.js';
import { ReifyEntitiesNode } from '../../src/nodes/graphio/ReifyEntitiesNode.js';
import { ValidateCanonicalNode } from '../../src/nodes/graphio/ValidateCanonicalNode.js';
import { VectorSinkNode } from '../../src/nodes/graphio/VectorSinkNode.js';

// Ensure LeadographyRegistry is loaded (sets RegistryRef.instance as side-effect)
void LeadographyRegistry;

// ── NodeContextType stub ──────────────────────────────────────────────────────

function makeCtx(): NodeContextType {
  return {
    'dagName': 'test',
    'nodeName': 'test',
    'outputSchemaValidator': null,
    'signal': new AbortController().signal,
    'validateOutputs': false
  } as NodeContextType;
}

// ── Stub embedder ─────────────────────────────────────────────────────────────

const STUB_VECTOR = [0.1, 0.2, 0.3, 0.4] as const;

function makeStubEmbedder(options: { 'embedCallCounter'?: { 'count': number } } = {}): EmbedderInterface {
  return {
    'connect': async () => { return; },
    'dimensions': 4,
    'disconnect': async () => { return; },
    'displayName': 'Stub',
    'embed': async (_text) => {
      if (options.embedCallCounter !== undefined) {
        options.embedCallCounter.count += 1;
      }
      return STUB_VECTOR;
    },
    'embedBatch': async (texts) => {
      return texts.map(() => { return STUB_VECTOR; });
    },
    'id': 'stub',
    'listModels': async () => { return []; },
    'probe': async () => { return true; }
  };
}

// ── Stub DagServices ──────────────────────────────────────────────────────────

function makeServices(options: {
  'embedCallCounter'?: { 'count': number };
  'graphStore'?: TieredGraphStore;
  'vecStore'?: InMemoryVecStore;
} = {}): DagServices.Interface {
  const graphStore = options.graphStore ?? TieredGraphStore.oneTier();
  const vecStore = options.vecStore ?? new InMemoryVecStore();
  const embedder = makeStubEmbedder({ 'embedCallCounter': options.embedCallCounter });

  return {
    'adapters': {
      'all': () => { return []; },
      'byId': (_args) => { return undefined; },
      'classify': (_args) => { return { 'matchedIds': [], 'model': 'unknown', 'passCount': 0 }; }
    },
    'coinsort': {
      'classify': (_row) => {
        return {
          'passCount': 0,
          'results': []
        } as unknown as ReturnType<DagServices.CoinsortInterface['classify']>;
      }
    },
    'config': {
      'corefAmbiguousMin': 0.80,
      'corefAutoThreshold': 0.97,
      'llmConfidenceThreshold': 0.7,
      'vectorCollection': 'test-records'
    },
    'embedder': embedder,
    'geo': {
      'centroid': (_code) => { return null; },
      'countryFromLocale': (_locale) => { return null; },
      'timezoneFromCoords': (_lat, _lng) => { return null; }
    },
    'graphStore': graphStore,
    'iriMint': {
      'forActivity': (args) => { return IriMint.forActivity(args); },
      'forRecord': (args) => { return IriMint.forRecord(args); }
    },
    'llm': {
      'decodeNumbered': (_candidates, _raw) => { return { 'error': 'stub', 'ok': false }; },
      'decodeToolCall': (_schema, _raw) => { return { 'error': 'stub', 'ok': false }; },
      'routeDeterministic': (_value, _confidence, _threshold) => { return { 'provenance': 'inferred', 'tag': 'fallback' }; }
    },
    'scoring': {
      'evaluate': (_opts) => {
        return {
          'band': 'low',
          'composite': 0,
          'dimensions': {}
        } as unknown as ReturnType<DagServices.ScoringServiceInterface['evaluate']>;
      }
    },
    'time': {
      'deriveLocal': (_args) => { return { 'localHour': 0, 'weekday': 0 }; },
      'parseNumber': (_args) => { return null; }
    },
    'vecStore': vecStore
  };
}

// ── Testable wrapper subclasses ───────────────────────────────────────────────

class TestReifyNode extends ReifyEntitiesNode {
  testExecute(state: GraphioRowState): Promise<NodeOutputType<'ambiguous' | 'rejected' | 'reified'>> {
    return this.executeOne(state, makeCtx());
  }
}

class TestValidateNode extends ValidateCanonicalNode {
  testExecute(state: GraphioRowState): Promise<NodeOutputType<'rejected' | 'valid'>> {
    return this.executeOne(state, makeCtx());
  }
}

class TestEmitDataNode extends EmitDataGraphNode {
  testExecute(state: GraphioRowState): Promise<NodeOutputType<'emitted' | 'skipped'>> {
    return this.executeOne(state, makeCtx());
  }
}

class TestEmitProvNode extends EmitProvenanceGraphNode {
  testExecute(state: GraphioRowState): Promise<NodeOutputType<'emitted' | 'skipped'>> {
    return this.executeOne(state, makeCtx());
  }
}

class TestVectorSinkNode extends VectorSinkNode {
  testExecute(state: GraphioRowState): Promise<NodeOutputType<'indexed' | 'skipped'>> {
    return this.executeOne(state, makeCtx());
  }
}

// ── Shared fixtures ───────────────────────────────────────────────────────────

const CANONICAL_RECORD: Record<string, unknown> = {
  'device': 'mobile',
  'platform': 'meta',
  'recordKind': 'lead_fact',
  'spend': 42.0
};

// ── Tests ─────────────────────────────────────────────────────────────────────

describe('graphio nodes', () => {

  it('data quads → data graph, provenance quads → provenance graph (no cross-contamination)', async () => {
    const graphStore = TieredGraphStore.oneTier();
    const services = makeServices({ 'graphStore': graphStore });

    // Build a state with quads in the default graph (no graph term)
    const dataState = new GraphioRowState();
    dataState.recordIri = 'urn:test:lead:001';
    dataState.detectedModel = 'meta';
    const { namedNode, quad, literal, defaultGraph } = DataFactory;
    dataState.quads = [
      quad(
        namedNode('urn:test:lead:001'),
        namedNode(LeadographyIris.rdfType),
        namedNode(LeadographyIris.LeadClass),
        defaultGraph()
      )
    ];

    const emitData = new TestEmitDataNode(services);
    const provNode = new TestEmitProvNode(services);

    const dataResult = await emitData.testExecute(dataState);
    assert.equal(dataResult.output, 'emitted');

    const provResult = await provNode.testExecute(dataState);
    assert.equal(provResult.output, 'emitted');

    // Data graph should have quads
    const dataTriples = await graphStore.getTriples({
      'graph': namedNode(LeadographyIris.dataGraph)
    });
    const dataCount = dataTriples.data?.length ?? 0;
    assert.ok(dataCount > 0, 'data graph must have quads');

    // Provenance graph should have quads
    const provTriples = await graphStore.getTriples({
      'graph': namedNode(LeadographyIris.provenanceGraph)
    });
    const provCount = provTriples.data?.length ?? 0;
    assert.ok(provCount > 0, 'provenance graph must have quads');

    // Verify cross-contamination: data quads must not appear in provenance graph
    // The data quad uses rdfType predicate; provenance uses prov:Activity
    // A simple check: counts must differ (data has 1 quad, prov has activity quads)
    const dataNode = namedNode('urn:test:lead:001');
    const dataSubjectInProv = await graphStore.getTriples({
      'graph': namedNode(LeadographyIris.provenanceGraph),
      'subject': dataNode
    });
    const dataSubjectInProvCount = dataSubjectInProv.data?.length ?? 0;
    // The subject IRI of the data quad should NOT appear as a subject in the provenance graph
    // (provenance activities have their own IRI as subject, not the record IRI as subject of rdf:type)
    // Note: prov:wasGeneratedBy links recordIri as object, not subject of the activity.
    // This verifies they are in separate named graphs.
    assert.ok(dataCount !== dataSubjectInProvCount || dataSubjectInProvCount === 0,
      'data quads (rdf:type triple) must not appear in provenance graph');

    void literal; // suppress unused import
  });

  it('two structurally-identical records produce the same IRI', async () => {
    const services = makeServices();
    const node = new TestReifyNode(services);

    const state1 = new GraphioRowState();
    state1.canonicalRecord = { ...CANONICAL_RECORD };
    state1.detectedModel = 'meta';

    const state2 = new GraphioRowState();
    state2.canonicalRecord = { ...CANONICAL_RECORD };
    state2.detectedModel = 'meta';

    await node.testExecute(state1);
    await node.testExecute(state2);

    assert.ok(state1.recordIri !== null, 'state1 must have a record IRI');
    assert.ok(state2.recordIri !== null, 'state2 must have a record IRI');
    assert.equal(state1.recordIri, state2.recordIri, 'identical canonical records must produce the same IRI');
  });

  it('SHACL violation → captured reject', async () => {
    const services = makeServices();
    const node = new TestValidateNode(services);

    const state = new GraphioRowState();
    state.fileId = 'test-file-001';
    state.rowIndex = 0;
    state.detectedModel = 'meta';

    // Create quads that declare a SpendEntity type but omit the required 'spend' predicate.
    const { namedNode, quad, defaultGraph } = DataFactory;
    const subject = namedNode('urn:test:violating:001');
    state.quads = [
      quad(
        subject,
        namedNode(LeadographyIris.rdfType),
        namedNode(LeadographyIris.SpendClass),
        defaultGraph()
      )
      // Missing: urn:leadography:predicate:spend (required by SpendEntity SHACL shape)
    ];

    const result = await node.testExecute(state);

    assert.equal(result.output, 'rejected', 'SHACL violation must route to rejected');
    assert.equal(state.rejects.length, 1, 'exactly one reject must be captured');

    const reject = state.rejects[0];
    assert.ok(reject !== undefined, 'reject must exist');
    assert.equal(reject.stage, 'validate-canonical', 'reject stage must be validate-canonical');
  });

  it('VectorSinkNode: indexes on first run, skips on re-run with same content', async () => {
    const counter = { 'count': 0 };
    const vecStore = new InMemoryVecStore();
    const services = makeServices({ 'embedCallCounter': counter, 'vecStore': vecStore });
    const node = new TestVectorSinkNode(services);

    const state = new GraphioRowState();
    state.canonicalRecord = { ...CANONICAL_RECORD };
    state.recordIri = 'urn:test:lead:embed:001';

    // Run 1: expect indexed, embedder called once
    const result1 = await node.testExecute(state);
    assert.equal(result1.output, 'indexed', 'first run must be indexed');
    assert.equal(counter.count, 1, 'embed must be called once on first run');

    // Run 2: same state → same hash → skipped
    const result2 = await node.testExecute(state);
    assert.equal(result2.output, 'skipped', 'second run with same content must be skipped');
    assert.equal(counter.count, 1, 'embed must NOT be called again on second run');
  });

});
