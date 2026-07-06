import { LeadographyIris } from '../../ontology/LeadographyIris.js';
import { CategoricalColor } from '../theme/CategoricalColor.js';

type PaletteEntry = {
  'label': string;
};

const PALETTE_MAP: ReadonlyMap<string, PaletteEntry> = new Map([
  ['urn:leadography:dimension:offer', { 'label': 'Offer' }],
  ['urn:leadography:dimension:page', { 'label': 'Page' }],
  ['urn:leadography:dimension:source', { 'label': 'Source' }],
  [LeadographyIris.CampaignClass, { 'label': 'Campaign' }],
  [LeadographyIris.ClickClass,    { 'label': 'Click' }],
  [LeadographyIris.LeadClass,     { 'label': 'Lead' }],
  [LeadographyIris.PostbackClass, { 'label': 'Postback' }],
  [LeadographyIris.QualityClass,  { 'label': 'Quality' }],
  [LeadographyIris.SpendClass,    { 'label': 'Spend' }]
]);

const UNKNOWN_ENTRY: PaletteEntry = { 'label': 'Unknown' };
/** Static fallback for the 'unknown' decode-failure sentinel — a neutral, non-categorical gray so it never reads as a real ontology class. */
const UNKNOWN_FALLBACK_RGBA: [number, number, number, number] = [160, 160, 160, 180];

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
   * Resolves a node class's RGBA via `CategoricalColor`, so every ontology
   * class draws from the full active seed range (not just one hue-rotated
   * family) and stays consistent with any other visualization coloring the
   * same class IRI. The 'unknown' decode-failure sentinel is deliberately
   * excluded — it's not a real ontology class, so it stays a fixed neutral
   * gray (sourced from the live `foreground-faint` role when available)
   * rather than cycling through seeds like a genuine category would.
   */
  static resolve(classIri: string, palette: ResolvedPaletteType | null): [number, number, number, number] {
    if (!PALETTE_MAP.has(classIri)) {
      return palette?.['foreground-faint'] ?? UNKNOWN_FALLBACK_RGBA;
    }
    return CategoricalColor.resolve(classIri, palette);
  }
}
