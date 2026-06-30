/**
 * AppEffect — the full discriminated union of FSM side-effect descriptors.
 *
 * Effects are pure data; the runtime effect handler interprets them.
 *
 * @module
 */

import type { FileFormat } from '../../generators/types/FileFormat.js';
import type { PlatformId } from '../../generators/types/PlatformId.js';
import type { MyrmTurnType } from '../../myrm/MyrmTurn.js';
import type { Protocol } from '../worker/protocol.js';

type GenSelectionType = {
  'format': FileFormat.Type;
  'platform': PlatformId.Type;
  'weightPct': number;
};

export type AppEffectType =
  | { 'message': Protocol.UiToWorkerMsgType; 'variant': 'sendWorker'; }
  | { 'blankFillRate': number | null; 'count': number; 'gzip': boolean; 'selections': GenSelectionType[]; 'targetCountries': string[]; 'variant': 'streamDownload'; }
  | { 'blankFillRate': number | null; 'count': number; 'gzip': boolean; 'selections': GenSelectionType[]; 'targetCountries': string[]; 'variant': 'generateAndIngest'; }
  | { 'evidence': Protocol.EvidencePayloadType; 'variant': 'composeNarrative'; }
  | { 'mode': 'dark' | 'light'; 'schema': string; 'seed': string; 'variant': 'derivePalette'; }
  | { 'css': string; 'variant': 'applyCssVars'; }
  | { 'palette': Record<string, [number, number, number, number]>; 'pockets': Protocol.GeoSegmentMetricsType[]; 'variant': 'bakeHeatmap'; }
  | { 'variant': 'myrmLoadContext'; }
  | { 'turn': MyrmTurnType; 'variant': 'myrmSaveTurn'; }
  | { 'variant': 'myrmClearContext'; };
