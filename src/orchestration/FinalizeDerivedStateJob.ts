import type { Protocol } from '../app/worker/protocol.js';
import type { GeoSegmentMetrics } from '../dags/state/GeoSegmentMetrics.js';

import { CountryCentroid } from '../geo/CountryCentroid.js';

const GH_ALPHABET = '0123456789bcdefghjkmnpqrstuvwxyz';
const GH_CHAR_MAP: Record<string, number> = {};
for (let i = 0; i < GH_ALPHABET.length; i += 1) {
  const ch = GH_ALPHABET[i];
  if (ch !== undefined) {
    GH_CHAR_MAP[ch] = i;
  }
}

type PocketCoordType = { 'geoType': Protocol.GeoType; 'lat': number; 'lng': number };

function buildBucketKey(
  country: string,
  daypart: number,
  device: null | string,
  geohash: string,
  page: null | string
): string {
  return `${country}\u001f${daypart.toString()}\u001f${device ?? ''}\u001f${geohash}\u001f${page ?? ''}`;
}

function decodeGeohash3(gh: string): { 'lat': number; 'lng': number } | null {
  if (gh.length !== 3) {
    return null;
  }
  let bits = 0;
  for (let index = 0; index < 3; index += 1) {
    const ch = gh[index];
    if (ch === undefined) {
      return null;
    }
    const value = GH_CHAR_MAP[ch];
    if (value === undefined) {
      return null;
    }
    bits = (bits << 5) | value;
  }
  let lonInt = 0;
  let latInt = 0;
  for (let index = 0; index < 8; index += 1) {
    lonInt = (lonInt << 1) | ((bits >>> (14 - 2 * index)) & 1);
  }
  for (let index = 0; index < 7; index += 1) {
    latInt = (latInt << 1) | ((bits >>> (13 - 2 * index)) & 1);
  }
  return {
    'lat': -90 + (latInt + 0.5) * (180 / 128),
    'lng': -180 + (lonInt + 0.5) * (360 / 256)
  };
}

function resolvePocketCoord(country: string, geohash: string): PocketCoordType {
  if (geohash !== '000') {
    const decoded = decodeGeohash3(geohash);
    if (decoded !== null) {
      return { 'geoType': 'derived', 'lat': decoded.lat, 'lng': decoded.lng };
    }
  }
  const centroid = CountryCentroid.lookup({ 'country': country });
  if (centroid !== null) {
    return { 'geoType': 'inferred', 'lat': centroid.lat, 'lng': centroid.lng };
  }
  return { 'geoType': 'none', 'lat': 0, 'lng': 0 };
}

function sampleRecordId(record: Record<string, unknown>): string | null {
  const sourceFileId = typeof record['sourceFileId'] === 'string' ? record['sourceFileId'] : null;
  const sourceRowNumber = typeof record['sourceRowNumber'] === 'number' ? record['sourceRowNumber'] : null;
  if (sourceFileId === null || sourceRowNumber === null) {
    return null;
  }
  return `${sourceFileId}:${sourceRowNumber}`;
}

type SampleRecordIriIndexEntryType = {
  readonly 'lat': number;
  readonly 'lng': number;
  readonly 'pocketId': string;
};

type SampleRecordPocketIndexUpdateType = {
  readonly 'entries': readonly [string, SampleRecordIriIndexEntryType][];
  readonly 'recordIris': readonly string[];
} | null;

type SampleRecordPocketIndexUpdatesType = ReadonlyMap<string, SampleRecordPocketIndexUpdateType>;

type SampleRecordCommitPlanType = {
  readonly 'dedupedSampleRecords': GeoSegmentMetrics.SampleRecordsType;
  readonly 'evictedSampleRecords': GeoSegmentMetrics.SampleRecordsType;
  readonly 'nextSampleRecordIds': ReadonlySet<string>;
  readonly 'nextSampleRecords': GeoSegmentMetrics.SampleRecordsType;
};

type SampleRecordIndexCommitPlanType = {
  readonly 'nextSampleRecordIriIndex': Map<string, { 'lat': number; 'lng': number; 'pocketId': string }>;
  readonly 'nextSampleRecordPocketIriIndex': Map<string, Set<string>>;
  readonly 'nextSampleRecordPocketRecordsIndex': Map<string, GeoSegmentMetrics.SampleRecordsType>;
};

