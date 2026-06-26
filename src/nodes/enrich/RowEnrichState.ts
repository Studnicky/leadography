/**
 * RowEnrichState — Dagonizer state class carrying a RowState.Type record
 * through the W3-3 enrich sub-DAG nodes.
 *
 * Extends NodeStateBase so the enrich nodes compile as ScalarNode subclasses.
 * The mutable `row` field accumulates per-field provenance (REQ-PROV-1) as
 * each enrichment node runs. Snapshot/restore covers primitive fields only;
 * n3 Quad values are not JSON-serialisable and are reset to `[]` on restore
 * (enrichment runs before emit, so no quads yet exist at this stage).
 *
 * @module
 */

import { NodeStateBase } from '@studnicky/dagonizer';

import type { RowState } from '../../dags/state/RowState.js';

export class RowEnrichState extends NodeStateBase {
  public row: RowState.Type;

  public constructor(row: RowState.Type) {
    super();
    this.row = row;
  }

  public override clone(): this {
    const Ctor = this.constructor as new (row: RowState.Type) => this;
    return new Ctor({ ...this.row });
  }

  protected override snapshotData(): { [key: string]: string | number | boolean | null } {
    return {
      'detectedModel': this.row.detectedModel,
      'fileId': this.row.fileId,
      'recordIri': this.row.recordIri,
      'rowIndex': this.row.rowIndex
    };
  }

  protected override restoreData(snapshot: unknown): void {
    const snap = typeof snapshot === 'object' && snapshot !== null
      ? (snapshot as Record<string, unknown>)
      : {};
    const detectedModel = snap['detectedModel'];
    const fileId = snap['fileId'];
    const recordIri = snap['recordIri'];
    const rowIndex = snap['rowIndex'];
    this.row = {
      'canonicalRecord': null,
      'decodeOutcome': null,
      'detectedModel': typeof detectedModel === 'string' ? detectedModel : null,
      'enrichment': null,
      'fileId': typeof fileId === 'string' ? fileId : this.row.fileId,
      'quads': [],
      'rawRow': {},
      'recordIri': typeof recordIri === 'string' ? recordIri : null,
      'rowIndex': typeof rowIndex === 'number' ? rowIndex : this.row.rowIndex
    };
  }
}
