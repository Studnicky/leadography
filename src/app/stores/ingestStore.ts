/**
 * ingestStore — per-upload ingest status: counts, throughput, reject count.
 * Fed by `ingest:progress` messages from the worker (RT-3).
 *
 * @module
 */

import { create } from 'zustand';

import type { Protocol } from '../worker/protocol.js';

type UploadStatusType = Protocol.IngestProgressType & {
  'completedAt': null | number;
  'startedAt': number;
};

type IngestStateType = {
  'activeUploadId': null | string;
  'beginUpload': (uploadId: string) => void;

  'completeUpload': (uploadId: string) => void;
  'recordCap': number;
  'reset': () => void;
  'setRecordCap': (cap: number) => void;
  'updateProgress': (progress: Protocol.IngestProgressType) => void;
  'uploads': Map<string, UploadStatusType>;
};

const DEFAULT_RECORD_CAP = 10_000;

export const useIngestStore = create<IngestStateType>()((set) => {return {
  'activeUploadId': null,
  'beginUpload': (uploadId) => {
    set((state) => {
      const next = new Map(state.uploads);
      next.set(uploadId, {
        'acceptedCount': 0,
        'completedAt': null,
        'rejectCount': 0,
        'rowsProcessed': 0,
        'startedAt': Date.now(),
        'throughputRps': 0,
        'uploadId': uploadId
      });
      return { 'activeUploadId': uploadId, 'uploads': next };
    });
  },

  'completeUpload': (uploadId) => {
    set((state) => {
      const existing = state.uploads.get(uploadId);
      if (existing === undefined) {
        return {};
      }
      const next = new Map(state.uploads);
      next.set(uploadId, { ...existing, 'completedAt': Date.now() });
      return { 'activeUploadId': null, 'uploads': next };
    });
  },

  'recordCap': DEFAULT_RECORD_CAP,

  'reset': () => {
    set({ 'activeUploadId': null, 'recordCap': DEFAULT_RECORD_CAP, 'uploads': new Map() });
  },

  'setRecordCap': (cap) => {
    set({ 'recordCap': cap });
  },

  'updateProgress': (progress) => {
    set((state) => {
      const existing = state.uploads.get(progress.uploadId);
      if (existing === undefined) {
        return {};
      }
      const next = new Map(state.uploads);
      next.set(progress.uploadId, {
        ...existing,
        'acceptedCount': progress.acceptedCount,
        'rejectCount': progress.rejectCount,
        'rowsProcessed': progress.rowsProcessed,
        'throughputRps': progress.throughputRps
      });
      return { 'uploads': next };
    });
  },

  'uploads': new Map()
};});