type FinalizeDerivedStateRequestType = {
  readonly 'candidateSampleRecords': GeoSegmentMetrics.SampleRecordsType;
  readonly 'existingSampleRecordIds': ReadonlySet<string>;
  readonly 'existingSampleRecordIriIndex': ReadonlyMap<string, { 'lat': number; 'lng': number; 'pocketId': string }>;
  readonly 'existingSampleRecordPocketIriIndex': ReadonlyMap<string, ReadonlySet<string>>;
  readonly 'existingSampleRecordPocketRecordsIndex': ReadonlyMap<string, GeoSegmentMetrics.SampleRecordsType>;
  readonly 'existingSampleRecords': GeoSegmentMetrics.SampleRecordsType;
  readonly 'metrics': GeoSegmentMetrics.FoldAccumulatorType;
  readonly 'pocketIds': ReadonlySet<string>;
  readonly 'recordClamp': number;
};

type FinalizeDerivedStateResponseType = {
  readonly 'sampleRecordCommitPlan': SampleRecordCommitPlanType;
  readonly 'sampleRecordIndexCommitPlan': SampleRecordIndexCommitPlanType;
};

type FinalizeDerivedStateStatsType = {
  readonly 'indexPlanMs': number;
  readonly 'iriUpdateMs': number;
  readonly 'recordCommitMs': number;
};

type ProfiledFinalizeDerivedStateResponseType = {
  readonly 'response': FinalizeDerivedStateResponseType;
  readonly 'stats': FinalizeDerivedStateStatsType;
};

function buildSampleRecordIriIndexUpdates(
  metrics: GeoSegmentMetrics.FoldAccumulatorType,
  pocketIds: ReadonlySet<string>
): SampleRecordPocketIndexUpdatesType {
  const updates = new Map<string, SampleRecordPocketIndexUpdateType>();
  for (const pocketId of pocketIds) {
    const bucket = metrics[pocketId];
    if (bucket === undefined) {
      updates.set(pocketId, null);
      continue;
    }
    const coord = resolvePocketCoord(bucket.dimensionKey.country, bucket.dimensionKey.geohash);
    if (coord.geoType === 'none') {
      updates.set(pocketId, {
        'entries': [],
        'recordIris': []
      });
      continue;
    }
    const entries: [string, SampleRecordIriIndexEntryType][] = [];
    const recordIris: string[] = [];
    for (const recordIri of bucket.sampleIris) {
      entries.push([
        recordIri,
        {
          'lat': coord.lat,
          'lng': coord.lng,
          'pocketId': pocketId
        }
      ]);
      recordIris.push(recordIri);
    }
    updates.set(pocketId, { 'entries': entries, 'recordIris': recordIris });
  }
  return updates;
}

function buildSampleRecordCommitPlan(
  candidateSampleRecords: GeoSegmentMetrics.SampleRecordsType,
  existingSampleRecordIds: ReadonlySet<string>,
  existingSampleRecords: GeoSegmentMetrics.SampleRecordsType,
  recordClamp: number
): SampleRecordCommitPlanType {
  const nextSampleRecordIds = new Set(existingSampleRecordIds);
  const dedupedSampleRecords: GeoSegmentMetrics.SampleRecordsType = [];
  let evictedSampleRecords: GeoSegmentMetrics.SampleRecordsType = [];

  for (const record of candidateSampleRecords) {
    const incomingId = sampleRecordId(record);
    if (incomingId !== null) {
      if (nextSampleRecordIds.has(incomingId)) {
        continue;
      }
      nextSampleRecordIds.add(incomingId);
    }
    dedupedSampleRecords.push(record);
  }

  const nextSampleRecords = [...existingSampleRecords, ...dedupedSampleRecords];
  const overflow = nextSampleRecords.length - recordClamp;
  if (overflow > 0) {
    evictedSampleRecords = nextSampleRecords.splice(0, overflow);
    for (const sampleRecord of evictedSampleRecords) {
      const evictedId = sampleRecordId(sampleRecord);
      if (evictedId !== null) {
        nextSampleRecordIds.delete(evictedId);
      }
    }
  }

  return {
    'dedupedSampleRecords': dedupedSampleRecords,
    'evictedSampleRecords': evictedSampleRecords,
    'nextSampleRecordIds': nextSampleRecordIds,
    'nextSampleRecords': nextSampleRecords
  };
}

