/**
 * LoadedDateWindowType — the absolute `occurredAt` window discovered from
 * loaded ingest data, tracked by worker.ts's `activeLoadedDateWindow`.
 *
 * @module
 */

export type LoadedDateWindowType = { 'end': number | null; 'start': number | null } | null;
