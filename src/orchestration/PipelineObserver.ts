/** @module */

import type { DispatcherObserverType, ExecutionResultType, NodeStateInterface } from '@studnicky/dagonizer';
import type { Logger } from '@studnicky/logger';
import type { TimingInterface } from '@studnicky/timing/interfaces';

import { NoOpTiming, TIMING_STATUS, TimingEvent } from '@studnicky/timing';

import { Log } from './Log.js';

export namespace PipelineObserver {
  export function create(opts: { 'logger': Logger; 'timing'?: TimingInterface }): DispatcherObserverType {
    const { logger } = opts;
    const timing = opts.timing ?? NoOpTiming.create();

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
        timing.event(TimingEvent.create().component('pipeline').operation(dagName).status(TIMING_STATUS.COMPLETE).build());
        const timingEvents = timing.getEvents();
        const startMs = timingEvents[`pipeline.${dagName}.start`];
        const completeMs = timingEvents[`pipeline.${dagName}.complete`];
        const elapsed = startMs !== undefined && completeMs !== undefined
          ? Math.round(completeMs - startMs)
          : 0;
        logger.info(Log.entry({
          'component': 'pipeline',
          'context': { 'elapsed': elapsed, 'outcome': result.terminalOutcome ?? 'none', 'spans': timingEvents },
          'message': `flow end dag=${dagName} outcome=${result.terminalOutcome ?? 'none'} (${elapsed}ms)`,
          'operation': 'flow-end'
        }));
      },
      'onFlowStart': function(dagName: string, _state: NodeStateInterface) {
        timing.event(TimingEvent.create().component('pipeline').operation(dagName).status(TIMING_STATUS.START).build());
        logger.info(Log.entry({
          'component': 'pipeline',
          'message': `flow start dag=${dagName}`,
          'operation': 'flow-start'
        }));
      },
      'onNodeEnd': function(nodeName: string, output: string | null, _state: NodeStateInterface, placementPath: readonly string[]) {
        const key = `${nodeName}/${placementPath.join('/')}`;
        timing.event(TimingEvent.create().component('node').operation(key).status(TIMING_STATUS.COMPLETE).build());
        const timingEvents = timing.getEvents();
        const startMs = timingEvents[`node.${key}.start`];
        const completeMs = timingEvents[`node.${key}.complete`];
        const elapsed = startMs !== undefined && completeMs !== undefined
          ? Math.round(completeMs - startMs)
          : 0;
        logger.trace(Log.entry({
          'component': 'pipeline',
          'context': { 'elapsed': elapsed, 'output': output ?? '(terminal)' },
          'message': `node end ${nodeName} -> ${output ?? '(terminal)'} (${elapsed}ms)`,
          'operation': 'node-end'
        }));
      },
      'onNodeStart': function(nodeName: string, _state: NodeStateInterface, placementPath: readonly string[]) {
        const key = `${nodeName}/${placementPath.join('/')}`;
        timing.event(TimingEvent.create().component('node').operation(key).status(TIMING_STATUS.START).build());
        logger.trace(Log.entry({
          'component': 'pipeline',
          'context': { 'path': placementPath.join('/') },
          'message': `node start ${nodeName} path=${placementPath.join('/')}`,
          'operation': 'node-start'
        }));
      },
      'onPhaseEnter': function(dagName: string, phase: 'pre' | 'post', placementName: string, _state: NodeStateInterface, _placementPath: readonly string[]) {
        logger.trace(Log.entry({
          'component': 'pipeline',
          'context': { 'phase': phase, 'placement': placementName },
          'message': `phase enter dag=${dagName} ${phase}/${placementName}`,
          'operation': 'phase-enter'
        }));
      },
      'onPhaseExit': function(dagName: string, phase: 'pre' | 'post', placementName: string, _state: NodeStateInterface, _placementPath: readonly string[]) {
        logger.trace(Log.entry({
          'component': 'pipeline',
          'context': { 'phase': phase, 'placement': placementName },
          'message': `phase exit dag=${dagName} ${phase}/${placementName}`,
          'operation': 'phase-exit'
        }));
      }
    };
  }
}
