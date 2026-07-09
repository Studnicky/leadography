/**
 * workerRuntimeTestFakes — shared `WorkerRuntime` dependency fakes for tests.
 *
 * `WorkerRuntime`'s dependency surface grows with every migration batch
 * (each adds more bridge callables — see `WorkerEffectType.ts`'s module
 * doc). Rebuilding a full throwing-stub object per test doesn't scale —
 * `makeWorkerRuntimeDependencies` returns every dependency as a stub that
 * throws if called, plus a real silent `Logger`, so each test only
 * overrides the handful of dependencies it actually exercises.
 *
 * @module
 */

import type { WorkerRuntime } from '../../src/orchestration/runtime/WorkerRuntime.js';

import { ConsoleTransport, Logger } from '@studnicky/logger';

type WorkerRuntimeDependenciesType = ConstructorParameters<typeof WorkerRuntime>[0];

export function silentLogger(): Logger {
  return Logger.create({ 'level': 'silent', 'transports': [ConsoleTransport.create({ 'level': 'silent' })] });
}

function throwingStub(name: string): () => never {
  return () => { throw new Error(`unexpected ${name} call`); };
}

/** A `workerContext`-shaped fake that records every posted message. */
export function makePostedCapture(): { 'postMessage': (msg: unknown) => void; 'posted': unknown[] } {
  const posted: unknown[] = [];
  return { 'postMessage': (msg) => { posted.push(msg); }, 'posted': posted };
}

export function makeWorkerRuntimeDependencies(
  overrides: Partial<WorkerRuntimeDependenciesType> = {}
): WorkerRuntimeDependenciesType {
  return {
    'logger': silentLogger(),
    'myrmGraph': {
      'clear': throwingStub('myrmGraph.clear'),
      'loadContext': throwingStub('myrmGraph.loadContext'),
      'saveTurn': throwingStub('myrmGraph.saveTurn')
    },
    'runArcAssociationsQuery': throwingStub('runArcAssociationsQuery'),
    'runClear': throwingStub('runClear'),
    'runComposeSparqlQuery': throwingStub('runComposeSparqlQuery'),
    'runConfirmMapping': throwingStub('runConfirmMapping'),
    'runConfirmSource': throwingStub('runConfirmSource'),
    'runExperimentQuery': throwingStub('runExperimentQuery'),
    'runExplainBadDataQuery': throwingStub('runExplainBadDataQuery'),
    'runGeohashLodQuery': throwingStub('runGeohashLodQuery'),
    'runGraphQuery': throwingStub('runGraphQuery'),
    'runInsightQuery': throwingStub('runInsightQuery'),
    'runLineageQuery': throwingStub('runLineageQuery'),
    'runMyrmIntentQuery': throwingStub('runMyrmIntentQuery'),
    'runQuery': throwingStub('runQuery'),
    'runQueryGraphQuery': throwingStub('runQueryGraphQuery'),
    'runRejectMapping': throwingStub('runRejectMapping'),
    'runRetune': throwingStub('runRetune'),
    'runSemanticQuery': throwingStub('runSemanticQuery'),
    'runSetCap': throwingStub('runSetCap'),
    'runSetConfig': throwingStub('runSetConfig'),
    'runTimelineQuery': throwingStub('runTimelineQuery'),
    'runTripsQuery': throwingStub('runTripsQuery'),
    'runUpload': throwingStub('runUpload'),
    'runViewportRecordsQuery': throwingStub('runViewportRecordsQuery'),
    'runWindowedPocketsQuery': throwingStub('runWindowedPocketsQuery'),
    'setActiveLlmConfig': throwingStub('setActiveLlmConfig'),
    'workerContext': { 'postMessage': throwingStub('workerContext.postMessage') },
    ...overrides
  };
}