function buildBucketByKeyForPocketIds(
  metrics: GeoSegmentMetrics.FoldAccumulatorType,
  pocketIds: Iterable<string>
): Map<string, string> {
  const bucketByKey = new Map<string, string>();
  for (const pocketId of pocketIds) {
    const bucket = metrics[pocketId];
    if (bucket === undefined) {
      continue;
    }
    const daypart = bucket.dimensionKey.daypart;
    const device = bucket.dimensionKey.device;
    const page = bucket.dimensionKey.page;
    bucketByKey.set(
      buildBucketKey(
        bucket.dimensionKey.country,
        daypart,
        device,
        bucket.dimensionKey.geohash,
        page
      ),
      pocketId
    );
  }
  return bucketByKey;
}

function buildRecordBucketKey(record: Record<string, unknown>): string {
  const rawCountry = record['country'];
  const rawDaypart = record['localHour'];
  const rawDevice = record['device'];
  const rawGeohash = record['geohash'];
  const rawPage = record['page'];
  const country = typeof rawCountry === 'string' && rawCountry.length > 0 ? rawCountry : 'ZZ';
  const daypart = typeof rawDaypart === 'number' && Number.isFinite(rawDaypart) ? rawDaypart : 0;
  const device = typeof rawDevice === 'string' && rawDevice.length > 0 ? rawDevice : null;
  const geohash = typeof rawGeohash === 'string' && rawGeohash.length > 0 ? rawGeohash : '000';
  const page = typeof rawPage === 'string' && rawPage.length > 0 ? rawPage : null;
  return buildBucketKey(country, daypart, device, geohash, page);
}

function buildSampleRecordIndexCommitPlan(
  existingSampleRecordIriIndex: ReadonlyMap<string, { 'lat': number; 'lng': number; 'pocketId': string }>,
  existingSampleRecordPocketIriIndex: ReadonlyMap<string, ReadonlySet<string>>,
  existingSampleRecordPocketRecordsIndex: ReadonlyMap<string, GeoSegmentMetrics.SampleRecordsType>,
  updates: SampleRecordPocketIndexUpdatesType,
  dedupedSampleRecords: GeoSegmentMetrics.SampleRecordsType,
  nextSampleRecords: GeoSegmentMetrics.SampleRecordsType,
  metrics: GeoSegmentMetrics.FoldAccumulatorType,
  pocketIds: ReadonlySet<string>,
  evictedSampleRecords: GeoSegmentMetrics.SampleRecordsType
): SampleRecordIndexCommitPlanType {
  const nextSampleRecordIriIndex = new Map(existingSampleRecordIriIndex);
  const nextSampleRecordPocketIriIndex = new Map(
    existingSampleRecordPocketIriIndex as ReadonlyMap<string, Set<string>>
  );

  for (const [pocketId, update] of updates) {
    const existing = nextSampleRecordPocketIriIndex.get(pocketId);
    if (existing !== undefined) {
      for (const recordIri of existing) {
        nextSampleRecordIriIndex.delete(recordIri);
      }
    }
    if (update === null) {
      nextSampleRecordPocketIriIndex.delete(pocketId);
      continue;
    }
    for (const [recordIri, entry] of update.entries) {
      nextSampleRecordIriIndex.set(recordIri, entry);
    }
    if (update.recordIris.length === 0) {
      nextSampleRecordPocketIriIndex.delete(pocketId);
      continue;
    }
    nextSampleRecordPocketIriIndex.set(pocketId, new Set(update.recordIris));
  }

  if (evictedSampleRecords.length > 0) {
    const bucketByKey = buildBucketByKeyForPocketIds(metrics, Object.keys(metrics));
    const assignmentCache = new Map<string, string | null>();
    const nextSampleRecordPocketRecordsIndex = new Map<string, GeoSegmentMetrics.SampleRecordsType>();
    for (const record of nextSampleRecords) {
      const recordKey = buildRecordBucketKey(record);
      let pocketId = assignmentCache.get(recordKey);
      if (pocketId === undefined) {
        pocketId = bucketByKey.get(recordKey) ?? null;
        assignmentCache.set(recordKey, pocketId);
      }
      if (pocketId === null) {
        continue;
      }
      const existing = nextSampleRecordPocketRecordsIndex.get(pocketId);
      if (existing === undefined) {
        nextSampleRecordPocketRecordsIndex.set(pocketId, [record]);
        continue;
      }
      existing.push(record);
    }

    return {
      'nextSampleRecordIriIndex': nextSampleRecordIriIndex,
      'nextSampleRecordPocketIriIndex': nextSampleRecordPocketIriIndex,
      'nextSampleRecordPocketRecordsIndex': nextSampleRecordPocketRecordsIndex
    };
  }

  const bucketByKey = buildBucketByKeyForPocketIds(metrics, pocketIds);
  const nextSampleRecordPocketRecordsIndex = new Map(existingSampleRecordPocketRecordsIndex);
  const clonedPocketIds = new Set<string>();
  const assignmentCache = new Map<string, string | null>();
  for (const record of dedupedSampleRecords) {
    const recordKey = buildRecordBucketKey(record);
    let pocketId = assignmentCache.get(recordKey);
    if (pocketId === undefined) {
      pocketId = bucketByKey.get(recordKey) ?? null;
      assignmentCache.set(recordKey, pocketId);
    }
    if (pocketId === null || !pocketIds.has(pocketId)) {
      continue;
    }
    const existing = nextSampleRecordPocketRecordsIndex.get(pocketId);
    if (existing === undefined) {
      nextSampleRecordPocketRecordsIndex.set(pocketId, [record]);
      clonedPocketIds.add(pocketId);
      continue;
    }
    if (!clonedPocketIds.has(pocketId)) {
      nextSampleRecordPocketRecordsIndex.set(pocketId, [...existing, record]);
      clonedPocketIds.add(pocketId);
      continue;
    }
    existing.push(record);
  }

  return {
    'nextSampleRecordIriIndex': nextSampleRecordIriIndex,
    'nextSampleRecordPocketIriIndex': nextSampleRecordPocketIriIndex,
    'nextSampleRecordPocketRecordsIndex': nextSampleRecordPocketRecordsIndex
  };
}

