/** @module */

import type { QuadInterface } from '@studnicky/json-tology/interfaces';
import type { Logger } from '@studnicky/logger';
import type { TimingInterface } from '@studnicky/timing/interfaces';

import { NoOpTiming, TIMING_STATUS, TimingEvent } from '@studnicky/timing';

import type { DagServices } from '../dags/services/DagServices.js';
import type { RejectCapture } from '../dags/state/RejectCapture.js';
import type { RdfTripleType } from '../graph/types/RdfTripleType.js';

import { CampaignEntity } from '../entities/CampaignEntity.js';
import { ClickEntity } from '../entities/ClickEntity.js';
import { LeadEntity } from '../entities/LeadEntity.js';
import { PostbackEntity } from '../entities/PostbackEntity.js';
import { QualityEntity } from '../entities/QualityEntity.js';
import { SpendEntity } from '../entities/SpendEntity.js';
import { LeadographyIris } from '../ontology/LeadographyIris.js';
import { LeadographyRegistry } from '../ontology/LeadographyRegistry.js';
import { ProvenanceEntity } from '../semantic/ProvenanceEntity.js';
import { Log } from './Log.js';

// ── Module-private types ─────────────────────────────────────────────────────

type EntitySchema = Record<string, unknown> & { '$id': string };

// ── Module-private schema dispatch ────────────────────────────────────────────

const SCHEMA_BY_TYPE: ReadonlyMap<string, EntitySchema> = new Map<string, EntitySchema>([
  ['campaign_fact', CampaignEntity.Schema],
  ['click_fact', ClickEntity.Schema],
  ['lead_fact', LeadEntity.Schema],
  ['postback_fact', PostbackEntity.Schema],
  ['quality_fact', QualityEntity.Schema],
  ['spend_fact', SpendEntity.Schema]
]);

function collectRequiredKeys(schema: EntitySchema): string[] {
  const keys: string[] = [];
  const allOf = schema['allOf'];
  if (Array.isArray(allOf)) {
    for (const block of allOf) {
      if (typeof block === 'object' && block !== null) {
        const blockRequired = (block as Record<string, unknown>)['required'];
        if (Array.isArray(blockRequired)) {
          for (const k of blockRequired) {
            if (typeof k === 'string') {
              keys.push(k);
            }
          }
        }
      }
    }
  }
  const topRequired = schema['required'];
  if (Array.isArray(topRequired)) {
    for (const k of topRequired) {
      if (typeof k === 'string') {
        keys.push(k);
      }
    }
  }
  return keys;
}

const REQUIRED_KEYS_BY_TYPE: ReadonlyMap<string, readonly string[]> = new Map(
  Array.from(SCHEMA_BY_TYPE.entries()).map(([recordType, schema]) => {
    return [recordType, collectRequiredKeys(schema)] as const;
  })
);

class RequiredFields {
  static build(
    record: Record<string, unknown>,
    requiredKeys: readonly string[]
  ): Record<string, unknown> {
    const result: Record<string, unknown> = {};
    for (const key of requiredKeys) {
      result[key] = record[key];
    }
    return result;
  }
}

type IriMintResult =
  | { 'iri': string; 'ok': true; }
  | { 'error': string; 'ok': false };

function tryForRecord(
  iriMint: DagServices.Interface['iriMint'],
  recordType: string,
  requiredFields: Record<string, unknown>
): IriMintResult {
  try {
    return { 'iri': iriMint.forRecord({ 'recordType': recordType, 'requiredFields': requiredFields }), 'ok': true };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return { 'error': message, 'ok': false };
  }
}

type ToQuadsResult =
  | { 'ok': true; 'quads': ReturnType<typeof LeadographyRegistry.toQuads> }
  | { 'error': string; 'ok': false; };

function tryToQuads(
  schema: EntitySchema,
  rec: Record<string, unknown>,
  options: { 'graphIri': string; 'iriFor': (ctx: { 'depth': number; 'path': string; 'value': unknown }) => string | undefined }
): ToQuadsResult {
  try {
    return { 'ok': true, 'quads': LeadographyRegistry.toQuads(schema, rec, options) };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return { 'error': message, 'ok': false };
  }
}

