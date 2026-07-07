/**
 * CorefStage — vector-cosine candidate search + owl:sameAs assertion over
 * already-embedded records (REQ-LLM-9, REQ-ONT-6).
 *
 * Runs after `EmbedStage` so every IRI it is given already has a stored
 * vector in `services.config.vectorCollection`. Uses
 * `EntityCandidateIndex.findCandidatesById` (no re-embedding) to fetch the
 * top-K nearest neighbours for each record, then applies the same threshold
 * bands as `ReifyEntitiesNode`:
 *   score ≥ corefAutoThreshold → auto owl:sameAs (identity + provenance graph)
 *   score ∈ [corefAmbiguousMin, corefAutoThreshold) → counted as ambiguous
 *   score < corefAmbiguousMin → no link
 *
 * @module
 */

import type { QuadInterface } from '@studnicky/json-tology/interfaces';
import type { Logger } from '@studnicky/logger';
import type { TimingInterface } from '@studnicky/timing/interfaces';

import { NoOpTiming, TIMING_STATUS, TimingEvent } from '@studnicky/timing';

import type { DagServices } from '../dags/services/DagServices.js';
import type { RdfTripleType } from '../graph/types/RdfTripleType.js';
import type { EntityCandidateType } from '../semantic/types/EntityCandidateType.js';

import { CorrelationEntity } from '../semantic/CorrelationEntity.js';
import { EntityCandidateIndex } from '../semantic/EntityCandidateIndex.js';
import { CanonicalDate } from '../time/CanonicalDate.js';
import { Log } from './Log.js';

// ── Module-private helpers ───────────────────────────────────────────────────

function quadsToTriples(quads: readonly QuadInterface[]): RdfTripleType[] {
  const result: RdfTripleType[] = [];
  const len = quads.length;
  for (let i = 0; i < len; i++) {
    const q = quads[i];
    if (q === undefined) { continue; }
    const { graph, object, predicate, subject } = q;
    if (graph.termType === 'NamedNode') {
      result.push({ 'graph': graph, 'object': object, 'predicate': predicate, 'subject': subject });
    } else {
      result.push({ 'object': object, 'predicate': predicate, 'subject': subject });
    }
  }
  return result;
}

/** Top-K neighbours fetched per record for candidate generation. */
const TOP_K = 5;

// ── Namespace ─────────────────────────────────────────────────────────────────

export namespace CorefStage {

  export type PlannedBatchType = {
    readonly 'ambiguousCount': number;
    readonly 'batchEnd': number;
    readonly 'sameAsCount': number;
    readonly 'triples': readonly RdfTripleType[];
  };

  export type RunInputType = {
    'connectCandidates'?: () => Promise<void>;
    'lookupCandidatesByIds'?: (iris: readonly string[]) => Promise<ReadonlyMap<string, readonly EntityCandidateType[]>>;
    'onProgress'(state: { 'processed': number; 'total': number }): void;
    'batchSize': number;
    /** Record IRIs already embedded into services.config.vectorCollection (EmbedStage's keywordDocs ids). */
    'iris': string[];
    'logger'?: Logger;
    'services': DagServices.Interface;
    'timing'?: TimingInterface;
  };

  export type RunResultType = {
    'ambiguousCount': number;
    'sameAsCount': number;
  };

