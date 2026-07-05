/** @module */

import type { Logger } from '@studnicky/logger';
import type { TimingInterface } from '@studnicky/timing/interfaces';

import { NoOpTiming, TIMING_STATUS, TimingEvent } from '@studnicky/timing';

import type { DagServices } from '../dags/services/DagServices.js';
import type { EmbeddedItemType } from '../semantic/types/EmbeddedItemType.js';

import { CampaignEntity } from '../entities/CampaignEntity.js';
import { ClickEntity } from '../entities/ClickEntity.js';
import { LeadEntity } from '../entities/LeadEntity.js';
import { PostbackEntity } from '../entities/PostbackEntity.js';
import { QualityEntity } from '../entities/QualityEntity.js';
import { SpendEntity } from '../entities/SpendEntity.js';
import { EmbeddingText } from '../semantic/EmbeddingText.js';
import { EmbedInputHash } from '../semantic/EmbedInputHash.js';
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

class EmbRecord {
  static build(rec: Record<string, unknown>): EmbeddingText.CanonicalRecordType {
    const recordType = typeof rec['recordType'] === 'string' ? rec['recordType'] : 'unknown';
    return {
      'campaignName': typeof rec['campaignName'] === 'string' ? rec['campaignName'] : null,
      'city': typeof rec['city'] === 'string' ? rec['city'] : null,
      'country': typeof rec['country'] === 'string' ? rec['country'] : null,
      'device': typeof rec['device'] === 'string' ? rec['device'] : null,
      'localHour': typeof rec['localHour'] === 'number' ? rec['localHour'] : null,
      'payout': typeof rec['payout'] === 'number' ? rec['payout'] : null,
      'platform': typeof rec['platform'] === 'string' ? rec['platform'] : null,
      'qualityStatus': typeof rec['qualityStatus'] === 'string' ? rec['qualityStatus'] : null,
      'recordType': recordType,
      'region': typeof rec['region'] === 'string' ? rec['region'] : null,
      'revenue': typeof rec['revenue'] === 'number' ? rec['revenue'] : null,
      'spend': typeof rec['spend'] === 'number' ? rec['spend'] : null,
      'status': typeof rec['status'] === 'string' ? rec['status'] : null
    };
  }
}

// ── Namespace ─────────────────────────────────────────────────────────────────

export namespace EmbedStage {

  export type PlannedBatchType = {
    readonly 'batchEnd': number;
    readonly 'items': readonly EmbeddedItemType[];
    readonly 'keywordDocs': readonly { 'id': string; 'text': string }[];
  };

  export type RunInputType = {
    'onProgress'(state: { 'processed': number; 'total': number }): void;
    'batchSize': number;
    'logger'?: Logger;
    'records': Record<string, unknown>[];
    'services': DagServices.Interface;
    'timing'?: TimingInterface;
  };

  export type RunResultType = {
    'keywordDocs': { 'id': string; 'text': string }[];
    'vectorCount': number;
  };

  export async function ensureCollection(services: DagServices.Interface): Promise<boolean> {
    const collection = services.config.vectorCollection;
    try {
      await services.vecStore.connect();
      await services.vecStore.createCollection(collection, services.embedder.dimensions);
      return true;
    } catch {
      return false;
    }
  }