function provQuadsToTriples(quads: readonly QuadInterface[]): RdfTripleType[] {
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

// ── Namespace ─────────────────────────────────────────────────────────────────

export namespace ReifyStage {

  export type RunInputType = {
    'onProgress'(state: { 'processed': number; 'total': number }): void;
    'batchSize': number;
    'logger'?: Logger;
    'records': Record<string, unknown>[];
    'services': DagServices.Interface;
    'timing'?: TimingInterface;
  };

  export type RunResultType = {
    'entityCount': number;
    'quadCount': number;
    'rejectCount': number;
    'rejects': RejectCapture.Type[];
  };

  export async function run(input: RunInputType): Promise<RunResultType> {
    const { batchSize, logger, onProgress, records, services, 'timing': timingOpt } = input;
    const timing = timingOpt ?? NoOpTiming.create();

    const shapes = LeadographyRegistry.toShacl();
    let entityCount = 0;
    let quadCount = 0;

    const rejects: RejectCapture.Type[] = [];
    const fileId = 'reify-stage';

    const total = records.length;
    let batchStart = 0;

    while (batchStart < total) {
      const batchEnd = Math.min(batchStart + batchSize, total);
      timing.event(TimingEvent.create().component('reify-stage').operation('batch').status(TIMING_STATUS.START).build());
      logger?.debug(Log.entry({
        'component': 'reify-stage',
        'context': { 'batchEnd': batchEnd, 'batchStart': batchStart, 'total': total },
        'message': `reify batch ${batchStart}-${batchEnd} / ${total}`,
        'operation': 'batch'
      }));
      const batch = records.slice(batchStart, batchEnd);

      const batchDataTriples: RdfTripleType[] = [];
      const batchProvTriples: RdfTripleType[] = [];
      const batchRejects: RejectCapture.Type[] = [];
      const generatedAtIso = new Date().toISOString();

      for (let recIdx = 0; recIdx < batch.length; recIdx++) {
        const rec = batch[recIdx];
        if (rec === undefined) { continue; }
        const rowIndex = batchStart + recIdx;
        const recordType = typeof rec['recordType'] === 'string' ? rec['recordType'] : 'unknown';
        const sourceFileId = typeof rec['sourceFileId'] === 'string' ? rec['sourceFileId'] : fileId;
        const detectedModel = typeof rec['detectedModel'] === 'string' ? rec['detectedModel'] : null;

        const schema = SCHEMA_BY_TYPE.get(recordType);
        if (schema === undefined) {
          batchRejects.push({
            'detectedModel': detectedModel,
            'fileId': sourceFileId,
            'rawRow': null,
            'reason': `unknown record type '${recordType}' at reify`,
            'rowIndex': rowIndex,
            'stage': 'reify',
            'timestamp': Date.now()
          });
          continue;
        }

        const requiredKeys = REQUIRED_KEYS_BY_TYPE.get(recordType) ?? [];
        const requiredFields = RequiredFields.build(rec, requiredKeys);

        const iriMintResult = tryForRecord(services.iriMint, recordType, requiredFields);
        if (!iriMintResult.ok) {
          batchRejects.push({
            'detectedModel': detectedModel,
            'fileId': sourceFileId,
            'rawRow': null,
            'reason': iriMintResult.error,
            'rowIndex': rowIndex,
            'stage': 'reify',
            'timestamp': Date.now()
          });
          continue;
        }
        const recordIri = iriMintResult.iri;

        const iriFor = ({ depth, value }: { 'depth': number; 'path': string; 'value': unknown }): string | undefined => {
          if (depth !== 0) { return undefined; }
          if (typeof value !== 'object' || value === null) { return undefined; }
          const recVal = value as Record<string, unknown>;
          const rf: Record<string, unknown> = {};
          for (const key of requiredKeys) {
            rf[key] = recVal[key];
          }
          const innerResult = tryForRecord(services.iriMint, recordType, rf);
          return innerResult.ok ? innerResult.iri : undefined;
        };

        const toQuadsResult = tryToQuads(schema, rec, {
          'graphIri': LeadographyIris.dataGraph,
          'iriFor': iriFor
        });
        if (!toQuadsResult.ok) {
          batchRejects.push({
            'detectedModel': detectedModel,
            'fileId': sourceFileId,
            'rawRow': null,
            'reason': `toQuads failed at reify: ${toQuadsResult.error}`,
            'rowIndex': rowIndex,
            'stage': 'reify',
            'timestamp': Date.now()
          });
          continue;
        }
        const { quads } = toQuadsResult;

        const report = LeadographyRegistry.validateWithShacl(shapes, quads);
        if (!report.conforms) {
          batchRejects.push({
            'detectedModel': detectedModel,
            'fileId': sourceFileId,
            'rawRow': null,
            'reason': 'SHACL validation failed at reify',
            'rowIndex': rowIndex,
            'stage': 'reify',
            'timestamp': Date.now()
          });
          continue;
        }

        for (const q of quads) {
          batchDataTriples.push({ 'object': q.object, 'predicate': q.predicate, 'subject': q.subject });
        }

        const provQuads = ProvenanceEntity.activityQuads({
          'activityType': 'record-emit',
          'agent': recordType,
          'generatedAtIso': generatedAtIso,
          'subjectIri': recordIri
        });
        const provTriples = provQuadsToTriples(provQuads);
        for (const t of provTriples) {
          batchProvTriples.push(t);
        }

        entityCount++;
        quadCount += quads.length;
      }

      // Accumulate batch rejects into the global list (written to dead-letter by caller).
      for (const r of batchRejects) {
        rejects.push(r);
      }

      if (batchDataTriples.length > 0) {
        timing.event(TimingEvent.create().component('reify-stage').operation('write-data').status(TIMING_STATUS.START).build());
        await services.graphStore.addTriples(batchDataTriples, { 'graph': LeadographyIris.dataGraph });
        timing.event(TimingEvent.create().component('reify-stage').operation('write-data').status(TIMING_STATUS.COMPLETE).build());
      }
      if (batchProvTriples.length > 0) {
        timing.event(TimingEvent.create().component('reify-stage').operation('write-prov').status(TIMING_STATUS.START).build());
        await services.graphStore.addTriples(batchProvTriples);
        timing.event(TimingEvent.create().component('reify-stage').operation('write-prov').status(TIMING_STATUS.COMPLETE).build());
      }
      timing.event(TimingEvent.create().component('reify-stage').operation('batch').status(TIMING_STATUS.COMPLETE).build());

      onProgress({ 'processed': batchEnd, 'total': total });
      batchStart = batchEnd;
    }

    logger?.info(Log.entry({
      'component': 'reify-stage',
      'context': { 'entityCount': entityCount, 'quadCount': quadCount, 'rejectCount': rejects.length, 'spans': timing.getEvents() },
      'message': `reify done entities=${entityCount} quads=${quadCount} rejects=${rejects.length}`,
      'operation': 'complete'
    }));
    return { 'entityCount': entityCount, 'quadCount': quadCount, 'rejectCount': rejects.length, 'rejects': rejects };
  }

}
