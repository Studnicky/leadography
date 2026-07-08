import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { GraphBuffers } from '../../src/app/graph/GraphBuffers.js';
import { GraphModel } from '../../src/app/graph/GraphModel.js';
import { AccessibleMapGraphColor } from '../../src/app/theme/AccessibleMapGraphColor.js';
import { CategoricalColor } from '../../src/app/theme/CategoricalColor.js';
import type { Protocol } from '../../src/app/worker/protocol.js';
import { OntologyPalette } from '../../src/app/vocab/OntologyPalette.js';
import { TierVocab } from '../../src/app/vocab/TierVocab.js';

function makePocket(overrides: Partial<Protocol.GeoSegmentMetricsType> = {}): Protocol.GeoSegmentMetricsType {
  return {
    pocketId: 'pocket-1', tier: 'scale', count: 100, country: 'US',
    lat: 40.71, lng: -74.0, geoType: 'provided',
    geohashCell: 'dr5regegr', daypart: null, device: null,
    campaignIds: [], offer: null, page: null, source: null, score: 0.8, sampleIris: [], sourceRows: [],
    ...overrides,
  };
}

/** Colors round-trip through a `Float32Array` — compare with a tolerance, not strict equality. */
function assertCloseRgba(actual: Float32Array, expected: readonly [number, number, number, number]): void {
  for (let i = 0; i < 4; i++) {
    const a = actual[i] ?? -1;
    const e = (expected[i] ?? 0) / 255;
    assert.ok(Math.abs(a - e) < 1e-5, `channel ${i}: expected ~${e}, got ${a}`);
  }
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
    assert.equal(model.nodes(pockets).length, 2);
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

    assert.equal(model.nodes([]).length, 3);
    assert.equal(model.edges().length, 2);

    const e1Node = model.nodes([]).find((n) => n.iri === 'e1');
    assert.ok(e1Node !== undefined);
    assert.equal(e1Node.label, 'Lead One DUPLICATE');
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

    const anchorNode = model.nodes([makePocket({ pocketId: 'pocket-anchor', lat: 40.71, lng: -74.0, geoType: 'provided' })]).find((n) => n.iri === 'pocket-anchor');
    assert.ok(anchorNode !== undefined);
    assert.equal(anchorNode.nodeType, 'pocket');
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

    const result = GraphBuffers.buildFromModel(model, pockets);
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

    const result = GraphBuffers.buildFromModel(model, pockets);
    assert.equal(result.links.length, 2);
    assert.equal(result.links[0], 0);
    assert.equal(result.links[1], 1);
  });
});

// ── F-M-3: node-type / tier color resolution ──────────────────────────────────
// Confirms the color pipeline that feeds Cosmos's `setPointColors` buffer
// (not just the legend) assigns distinct colors per node type and per tier —
// the reported "every node renders uniform red" symptom was actually the
// compounding of F-S-11 (every pocket scored the same poison tier) and F-M-4
// (no individual entity records were ever loaded to show the other 6
// node-type colors at all), not a broken color pipeline.

