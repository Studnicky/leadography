/**
 * RecordTypeClass — recordType string → ontology class IRI lookup.
 *
 * Mirrors `GraphQuery.ts`'s private `CLASS_BY_RECORD_TYPE` map (that module
 * doesn't export it) so callers outside `GraphQuery.ts` — the query-graph
 * worker handler (F-Y-13a) — can resolve a Myrm-facing `entityType` string to
 * the `rdf:type` IRI stored on each entity in the data graph.
 *
 * @module
 */

import { LeadographyIris } from './LeadographyIris.js';

const BY_RECORD_TYPE: ReadonlyMap<string, string> = new Map([
  ['campaign_fact', LeadographyIris.CampaignClass],
  ['click_fact', LeadographyIris.ClickClass],
  ['lead_fact', LeadographyIris.LeadClass],
  ['postback_fact', LeadographyIris.PostbackClass],
  ['quality_fact', LeadographyIris.QualityClass],
  ['spend_fact', LeadographyIris.SpendClass]
]);

export namespace RecordTypeClass {
  /** Resolve a recordType string (e.g. `'click_fact'`) to its ontology class IRI, or null if unrecognized. */
  export function resolve(recordType: string): string | null {
    return BY_RECORD_TYPE.get(recordType) ?? null;
  }
}
