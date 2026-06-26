/**
 * ValidateCanonicalNode — SHACL-validates the projected canonical quads.
 *
 * Uses LeadographyRegistry.toShacl() / validateWithShacl() to verify the
 * quads in state conform to the canonical entity schemas. Violations route
 * to 'rejected' with a captured RejectCapture; conforms routes to 'valid'.
 * A non-conforming row is never silently dropped (REQ-DAG-1).
 *
 * @module
 */

import type { NodeContextType, NodeOutputType } from '@studnicky/dagonizer';

import { NodeOutputBuilder, ScalarNode } from '@studnicky/dagonizer';

import type { GraphioRowState } from './GraphioRowState.js';

import { LeadographyRegistry } from '../../ontology/LeadographyRegistry.js';

type Output = 'rejected' | 'valid';

export class ValidateCanonicalNode extends ScalarNode<GraphioRowState, Output> {
  readonly name = 'graphio:validate-canonical';
  readonly outputs = ['valid', 'rejected'] as const;

  constructor(_services: unknown) {
    super();
  }

  get outputSchema(): Record<Output, { 'type': 'object' }> {
    return {
      'rejected': { 'type': 'object' },
      'valid': { 'type': 'object' }
    };
  }

  protected async executeOne(
    state: GraphioRowState,
    _context: NodeContextType
  ): Promise<NodeOutputType<Output>> {
    await Promise.resolve();

    if (state.quads.length === 0) {
      return NodeOutputBuilder.of('valid');
    }

    const shapes = LeadographyRegistry.toShacl();
    const report = LeadographyRegistry.validateWithShacl(shapes, state.quads);

    if (!report.conforms) {
      const parts: string[] = [];
      const resultsLen = report.results.length;
      for (let i = 0; i < resultsLen; i++) {
        const r = report.results[i];
        if (r !== undefined) { parts.push(r.resultMessage); }
      }
      const reason = parts.join('; ');

      state.rejects.push({
        'detectedModel': state.detectedModel,
        'fileId': state.fileId,
        'rawRow': state.rawRow,
        'reason': `SHACL violation: ${reason}`,
        'rowIndex': state.rowIndex,
        'stage': 'validate-canonical',
        'timestamp': Date.now()
      });

      return NodeOutputBuilder.of('rejected');
    }

    return NodeOutputBuilder.of('valid');
  }
}
