import { LeadographyIris } from '../../ontology/LeadographyIris.js';

type PaletteEntry = {
  'label': string;
  /** Fallback RGBA used when no live theme palette is supplied, or the palette lacks `roleKey`. */
  'rgba': [number, number, number, number];
  /** iridis chart-role token name (e.g. `'chart-1'`) this node type resolves to when a theme palette is available. */
  'roleKey': string;
};

const PALETTE_MAP: ReadonlyMap<string, PaletteEntry> = new Map([
  ['urn:leadography:dimension:offer', { 'label': 'Offer', 'rgba': [140, 200, 255, 240], 'roleKey': 'chart-1' }],
  [LeadographyIris.CampaignClass, { 'label': 'Campaign', 'rgba': [255, 200,   0, 240], 'roleKey': 'chart-2' }],
  [LeadographyIris.ClickClass,    { 'label': 'Click', 'rgba': [  0, 210, 230, 220], 'roleKey': 'chart-3'    }],
  [LeadographyIris.LeadClass,     { 'label': 'Lead', 'rgba': [180, 100, 255, 220], 'roleKey': 'chart-4'     }],
  [LeadographyIris.PostbackClass, { 'label': 'Postback', 'rgba': [100, 235, 100, 220], 'roleKey': 'chart-5' }],
  [LeadographyIris.QualityClass,  { 'label': 'Quality', 'rgba': [255, 100, 180, 220], 'roleKey': 'chart-6'  }],
  [LeadographyIris.SpendClass,    { 'label': 'Spend', 'rgba': [255, 160,  40, 220], 'roleKey': 'chart-7'    }]
]);

const UNKNOWN_ENTRY: PaletteEntry = { 'label': 'Unknown', 'rgba': [160, 160, 160, 180], 'roleKey': 'foreground-faint' };

/** Live theme palette's role-name → RGBA map (`PaletteArtifactType['rgba']`), narrowed to avoid a theme-module import here. */
type ResolvedPaletteType = Record<string, [number, number, number, number]>;

export class OntologyPalette {
  static get(classIri: string): PaletteEntry {
    return PALETTE_MAP.get(classIri) ?? UNKNOWN_ENTRY;
  }

  static all(): readonly (PaletteEntry & { 'classIri': string })[] {
    const result = Array.from(PALETTE_MAP.entries()).map(([classIri, entry]) => {return { 'classIri': classIri, ...entry };});
    return result;
  }

  /**
   * Resolve a node-type's RGBA from the live theme palette when available
   * (keyed by the entry's `roleKey`, e.g. `chart-3`), falling back to the
   * static `rgba` when `palette` is null or lacks that role — so the graph
   * repaints with the active theme like the map already does via
   * `LeadoLayerFactory`, without ever rendering an undefined color.
   */
  static resolve(classIri: string, palette: ResolvedPaletteType | null): [number, number, number, number] {
    const entry = OntologyPalette.get(classIri);
    if (palette === null) { return entry.rgba; }
    return palette[entry.roleKey] ?? entry.rgba;
  }
}
