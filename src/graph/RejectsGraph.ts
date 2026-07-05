/**
 * RejectsGraph — writes rejected-row captures to the dead-letter named graph.
 *
 * Every reject emitted by any pipeline stage is reified as a set of RDF triples
 * in `urn:leadography:graph:dead-letter`, giving it a deterministic IRI and a
 * full set of predicates that describe why and where it was rejected.
 *
 * The subject IRI is minted via `IriMint.forActivity` from the reject's
 * identifying fields (fileId, rowIndex, stage, reason, and a positional ordinal
 * to disambiguate multiple rejects with identical fields).
 *
 * @module
 */

import { DataFactory } from 'n3';

import type { RejectCapture } from '../dags/state/RejectCapture.js';
import type { GraphStoreAdapterInterface } from './types/GraphStoreAdapterInterface.js';
import type { RdfTripleType } from './types/RdfTripleType.js';

import { LeadographyIris } from '../ontology/LeadographyIris.js';
import { IriMint } from './IriMint.js';

const DEAD_LETTER_GRAPH_NODE = DataFactory.namedNode(LeadographyIris.deadLetterGraph);

export namespace RejectsGraph {

  /**
   * Build RDF triples for the supplied reject captures.
   *
   * Each triple carries `graph: DEAD_LETTER_GRAPH_NODE` so the dead-letter routing
   * is intrinsic to the triple. The array index supplies a positional ordinal that
   * disambiguates rejects sharing identical identifying fields.
   */
  export function toTriples(rejects: readonly RejectCapture.Type[]): RdfTripleType[] {
    const triples: RdfTripleType[] = [];

    for (let i = 0; i < rejects.length; i++) {
      const reject = rejects[i];
      if (reject === undefined) { continue; }
      const ordinal = i;

      const subjectIri = IriMint.forActivity({
        'activityType': 'reject',
        'seedParts': [
          reject.fileId,
          String(reject.rowIndex),
          reject.stage,
          reject.reason,
          String(ordinal)
        ]
      });

      const subject = DataFactory.namedNode(subjectIri);
      const rdfType = DataFactory.namedNode(LeadographyIris.rdfType);
      const xsdInteger = DataFactory.namedNode(`${LeadographyIris.XSD}integer`);
      const xsdLong = DataFactory.namedNode(`${LeadographyIris.XSD}long`);

      triples.push({
        'graph': DEAD_LETTER_GRAPH_NODE,
        'object': DataFactory.namedNode(LeadographyIris.rejectClass),
        'predicate': rdfType,
        'subject': subject
      });
      triples.push({
        'graph': DEAD_LETTER_GRAPH_NODE,
        'object': DataFactory.literal(reject.reason),
        'predicate': DataFactory.namedNode(LeadographyIris.rejectReasonPred),
        'subject': subject
      });
      triples.push({
        'graph': DEAD_LETTER_GRAPH_NODE,
        'object': DataFactory.literal(reject.stage),
        'predicate': DataFactory.namedNode(LeadographyIris.rejectStagePred),
        'subject': subject
      });
      triples.push({
        'graph': DEAD_LETTER_GRAPH_NODE,
        'object': DataFactory.literal(reject.fileId),
        'predicate': DataFactory.namedNode(LeadographyIris.rejectFileIdPred),
        'subject': subject
      });
      triples.push({
        'graph': DEAD_LETTER_GRAPH_NODE,
        'object': DataFactory.literal(String(reject.rowIndex ?? -1), xsdInteger),
        'predicate': DataFactory.namedNode(LeadographyIris.rejectRowIndexPred),
        'subject': subject
      });
      triples.push({
        'graph': DEAD_LETTER_GRAPH_NODE,
        'object': DataFactory.literal(reject.detectedModel ?? 'unknown'),
        'predicate': DataFactory.namedNode(LeadographyIris.rejectDetectedModelPred),
        'subject': subject
      });
      triples.push({
        'graph': DEAD_LETTER_GRAPH_NODE,
        'object': DataFactory.literal(String(reject.timestamp), xsdLong),
        'predicate': DataFactory.namedNode(LeadographyIris.rejectTimestampPred),
        'subject': subject
      });
      triples.push({
        'graph': DEAD_LETTER_GRAPH_NODE,
        'object': DataFactory.literal(JSON.stringify(reject.rawRow ?? {})),
        'predicate': DataFactory.namedNode(LeadographyIris.rejectRawRowPred),
        'subject': subject
      });
    }

    return triples;
  }

  /**
   * Write all supplied reject captures into the dead-letter named graph.
   *
   * Each reject becomes a set of RDF triples keyed by a deterministic subject
   * IRI minted from the reject's identifying fields. All triples are batch-written
   * in a single `addTriples` call.
   *
   * No-op when `rejects` is empty.
   */
  export async function write(
    rejects: readonly RejectCapture.Type[],
    graphStore: GraphStoreAdapterInterface
  ): Promise<void> {
    if (rejects.length === 0) {
      return;
    }
    const triples = toTriples(rejects);
    await graphStore.addTriples(triples);
  }

}
