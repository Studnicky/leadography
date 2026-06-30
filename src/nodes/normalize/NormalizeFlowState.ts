/**
 * NormalizeFlowState — per-row Dagonizer state for the normalize-<model>
 * sub-DAG.
 *
 * Extends NodeStateBase to carry all mutable row-processing fields through
 * the detect-model → decode-edge-guard → project-quads node chain. Fields
 * mirror the RowState.Type data contract (W2-B) as mutable class properties
 * so each node can read and update them in sequence.
 *
 * `quads` uses the RDF/JS `Quad` interface from `@rdfjs/types` (the type
 * emitted by `JsonTology.toQuads`); it is excluded from the snapshot because
 * N-Quad serialization is handled by the graph-store layer, not the checkpoint.
 *
 * @module
 */

import type { Quad } from '@rdfjs/types';

import { NodeStateBase } from '@studnicky/dagonizer';

import type { DecodeOutcome } from '../../adapters/types/DecodeOutcome.js';
import type { RejectCapture } from '../../dags/state/RejectCapture.js';
import type { RowState } from '../../dags/state/RowState.js';

export class NormalizeFlowState extends NodeStateBase {

  canonicalRecord: Record<string, unknown> | null = null;
  decodeOutcome: DecodeOutcome.Type | null = null;
  detectedModel: string | null = null;
  enrichment: RowState.EnrichmentType | null = null;
  fileId = '';
  quads: Quad[] = [];
  rawRow: Record<string, string | undefined> = {};
  recordIri: string | null = null;
  rejects: RejectCapture.Type[] = [];
  rowIndex = 0;

  override clone(): this {
    const cloned = super.clone();
    cloned.canonicalRecord = this.canonicalRecord === null
      ? null
      : { ...this.canonicalRecord };
    cloned.decodeOutcome = this.decodeOutcome;
    cloned.detectedModel = this.detectedModel;
    cloned.enrichment = this.enrichment;
    cloned.fileId = this.fileId;
    cloned.quads = [...this.quads];
    cloned.rawRow = { ...this.rawRow };
    cloned.recordIri = this.recordIri;
    cloned.rejects = [...this.rejects];
    cloned.rowIndex = this.rowIndex;
    return cloned;
  }

}