  export async function* planBatches(input: RunInputType): AsyncGenerator<PlannedBatchType, RunResultType, void> {
    const { batchSize, connectCandidates, iris, logger, lookupCandidatesByIds, onProgress, services, 'timing': timingOpt } = input;
    const timing = timingOpt ?? NoOpTiming.create();
    const { corefAmbiguousMin, corefAutoThreshold } = services.config;

    const total = iris.length;
    if (total === 0) {
      return { 'ambiguousCount': 0, 'sameAsCount': 0 };
    }

    const candidateIndex = new EntityCandidateIndex(services.embedder, services.vecStore, {
      'collection': services.config.vectorCollection
    });
    const candidateConnect = connectCandidates ?? (() => {
      return candidateIndex.connect();
    });
    const batchLookup = lookupCandidatesByIds ?? ((batchIris: readonly string[]) => {
      return candidateIndex.findCandidatesByIds(batchIris, TOP_K);
    });

    try {
      await candidateConnect();
    } catch {
      return { 'ambiguousCount': 0, 'sameAsCount': 0 };
    }

    let sameAsCount = 0;
    let ambiguousCount = 0;
    const generatedAtIso = CanonicalDate.isoFromEpochMs(Date.now()) ?? '';

    let batchStart = 0;
    while (batchStart < total) {
      const batchEnd = Math.min(batchStart + batchSize, total);
      timing.event(TimingEvent.create().component('coref-stage').operation('batch').status(TIMING_STATUS.START).build());
      logger?.debug(Log.entry({
        'component': 'coref-stage',
        'context': { 'batchEnd': batchEnd, 'batchStart': batchStart, 'total': total },
        'message': `coref batch ${batchStart}-${batchEnd} / ${total}`,
        'operation': 'batch'
      }));

      const batchTriples: RdfTripleType[] = [];
      let batchSameAsCount = 0;
      let batchAmbiguousCount = 0;
      const batchIris = iris.slice(batchStart, batchEnd);
      const candidatesByIri = await batchLookup(batchIris);

      for (const iri of batchIris) {
        const candidates = candidatesByIri.get(iri) ?? [];

        for (const cand of candidates) {
          if (cand.iri === iri) { continue; }

          if (cand.score >= corefAutoThreshold) {
            const result = CorrelationEntity.assert({
              'confidence': cand.score,
              'confirmingSourceCount': 1,
              'credibility': 'B',
              'generatedAtIso': generatedAtIso,
              'matchStrategy': 'vector-cosine',
              'predicate': 'sameAs',
              'reliability': '2',
              'subjectIri': iri,
              'targetIri': cand.iri
            });
            for (const t of quadsToTriples(result.correlationQuads)) { batchTriples.push(t); }
            for (const t of quadsToTriples(result.provenanceQuads)) { batchTriples.push(t); }
            batchSameAsCount++;
          } else if (cand.score >= corefAmbiguousMin) {
            batchAmbiguousCount++;
          }
        }
      }

      sameAsCount += batchSameAsCount;
      ambiguousCount += batchAmbiguousCount;
      timing.event(TimingEvent.create().component('coref-stage').operation('batch').status(TIMING_STATUS.COMPLETE).build());
      onProgress({ 'processed': batchEnd, 'total': total });
      yield {
        'ambiguousCount': batchAmbiguousCount,
        'batchEnd': batchEnd,
        'sameAsCount': batchSameAsCount,
        'triples': batchTriples
      };
      batchStart = batchEnd;
    }

    logger?.info(Log.entry({
      'component': 'coref-stage',
      'context': { 'ambiguousCount': ambiguousCount, 'sameAsCount': sameAsCount, 'spans': timing.getEvents() },
      'message': `coref done sameAs=${sameAsCount} ambiguous=${ambiguousCount}`,
      'operation': 'complete'
    }));

    return { 'ambiguousCount': ambiguousCount, 'sameAsCount': sameAsCount };
  }

  export async function run(input: RunInputType): Promise<RunResultType> {
    let finalResult: RunResultType = { 'ambiguousCount': 0, 'sameAsCount': 0 };
    for await (const batch of planBatches(input)) {
      if (batch.triples.length > 0) {
        await input.services.graphStore.addTriples(batch.triples);
      }
      finalResult = {
        'ambiguousCount': finalResult.ambiguousCount + batch.ambiguousCount,
        'sameAsCount': finalResult.sameAsCount + batch.sameAsCount
      };
    }
    return finalResult;
  }

}