describe('GraphBuffers.buildFromModel — node-type/tier color resolution (F-M-3)', () => {

  it('assigns a distinct static color per entity class with no palette (null)', () => {
    const model = GraphModel.fromPockets([]);
    model.merge({
      depth: 1, nodesExplored: 6,
      nodes: [
        { iri: 'click-1', class: 'urn:leadography:entity:click', label: 'c1' },
        { iri: 'lead-1', class: 'urn:leadography:entity:lead', label: 'l1' },
        { iri: 'postback-1', class: 'urn:leadography:entity:postback', label: 'p1' },
        { iri: 'quality-1', class: 'urn:leadography:entity:quality', label: 'q1' },
        { iri: 'spend-1', class: 'urn:leadography:entity:spend', label: 's1' },
        { iri: 'campaign-1', class: 'urn:leadography:entity:campaign', label: 'ca1' },
      ],
      edges: [],
    });

    const result = GraphBuffers.buildFromModel(model, []);
    const colorsByIri = new Map<string, string>();
    result.meta.forEach((m, i) => {
      const rgba = [result.colors[i * 4], result.colors[i * 4 + 1], result.colors[i * 4 + 2], result.colors[i * 4 + 3]];
      colorsByIri.set(m.iri, rgba.join(','));
    });

    const distinctColors = new Set(colorsByIri.values());
    assert.equal(distinctColors.size, 6, `expected 6 distinct node-type colors, got ${distinctColors.size} (${[...distinctColors].join(' | ')})`);
  });

  it('resolves entity node colors from live seed-* entries, then normalizes for map contrast', () => {
    const model = GraphModel.fromPockets([]);
    model.merge({
      depth: 1, nodesExplored: 1,
      nodes: [{ iri: 'click-1', class: 'urn:leadography:entity:click', label: 'c1' }],
      edges: [],
    });

    const palette = {
      'seed-0': [1, 2, 3, 255] as [number, number, number, number],
      'seed-1': [250, 10, 10, 255] as [number, number, number, number],
    };
    const expected = AccessibleMapGraphColor.resolve(
      CategoricalColor.resolve('urn:leadography:entity:click', palette),
      AccessibleMapGraphColor.mapBackgrounds(palette)
    );

    const result = GraphBuffers.buildFromModel(model, [], palette);
    assertCloseRgba(result.colors.slice(0, 4), expected);
  });

  it('falls back to the default-seed cycle when the palette carries no seed-* entries (partial/legacy palette)', () => {
    const model = GraphModel.fromPockets([]);
    model.merge({
      depth: 1, nodesExplored: 1,
      nodes: [{ iri: 'quality-1', class: 'urn:leadography:entity:quality', label: 'q1' }],
      edges: [],
    });

    // Palette present, but carries no seed-* entries at all (e.g. a legacy artifact).
    const palette = { 'chart-1': [9, 9, 9, 255] as [number, number, number, number] };
    const expected = AccessibleMapGraphColor.resolve(
      CategoricalColor.resolve('urn:leadography:entity:quality', palette),
      AccessibleMapGraphColor.mapBackgrounds(palette)
    );

    const result = GraphBuffers.buildFromModel(model, [], palette);
    assertCloseRgba(result.colors.slice(0, 4), expected);
    // Both a seed-less palette and a null palette fall back to the same default-seed cycle.
    assert.deepEqual(
      expected,
      AccessibleMapGraphColor.resolve(
        CategoricalColor.resolve('urn:leadography:entity:quality', null),
        AccessibleMapGraphColor.mapBackgrounds(null)
      )
    );
  });

  it('resolves pocket tier colors from the live theme palette, then normalizes for map contrast', () => {
    const pockets = [
      makePocket({ pocketId: 'p1', tier: 'poison', lat: 40.71, lng: -74.0, geoType: 'provided' }),
    ];
    const model = GraphModel.fromPockets(pockets);

    const paletteColor: [number, number, number, number] = [7, 8, 9, 255];
    const palette = { 'tier-poison-base': paletteColor };
    const expected = AccessibleMapGraphColor.sequence([
      TierVocab.resolve('scale', palette),
      TierVocab.resolve('watchlist', palette),
      TierVocab.resolve('uncertain', palette),
      TierVocab.resolve('poison', palette)
    ], AccessibleMapGraphColor.mapBackgrounds(palette))[3]!;

    const result = GraphBuffers.buildFromModel(model, pockets, palette);
    assertCloseRgba(result.colors.slice(0, 4), expected);
  });

  it('every known ontology class resolves to a distinct color with a full 12-seed palette active (F-X-138: no single hue-rotated family)', () => {
    // A full 12-seed selection (ColorSeed.MAX_SEEDS) is the scenario the
    // system is meant to serve: every one of the 7 known ontology classes
    // should draw a genuinely distinct color, not a hue-rotated family off
    // one seed.
    const palette: Record<string, [number, number, number, number]> = {};
    for (let i = 0; i < 12; i++) {
      palette[`seed-${i}`] = [i * 30, 100, 200, 255];
    }

    const colors = OntologyPalette.all().map((e) => {return OntologyPalette.resolve(e.classIri, palette).join(',');});
    assert.equal(new Set(colors).size, colors.length, `expected all ${colors.length} ontology classes to resolve to distinct colors, got: ${colors.join(' | ')}`);
  });

  it('TierVocab.resolve returns the static fallback when palette is null', () => {
    assert.deepEqual(TierVocab.resolve('scale', null), TierVocab.get('scale').rgba);
  });

  it('OntologyPalette.resolve is deterministic for a null palette', () => {
    const a = OntologyPalette.resolve('urn:leadography:entity:spend', null);
    const b = OntologyPalette.resolve('urn:leadography:entity:spend', null);
    assert.deepEqual(a, b);
  });
});
