import type { ModelPointMetaType } from '../../interfaces/ModelPointMetaType.js';
import type { Protocol } from '../worker/protocol.js';
import type { GraphModel } from './GraphModel.js';

import { LeadographyIris } from '../../ontology/LeadographyIris.js';
import { AccessibleMapGraphColor } from '../theme/AccessibleMapGraphColor.js';
import { CategoricalColor } from '../theme/CategoricalColor.js';
import { OntologyPalette } from '../vocab/OntologyPalette.js';
import { TierVocab } from '../vocab/TierVocab.js';

type ModelBuildResult = {
  readonly 'colors': Float32Array; readonly 'linkColors': Float32Array; readonly 'links': Float32Array;
  readonly 'meta': readonly ModelPointMetaType[]; readonly 'positions': Float32Array;
  readonly 'sizes': Float32Array;
};

const SPACE_SIZE = 4096;
const SIZE_MIN = 4;
const SIZE_MAX = 32;
const ENTITY_SIZE = 14;
const HUB_SIZE = 20;
const HUB_CLASSES: ReadonlySet<string> = new Set([
  LeadographyIris.CampaignClass,
  'urn:leadography:dimension:offer',
  'urn:leadography:dimension:page',
  'urn:leadography:dimension:source'
]);

function lngToX(lng: number): number { return ((lng + 180) / 360) * SPACE_SIZE; }
function latToY(lat: number): number { return (1 - (lat + 90) / 180) * SPACE_SIZE; }

/** Live theme palette's role-name → RGBA map (`PaletteArtifactType['rgba']`). */
type ResolvedPaletteType = Record<string, [number, number, number, number]>;

export class GraphBuffers {
  static buildFromModel(
    model: GraphModel,
    pockets: readonly Protocol.GeoSegmentMetricsType[],
    palette: ResolvedPaletteType | null = null
  ): ModelBuildResult {
    const allNodes = model.nodes(pockets);
    const n = allNodes.length;
    const positions = new Float32Array(n * 2);
    const colors = new Float32Array(n * 4);
    const sizes = new Float32Array(n);
    const meta: ModelPointMetaType[] = [];
    const iriToIndex = new Map<string, number>();
    const backgrounds = AccessibleMapGraphColor.mapBackgrounds(palette);
    const tierOrder: readonly (readonly [Protocol.LeadTierType, [number, number, number, number]])[] = [
      ['scale', TierVocab.resolve('scale', palette)],
      ['watchlist', TierVocab.resolve('watchlist', palette)],
      ['uncertain', TierVocab.resolve('uncertain', palette)],
      ['poison', TierVocab.resolve('poison', palette)]
    ];
    const tierDisplayColors = new Map<Protocol.LeadTierType, [number, number, number, number]>();
    const tierColors = AccessibleMapGraphColor.sequence(tierOrder.map((entry) => { const result = entry[1];
      return result; }), backgrounds);
    tierOrder.forEach((entry, index) => {
      tierDisplayColors.set(entry[0], tierColors[index] ?? entry[1]);
    });
    const classSeen = new Set<string>();
    const classIris: string[] = [];
    for (const node of allNodes) {
      if (node.nodeType === 'pocket' || classSeen.has(node.class)) { continue; }
      classSeen.add(node.class);
      classIris.push(node.class);
    }
    classIris.sort();
    const classColors = AccessibleMapGraphColor.sequence(classIris.map((classIri) => { const result = OntologyPalette.resolve(classIri, palette);
      return result; }), backgrounds);
    const classDisplayColors = new Map<string, [number, number, number, number]>();
    classIris.forEach((classIri, index) => {
      classDisplayColors.set(classIri, classColors[index] ?? OntologyPalette.resolve(classIri, palette));
    });
    const allEdges = model.edges();
    const predicateSeen = new Set<string>();
    const predicates: string[] = [];
    for (const edge of allEdges) {
      if (predicateSeen.has(edge.predicate)) { continue; }
      predicateSeen.add(edge.predicate);
      predicates.push(edge.predicate);
    }
    predicates.sort();
    const predicateColors = AccessibleMapGraphColor.sequence(predicates.map((predicate) => { const result = CategoricalColor.resolve(predicate, palette);
      return result; }), backgrounds);
    const predicateDisplayColors = new Map<string, [number, number, number, number]>();
    predicates.forEach((predicate, index) => {
      predicateDisplayColors.set(predicate, predicateColors[index] ?? CategoricalColor.resolve(predicate, palette));
    });

    let maxPocketCount = 0;
    for (const node of allNodes) {
      if (node.nodeType === 'pocket' && node.count > maxPocketCount) {
        maxPocketCount = node.count;
      }
    }

    for (let i = 0; i < n; i++) {
      const node = allNodes[i];
      if (node === undefined) {continue;}
      iriToIndex.set(node.iri, i);

      if (node.nodeType === 'pocket') {
        positions[i * 2] = lngToX(node.lng);
        positions[i * 2 + 1] = latToY(node.lat);
        const rgba = tierDisplayColors.get(node.tier) ?? TierVocab.resolve(node.tier, palette);
        colors[i * 4]     = rgba[0] / 255;
        colors[i * 4 + 1] = rgba[1] / 255;
        colors[i * 4 + 2] = rgba[2] / 255;
        colors[i * 4 + 3] = rgba[3] / 255;
        const ratio = maxPocketCount > 0 ? Math.sqrt(node.count / maxPocketCount) : 1;
        sizes[i] = SIZE_MIN + ratio * (SIZE_MAX - SIZE_MIN);
        meta.push({ 'iri': node.iri, 'label': node.label, 'nodeType': 'pocket', 'pocketId': node.pocketId, 'tier': node.tier });
      } else {
        positions[i * 2] = SPACE_SIZE / 2;
        positions[i * 2 + 1] = SPACE_SIZE / 2;
        const rgba = classDisplayColors.get(node.class) ?? OntologyPalette.resolve(node.class, palette);
        colors[i * 4]     = rgba[0] / 255;
        colors[i * 4 + 1] = rgba[1] / 255;
        colors[i * 4 + 2] = rgba[2] / 255;
        colors[i * 4 + 3] = rgba[3] / 255;
        sizes[i] = HUB_CLASSES.has(node.class) ? HUB_SIZE : ENTITY_SIZE;
        meta.push({ 'class': node.class, 'iri': node.iri, 'label': node.label, 'nodeType': 'entity' });
      }
    }

    const linkPairs: number[] = [];
    const linkColors: number[] = [];
    for (const edge of allEdges) {
      const srcIdx = iriToIndex.get(edge.src);
      const dstIdx = iriToIndex.get(edge.dst);
      if (srcIdx === undefined || dstIdx === undefined) {continue;}
      linkPairs.push(srcIdx, dstIdx);
      const rgba = predicateDisplayColors.get(edge.predicate) ?? CategoricalColor.resolve(edge.predicate, palette);
      linkColors.push(rgba[0] / 255, rgba[1] / 255, rgba[2] / 255, rgba[3] / 255);
    }

    return {
      'colors': colors,
      'linkColors': new Float32Array(linkColors),
      'links': new Float32Array(linkPairs),
      'meta': meta,
      'positions': positions,
      'sizes': sizes
    };
  }
}
