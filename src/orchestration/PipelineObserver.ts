/** @module */

import type { DispatcherObserverType, ExecutionResultType, NodeStateInterface } from '@studnicky/dagonizer';
import type { Logger } from '@studnicky/logger';

import { Log } from './Log.js';

export namespace PipelineObserver {
  export function create(opts: { 'logger': Logger }): DispatcherObserverType {
    const { logger } = opts;
    const flowStarts = new Map<string, number>();
    const nodeStarts = new Map<string, number>();

    return {
      'onError': function(nodeName: string, error: Error, _state: NodeStateInterface, _placementPath: readonly string[]) {
        logger.error(Log.entry({
          'component': 'pipeline',
          'context': { 'error': error.message },
          'message': `${nodeName} threw: ${error.message}`,
          'operation': 'node-error',
          'status': 'failed'
        }));
      },
      'onFlowEnd': function(dagName: string, _state: NodeStateInterface, result: ExecutionResultType<NodeStateInterface>) {
        const start = flowStarts.get(dagName) ?? performance.now();
        const elapsed = Math.round(performance.now() - start);
        logger.info(Log.entry({
          'component': 'pipeline',
          'context': { 'elapsed': elapsed, 'outcome': result.terminalOutcome ?? 'none' },
          'message': `flow end dag=${dagName} outcome=${result.terminalOutcome ?? 'none'} (${elapsed}ms)`,
          'operation': 'flow-end'
        }));
      },
      'onFlowStart': function(dagName: string, _state: NodeStateInterface) {
        flowStarts.set(dagName, performance.now());
        logger.info(Log.entry({
          'component': 'pipeline',
          'message': `flow start dag=${dagName}`,
          'operation': 'flow-start'
        }));
      },
      'onNodeEnd': function(nodeName: string, output: string | null, _state: NodeStateInterface, placementPath: readonly string[]) {
        const key = `${nodeName}/${placementPath.join('/')}`;
        const start = nodeStarts.get(key) ?? performance.now();
        const elapsed = Math.round(performance.now() - start);
        logger.debug(Log.entry({
          'component': 'pipeline',
          'context': { 'elapsed': elapsed, 'output': output ?? '(terminal)' },
          'message': `node end ${nodeName} -> ${output ?? '(terminal)'} (${elapsed}ms)`,
          'operation': 'node-end'
        }));
      },
      'onNodeStart': function(nodeName: string, _state: NodeStateInterface, placementPath: readonly string[]) {
        const key = `${nodeName}/${placementPath.join('/')}`;
        nodeStarts.set(key, performance.now());
        logger.debug(Log.entry({
          'component': 'pipeline',
          'context': { 'path': placementPath.join('/') },
          'message': `node start ${nodeName} path=${placementPath.join('/')}`,
          'operation': 'node-start'
        }));
      },
      'onPhaseEnter': function(dagName: string, phase: 'pre' | 'post', placementName: string, _state: NodeStateInterface, _placementPath: readonly string[]) {
        logger.debug(Log.entry({
          'component': 'pipeline',
          'context': { 'phase': phase, 'placement': placementName },
          'message': `phase enter dag=${dagName} ${phase}/${placementName}`,
          'operation': 'phase-enter'
        }));
      },
      'onPhaseExit': function(dagName: string, phase: 'pre' | 'post', placementName: string, _state: NodeStateInterface, _placementPath: readonly string[]) {
        logger.debug(Log.entry({
          'component': 'pipeline',
          'context': { 'phase': phase, 'placement': placementName },
          'message': `phase exit dag=${dagName} ${phase}/${placementName}`,
          'operation': 'phase-exit'
        }));
      }
    };
  }
}