  export async function* planBatches(input: RunInputType): AsyncGenerator<PlannedBatchType, RunResultType, void> {
    const { batchSize, logger, onProgress, records, services, 'timing': timingOpt } = input;
    const timing = timingOpt ?? NoOpTiming.create();

    const hashCache = new Map<string, string>();
    const allKeywordDocs: { 'id': string; 'text': string }[] = [];
    let vectorCount = 0;

    const total = records.length;
    let batchStart = 0;

    while (batchStart < total) {
      const batchEnd = Math.min(batchStart + batchSize, total);
      timing.event(TimingEvent.create().component('embed-stage').operation('batch').status(TIMING_STATUS.START).build());
      logger?.debug(Log.entry({
        'component': 'embed-stage',
        'context': { 'batchEnd': batchEnd, 'batchStart': batchStart, 'total': total },
        'message': `embed batch ${batchStart}-${batchEnd} / ${total}`,
        'operation': 'batch'
      }));
      const batch = records.slice(batchStart, batchEnd);

      const batchTexts: string[] = [];
      const batchIris: string[] = [];

      for (const rec of batch) {
        const recordType = typeof rec['recordType'] === 'string' ? rec['recordType'] : 'unknown';
        const schema = SCHEMA_BY_TYPE.get(recordType);
        if (schema === undefined) {
          continue;
        }

        const requiredKeys = REQUIRED_KEYS_BY_TYPE.get(recordType) ?? [];
        const requiredFields = RequiredFields.build(rec, requiredKeys);
        const sfid = typeof rec['sourceFileId'] === 'string' ? rec['sourceFileId'] : '';
        const srn = typeof rec['sourceRowNumber'] === 'number' ? rec['sourceRowNumber'] : 0;
        const recordIri = services.iriMint.forRecord({
          'recordType': recordType,
          'requiredFields': requiredFields,
          'sourceLocator': { 'sourceFileId': sfid, 'sourceRowNumber': srn }
        });

        const embRecord = EmbRecord.build(rec);
        const embeddingText = EmbeddingText.render({ 'record': embRecord });
        const hash = EmbedInputHash.of({ 'embeddingText': embeddingText });

        if (hashCache.get(recordIri) === hash) {
          continue;
        }

        batchTexts.push(embeddingText);
        batchIris.push(recordIri);
        hashCache.set(recordIri, hash);
      }

      if (batchTexts.length === 0) {
        timing.event(TimingEvent.create().component('embed-stage').operation('batch').status(TIMING_STATUS.COMPLETE).build());
        onProgress({ 'processed': batchEnd, 'total': total });
        yield {
          'batchEnd': batchEnd,
          'items': [],
          'keywordDocs': []
        };
        batchStart = batchEnd;
        continue;
      }

      timing.event(TimingEvent.create().component('embed-stage').operation('embed').status(TIMING_STATUS.START).build());
      const vectors = await services.embedder.embedBatch(batchTexts);
      timing.event(TimingEvent.create().component('embed-stage').operation('embed').status(TIMING_STATUS.COMPLETE).build());
      const batchItems: EmbeddedItemType[] = [];

      for (let i = 0; i < batchIris.length; i++) {
        const iri = batchIris[i];
        const text = batchTexts[i];
        const vectorNumbers = vectors[i];
        if (iri === undefined || text === undefined || vectorNumbers === undefined) {
          continue;
        }
        batchItems.push({
          'id': iri,
          'metadata': { 'recordIri': iri },
          'text': text,
          'vector': new Float32Array(vectorNumbers)
        });
      }

      const keywordDocs = batchItems.map((item) => {
        return { 'id': item.id, 'text': item.text ?? '' };
      });
      allKeywordDocs.push(...keywordDocs);
      vectorCount += batchItems.length;
      timing.event(TimingEvent.create().component('embed-stage').operation('batch').status(TIMING_STATUS.COMPLETE).build());

      onProgress({ 'processed': batchEnd, 'total': total });
      yield {
        'batchEnd': batchEnd,
        'items': batchItems,
        'keywordDocs': keywordDocs
      };
      batchStart = batchEnd;
    }

    logger?.info(Log.entry({
      'component': 'embed-stage',
      'context': { 'spans': timing.getEvents(), 'vectorCount': vectorCount },
      'message': `embed done vectors=${vectorCount}`,
      'operation': 'complete'
    }));
    return { 'keywordDocs': allKeywordDocs, 'vectorCount': vectorCount };
  }

  export async function run(input: RunInputType): Promise<RunResultType> {
    const collection = input.services.config.vectorCollection;

    if (!await ensureCollection(input.services)) {
      return { 'keywordDocs': [], 'vectorCount': 0 };
    }
    const allKeywordDocs: { 'id': string; 'text': string }[] = [];
    let vectorCount = 0;
    for await (const batch of planBatches(input)) {
      if (batch.items.length > 0) {
        await input.services.vecStore.upsert(collection, batch.items);
      }
      allKeywordDocs.push(...batch.keywordDocs);
      vectorCount += batch.items.length;
    }
    return { 'keywordDocs': allKeywordDocs, 'vectorCount': vectorCount };
  }

}
