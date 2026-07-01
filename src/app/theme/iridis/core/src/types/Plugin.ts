import type { TaskInterface } from './Pipeline.ts';

/** A JSON Schema object contributed by a plugin for output/metadata slot validation. */
export type JSONSchema = Record<string, unknown>;

export interface PluginSchemaContributionInterface {
  readonly 'metadata'?: Readonly<Record<string, JSONSchema>>;
  readonly 'outputs'?:  Readonly<Record<string, JSONSchema>>;
}

export interface PluginInterface {
  readonly 'name':    string;
  schemas?(): PluginSchemaContributionInterface;
  tasks(): readonly TaskInterface[];
  readonly 'version': string;
}
