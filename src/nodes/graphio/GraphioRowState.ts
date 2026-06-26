/**
 * GraphioRowState — per-row Dagonizer state for the W3-4 graphio node family.
 *
 * Wraps the RowState.Type data fields flowing through reify → validate-canonical
 * → emit-data-graph → emit-provenance-graph → vector-sink. Rejected-row captures
 * accumulate in `rejects` rather than being dropped (REQ-DAG-1).
 *
 * @module
 */

import type { Quad } from 'n3';

import { NodeStateBase } from '@studnicky/dagonizer';

import type { RejectCapture } from '../../dags/state/RejectCapture.js';
import type { RowState } from '../../dags/state/RowState.js';

export class GraphioRowState extends NodeStateBase {
  canonicalRecord: Record<string, unknown> | null = null;
  detectedModel: string | null = null;
  enrichment: RowState.EnrichmentType | null = null;
  fileId = '';
  quads: Quad[] = [];
  rawRow: Record<string, string | undefined> = {};
  recordIri: string | null = null;
  rejects: RejectCapture.Type[] = [];
  rowIndex = 0;
}
