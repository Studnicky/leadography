import type { PluginInterface } from './Plugin.ts';
import type { TaskRegistryInterface } from './Registry.ts';
import type { InputInterface, PaletteStateInterface } from './State.ts';

export interface EngineInterface {
  adopt(plugin: PluginInterface): void;
  pipeline(order: readonly string[]): void;
  run(input: InputInterface): Promise<PaletteStateInterface>;
  readonly 'tasks': TaskRegistryInterface;
}
