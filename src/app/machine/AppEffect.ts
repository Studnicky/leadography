/**
 * AppEffect — the full discriminated union of FSM side-effect descriptors.
 *
 * Effects are pure data; the runtime effect handler interprets them.
 *
 * @module
 */

import type { FileFormat } from '../../generators/types/FileFormat.js';
import type { PlatformId } from '../../generators/types/PlatformId.js';
import type { Protocol } from '../worker/protocol.js';

type GenSelectionType = {
  'format': FileFormat.Type;
  'platform': PlatformId.Type;
  'weightPct': number;
};

export type AppEffectType =
  | { 'message': Protocol.UiToWorkerMsgType; 'variant': 'sendWorker'; }
  | { 'count': number; 'gzip': boolean; 'selections': GenSelectionType[]; 'variant': 'streamDownload'; }
  | { 'count': number; 'gzip': boolean; 'selections': GenSelectionType[]; 'variant': 'generateAndIngest'; }
  | { 'evidence': Protocol.EvidencePayloadType; 'variant': 'composeNarrative'; };
