import type { EngineInterface } from './engine.ts';
import type { TaskRegistryInterface } from './registry.ts';
import type { PaletteStateInterface } from './state.ts';

export type LifecyclePhaseType = 'onRunStart' | 'onRunEnd';

export interface LoggerInterface {
  debug(scope: string, op: string, message: string, context?: Record<string, unknown>): void;
  error(scope: string, op: string, message: string, context?: Record<string, unknown>): void;
  info(scope: string, op: string, message: string, context?: Record<string, unknown>):  void;
  trace(scope: string, op: string, message: string, context?: Record<string, unknown>): void;
  warn(scope: string, op: string, message: string, context?: Record<string, unknown>):  void;
}

export interface PipelineContextInterface {
  readonly 'engine':    EngineInterface;
  readonly 'logger':    LoggerInterface;
  readonly 'startedAt': number;
  readonly 'tasks':     TaskRegistryInterface;
}

export type TaskManifestInterface = {
  'description'?:   string;
  'name':           string;
  'phase'?:         LifecyclePhaseType;
  'reads'?:         string[];
  'requires'?:      string[];
  'writes'?:        string[];
};

export interface TaskInterface {
  readonly 'manifest'?: TaskManifestInterface;
  readonly 'name':      string;
  run(state: PaletteStateInterface, ctx: PipelineContextInterface): Promise<void> | void;
}
