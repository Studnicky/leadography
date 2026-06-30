/**
 * ProjectEnrichmentNode — appends enrichment-derived quads to the record's
 * quad buffer before the graphio chain emits them to the data graph.
 *
 * Runs in the `normalize-record` sub-DAG between `run-enrich` and
 * `run-graphio`. By this point `NormalizeFlowState.enrichment` is populated
 * with derived/inferred values (localHour, centroid lat/lng, derived country,
 * timezone, weekday) and `NormalizeFlowState.recordIri` holds the minted IRI.
 *
 * Fields always projected (always derived, never verbatim in canonical):
 *   - localHour  (xsd:integer)
 *   - weekday    (xsd:integer)
 *
 * Fields projected only when NOT 'provided' from the source adapter — i.e.
 * when the value was derived or inferred and not already emitted by
 * `ProjectQuadsNode` from the entity schema:
 *   - latitude   (xsd:decimal) — inferred from country centroid
 *   - longitude  (xsd:decimal) — inferred from country centroid
 *   - country    (string literal) — derived from coordinates
 *   - timezone   (string literal) — derived from coordinates
 *
 * N3 deduplicates identical quads, so any overlap with canonical projections
 * is harmless.
 *
 * @module
 */

import type { NodeContextType, NodeOutputType } from '@studnicky/dagonizer';

import { NodeOutputBuilder, ScalarNode } from '@studnicky/dagonizer';
import { DataFactory } from 'n3';

import type { NormalizeFlowState } from '../normalize/NormalizeFlowState.js';

import { LeadographyIris } from '../../ontology/LeadographyIris.js';

type Output = 'projected' | 'skipped';

// ── Pre-built predicate and datatype NamedNodes ───────────────────────────────

const DATA_GRAPH = DataFactory.namedNode(LeadographyIris.dataGraph);
const LOCAL_HOUR_PRED = DataFactory.namedNode(LeadographyIris.localHourPred);
const WEEKDAY_PRED = DataFactory.namedNode(LeadographyIris.localWeekdayPred);
const LAT_PRED = DataFactory.namedNode(LeadographyIris.latitudePred);
const LNG_PRED = DataFactory.namedNode(LeadographyIris.longitudePred);
const COUNTRY_PRED = DataFactory.namedNode(LeadographyIris.countryPred);
const TIMEZONE_PRED = DataFactory.namedNode(LeadographyIris.timezonePred);
const GEOHASH_PRED = DataFactory.namedNode(LeadographyIris.geohashPred);
const XSD_INTEGER = DataFactory.namedNode(`${LeadographyIris.XSD}integer`);
const XSD_DECIMAL = DataFactory.namedNode(`${LeadographyIris.XSD}decimal`);

// ── Node ─────────────────────────────────────────────────────────────────────

export class ProjectEnrichmentNode extends ScalarNode<NormalizeFlowState, Output> {
  override readonly name = 'project-enrichment';
  override readonly outputs: readonly Output[] = ['projected', 'skipped'];

  override get outputSchema(): Record<Output, { 'type': 'object' }> {
    return {
      'projected': { 'type': 'object' },
      'skipped': { 'type': 'object' }
    };
  }

  protected override async executeOne(
    state: NormalizeFlowState,
    _context: NodeContextType
  ): Promise<NodeOutputType<Output>> {
    await Promise.resolve();

    const { enrichment, recordIri } = state;

    if (enrichment === null || recordIri === null) {
      return NodeOutputBuilder.of('skipped');
    }

    const subject = DataFactory.namedNode(recordIri);
    const prov = enrichment.provenance;

    // localHour — always derived from epochMs + timezone offset
    if (enrichment.localHour !== null) {
      state.quads.push(
        DataFactory.quad(subject, LOCAL_HOUR_PRED, DataFactory.literal(String(enrichment.localHour), XSD_INTEGER), DATA_GRAPH)
      );
    }

    // weekday — always derived
    if (enrichment.weekday !== null) {
      state.quads.push(
        DataFactory.quad(subject, WEEKDAY_PRED, DataFactory.literal(String(enrichment.weekday), XSD_INTEGER), DATA_GRAPH)
      );
    }

    // latitude — project only when enrichment-inferred (centroid), not when provided by adapter
    if (enrichment.lat !== null && prov['lat']?.provenanceType !== 'provided') {
      state.quads.push(
        DataFactory.quad(subject, LAT_PRED, DataFactory.literal(String(enrichment.lat), XSD_DECIMAL), DATA_GRAPH)
      );
    }

    // longitude — same rule as latitude
    if (enrichment.lng !== null && prov['lng']?.provenanceType !== 'provided') {
      state.quads.push(
        DataFactory.quad(subject, LNG_PRED, DataFactory.literal(String(enrichment.lng), XSD_DECIMAL), DATA_GRAPH)
      );
    }

    // country — project only when derived from coordinates, not when provided by adapter
    if (enrichment.country !== null && prov['country']?.provenanceType !== 'provided') {
      state.quads.push(
        DataFactory.quad(subject, COUNTRY_PRED, DataFactory.literal(enrichment.country), DATA_GRAPH)
      );
    }

    // timezone — project only when derived from coordinates
    if (enrichment.timezone !== null && prov['timezone']?.provenanceType !== 'provided') {
      state.quads.push(
        DataFactory.quad(subject, TIMEZONE_PRED, DataFactory.literal(enrichment.timezone), DATA_GRAPH)
      );
    }

    // geohash — always emit; '0000' is a valid fallback value for coord-absent records
    if (enrichment.geohash !== null) {
      state.quads.push(
        DataFactory.quad(subject, GEOHASH_PRED, DataFactory.literal(enrichment.geohash), DATA_GRAPH)
      );
    }

    return NodeOutputBuilder.of('projected');
  }
}
