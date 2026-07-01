/**
 * AppEffect — the full discriminated union of FSM side-effect descriptors.
 *
 * Effects are pure data; the runtime effect handler interprets them.
 *
 * @module
 */

import type { MyrmTurnType } from '../../myrm/MyrmTurn.js';
import type { GenConfigEntity } from '../../schemas/config/GenConfigEntity.js';
import type { Protocol } from '../worker/protocol.js';

export type AppEffectType =
  | { 'message': Protocol.UiToWorkerMsgType; 'variant': 'sendWorker'; }
  | { 'genConfig': GenConfigEntity.Type; 'variant': 'streamDownload'; }
  | { 'genConfig': GenConfigEntity.Type; 'variant': 'generateAndIngest'; }
  | { 'evidence': Protocol.EvidencePayloadType; 'variant': 'composeNarrative'; }
  | { 'mode': 'dark' | 'light'; 'schema': string; 'seed': string; 'variant': 'derivePalette'; }
  | { 'css': string; 'variant': 'applyCssVars'; }
  | { 'palette': Record<string, [number, number, number, number]>; 'pockets': Protocol.GeoSegmentMetricsType[]; 'variant': 'bakeHeatmap'; }
  | { 'variant': 'myrmLoadContext'; }
  | { 'turn': MyrmTurnType; 'variant': 'myrmSaveTurn'; }
  | { 'variant': 'myrmClearContext'; };
