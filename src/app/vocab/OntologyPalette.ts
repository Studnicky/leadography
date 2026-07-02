import { LeadographyIris } from '../../ontology/LeadographyIris.js';

type PaletteEntry = { 'label': string; 'rgba': [number, number, number, number]; };

const PALETTE_MAP: ReadonlyMap<string, PaletteEntry> = new Map([
  ['urn:leadography:dimension:offer', { 'label': 'Offer', 'rgba': [140, 200, 255, 240] }],
  [LeadographyIris.CampaignClass, { 'label': 'Campaign', 'rgba': [255, 200,   0, 240] }],
  [LeadographyIris.ClickClass,    { 'label': 'Click', 'rgba': [  0, 210, 230, 220]    }],
  [LeadographyIris.LeadClass,     { 'label': 'Lead', 'rgba': [180, 100, 255, 220]     }],
  [LeadographyIris.PostbackClass, { 'label': 'Postback', 'rgba': [100, 235, 100, 220] }],
  [LeadographyIris.QualityClass,  { 'label': 'Quality', 'rgba': [255, 100, 180, 220]  }],
  [LeadographyIris.SpendClass,    { 'label': 'Spend', 'rgba': [255, 160,  40, 220]    }]
]);

const UNKNOWN_ENTRY: PaletteEntry = { 'label': 'Unknown', 'rgba': [160, 160, 160, 180] };

export class OntologyPalette {
  static get(classIri: string): PaletteEntry {
    return PALETTE_MAP.get(classIri) ?? UNKNOWN_ENTRY;
  }

  static all(): readonly (PaletteEntry & { 'classIri': string })[] {
    const result = Array.from(PALETTE_MAP.entries()).map(([classIri, entry]) => {return { 'classIri': classIri, ...entry };});
    return result;
  }
}
