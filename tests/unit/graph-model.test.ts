import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { GraphBuffers } from '../../src/app/graph/GraphBuffers.js';
import { GraphModel } from '../../src/app/graph/GraphModel.js';
import type { Protocol } from '../../src/app/worker/protocol.js';

function makePocket(overrides: Partial<Protocol.GeoSegmentMetricsType> = {}): Protocol.GeoSegmentMetricsType {
  return {
    pocketId: 'pocket-1', tier: 'scale', count: 100,
    lat: 40.71, lng: -74.0, geoType: 'provided',
    h3Cell: 'dr5regegr', daypart: null, device: null,
    offer: null, page: null, source: null, score: 0.8, sampleIris: [],
    ...overrides,
  };
}

describe('GraphModel.fromPockets', () => {
  it('yields one node per plottable pocket and no edges', () => {
    const pockets = [
      makePocket({ pocketId: 'p1', lat: 40.71, lng: -74.0, geoType: 'provided' }),
      makePocket({ pocketId: 'p2', lat: 51.5, lng: -0.1, geoType: 'derived' }),
      makePocket({ pocketId: 'p3', lat: 35.0, lng: 139.0, geoType: 'none' }),
      makePocket({ pocketId: 'p4', lat: NaN, lng: 10.0, geoType: 'inferred' }),
    ];
    const model = GraphModel.fromPockets(pockets);
    assert.equal(model.nodes().length, 2);
    assert.equal(model.edges().length, 0);
  });
});

describe('GraphModel.merge', () => {
  it('deduplicates nodes by iri across two overlapping subgraphs', () => {
    const model = GraphModel.fromPockets([]);

    const subgraph1: Protocol.GraphSubgraphType = {
      depth: 1, nodesExplored: 2,
      nodes: [
        { iri: 'e1', class: 'urn:leadography:entity:lead', label: 'Lead One' },
        { iri: 'e2', class: 'urn:leadography:entity:click', label: 'Click Two' },
      ],
      edges: [
        { src: 'e1', dst: 'e2', predicate: 'urn:p:rel', predicateLabel: 'rel' },
      ],
    };
    model.merge(subgraph1);

    const subgraph2: Protocol.GraphSubgraphType = {
      depth: 1, nodesExplored: 2,
      nodes: [
        { iri: 'e1', class: 'urn:leadography:entity:lead', label: 'Lead One DUPLICATE' },
        { iri: 'e3', class: 'urn:leadography:entity:spend', label: 'Spend Three' },
      ],
      edges: [
        { src: 'e1', dst: 'e2', predicate: 'urn:p:rel', predicateLabel: 'rel' },
        { src: 'e2', dst: 'e3', predicate: 'urn:p:other', predicateLabel: 'other' },
      ],
    };
    model.merge(subgraph2);

    assert.equal(model.nodes().length, 3);
    assert.equal(model.edges().length, 2);

    const e1Node = model.nodes().find((n) => n.iri === 'e1');
    assert.ok(e1Node !== undefined);
    assert.equal(e1Node.label, 'Lead One');
  });

  it('keeps pocket kind when an entity has the same iri as an existing pocket anchor', () => {
    const model = GraphModel.fromPockets([
      makePocket({ pocketId: 'pocket-anchor', lat: 40.71, lng: -74.0, geoType: 'provided' }),
    ]);

    const subgraph: Protocol.GraphSubgraphType = {
      depth: 1, nodesExplored: 1,
      nodes: [
        { iri: 'pocket-anchor', class: 'urn:leadography:entity:lead', label: 'Should Not Replace' },
      ],
      edges: [],
    };
    model.merge(subgraph);

    const anchorNode = model.nodes().find((n) => n.iri === 'pocket-anchor');
    assert.ok(anchorNode !== undefined);
    assert.equal(anchorNode.kind, 'pocket');
  });
});

describe('GraphBuffers.buildFromModel', () => {
  it('produces links only for edges with both endpoints present (dangling edges skipped)', () => {
    const pockets = [
      makePocket({ pocketId: 'p1', lat: 40.71, lng: -74.0, geoType: 'provided' }),
      makePocket({ pocketId: 'p2', lat: 51.5, lng: -0.1, geoType: 'provided' }),
    ];
    const model = GraphModel.fromPockets(pockets);
    model.merge({
      depth: 1, nodesExplored: 1,
      nodes: [{ iri: 'e1', class: 'urn:leadography:entity:lead', label: 'Lead One' }],
      edges: [
        { src: 'p1', dst: 'e1', predicate: 'urn:p:rel', predicateLabel: 'rel' },
        { src: 'e1', dst: 'missing-iri', predicate: 'urn:p:dangling', predicateLabel: 'dangling' },
      ],
    });

    const result = GraphBuffers.buildFromModel(model);
    assert.equal(result.links.length, 2);
  });

  it('maps edge src/dst to correct node indices', () => {
    const pockets = [
      makePocket({ pocketId: 'p1', lat: 40.71, lng: -74.0, geoType: 'provided' }),
    ];
    const model = GraphModel.fromPockets(pockets);
    model.merge({
      depth: 1, nodesExplored: 1,
      nodes: [{ iri: 'e1', class: 'urn:leadography:entity:lead', label: 'Lead One' }],
      edges: [
        { src: 'p1', dst: 'e1', predicate: 'urn:p:rel', predicateLabel: 'rel' },
      ],
    });

    const result = GraphBuffers.buildFromModel(model);
    assert.equal(result.links.length, 2);
    assert.equal(result.links[0], 0);
    assert.equal(result.links[1], 1);
  });
});
