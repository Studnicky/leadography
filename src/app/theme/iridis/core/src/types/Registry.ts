import type { LifecyclePhaseType, TaskInterface, TaskManifestInterface } from './pipeline.ts';

export interface TaskRegistryInterface {
  has(name: string): boolean;
  hook(phase: LifecyclePhaseType, task: TaskInterface): void;
  hooks(phase: LifecyclePhaseType): readonly TaskInterface[];
  list(): readonly TaskManifestInterface[];
  register(task: TaskInterface): void;
  resolve(name: string): TaskInterface;
}
