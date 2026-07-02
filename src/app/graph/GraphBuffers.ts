import type { ModelPointMetaType } from '../../interfaces/ModelPointMetaType.js';
import type { GraphModel } from './GraphModel.js';

import { LeadographyIris } from '../../ontology/LeadographyIris.js';
import { OntologyPalette } from '../vocab/OntologyPalette.js';
import { TierVocab } from '../vocab/TierVocab.js';

type ModelBuildResult = {
  readonly 'colors': Float32Array; readonly 'links': Float32Array;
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
  'urn:leadography:dimension:offer'
]);

function lngToX(lng: number): number { return ((lng + 180) / 360) * SPACE_SIZE; }
function latToY(lat: number): number { return (1 - (lat + 90) / 180) * SPACE_SIZE; }

/** Live theme palette's role-name → RGBA map (`PaletteArtifactType['rgba']`). */
type ResolvedPaletteType = Record<string, [number, number, number, number]>;

export class GraphBuffers {
  static buildFromModel(model: GraphModel, palette: ResolvedPaletteType | null = null): ModelBuildResult {
    const allNodes = model.nodes();
    const n = allNodes.length;
    const positions = new Float32Array(n * 2);
    const colors = new Float32Array(n * 4);
    const sizes = new Float32Array(n);
    const meta: ModelPointMetaType[] = [];
    const iriToIndex = new Map<string, number>();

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
        const rgba = TierVocab.resolve(node.tier, palette);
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
        const rgba = OntologyPalette.resolve(node.class, palette);
        colors[i * 4]     = rgba[0] / 255;
        colors[i * 4 + 1] = rgba[1] / 255;
        colors[i * 4 + 2] = rgba[2] / 255;
        colors[i * 4 + 3] = rgba[3] / 255;
        sizes[i] = HUB_CLASSES.has(node.class) ? HUB_SIZE : ENTITY_SIZE;
        meta.push({ 'class': node.class, 'iri': node.iri, 'label': node.label, 'nodeType': 'entity' });
      }
    }

    const linkPairs: number[] = [];
    for (const edge of model.edges()) {
      const srcIdx = iriToIndex.get(edge.src);
      const dstIdx = iriToIndex.get(edge.dst);
      if (srcIdx === undefined || dstIdx === undefined) {continue;}
      linkPairs.push(srcIdx, dstIdx);
    }

    return { 'colors': colors, 'links': new Float32Array(linkPairs), 'meta': meta, 'positions': positions, 'sizes': sizes };
  }
}