export class FinalizeDerivedStateJob {
  static run(request: FinalizeDerivedStateRequestType): FinalizeDerivedStateResponseType {
    return FinalizeDerivedStateJob.profile(request).response;
  }

  static profile(request: FinalizeDerivedStateRequestType): ProfiledFinalizeDerivedStateResponseType {
    const now = (): number => {
      if (typeof performance !== 'undefined' && typeof performance.now === 'function') {
        return performance.now();
      }
      return Date.now();
    };
    const recordCommitStartMs = now();
    const sampleRecordCommitPlan = buildSampleRecordCommitPlan(
      request.candidateSampleRecords,
      request.existingSampleRecordIds,
      request.existingSampleRecords,
      request.recordClamp
    );
    const recordCommitMs = now() - recordCommitStartMs;
    const iriUpdateStartMs = now();
    const iriUpdates = buildSampleRecordIriIndexUpdates(request.metrics, request.pocketIds);
    const iriUpdateMs = now() - iriUpdateStartMs;
    const indexPlanStartMs = now();
    const sampleRecordIndexCommitPlan = buildSampleRecordIndexCommitPlan(
      request.existingSampleRecordIriIndex,
      request.existingSampleRecordPocketIriIndex,
      request.existingSampleRecordPocketRecordsIndex,
      iriUpdates,
      sampleRecordCommitPlan.dedupedSampleRecords,
      sampleRecordCommitPlan.nextSampleRecords,
      request.metrics,
      request.pocketIds,
      sampleRecordCommitPlan.evictedSampleRecords
    );
    const indexPlanMs = now() - indexPlanStartMs;
    return {
      'response': {
        'sampleRecordCommitPlan': sampleRecordCommitPlan,
        'sampleRecordIndexCommitPlan': sampleRecordIndexCommitPlan
      },
      'stats': {
        'indexPlanMs': indexPlanMs,
        'iriUpdateMs': iriUpdateMs,
        'recordCommitMs': recordCommitMs
      }
    };
  }
}
