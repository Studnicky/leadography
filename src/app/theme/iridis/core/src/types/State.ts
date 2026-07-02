import type { ColorRecordInterfaceType } from './Color.ts';
import type {
  ContrastAlgorithmType,
  ContrastPairInterfaceType,
  RoleSchemaInterfaceType
} from './Role.ts';
import type { RuntimeOptionsInterface } from './Runtime.ts';

export interface InputInterface {
  readonly 'bypass'?:    boolean;
  readonly 'colors':    readonly unknown[];
  readonly 'contrast'?: {
    readonly 'algorithm'?: ContrastAlgorithmType;
    readonly 'extra'?:     readonly ContrastPairInterfaceType[];
    readonly 'level'?:     'AA' | 'AAA';
  };
  /**
   * Selective emit filter: names of output slots to produce. Reserved for
   * the planned `@studnicky/iridis-anima` animation/interpolation engine,
   * which will use this field to request only the output slots it needs per
   * interpolation frame (avoiding unnecessary emit work on hot paths).
   * No current task reads this field; it is public API for future consumers.
   */
  readonly 'emit'?:      readonly string[];
  readonly 'maxColors'?: number;
  readonly 'metadata'?:  Record<string, unknown>;
  readonly 'roles'?:    RoleSchemaInterfaceType;
  readonly 'runtime'?:   RuntimeOptionsInterface;
}

/** Shape of a single contrast report entry (written by enforce:contrast). */
export type ContrastReportEntryInterfaceType = {
  'adjusted':   boolean;
  'algorithm':  string;
  'background': string;
  'foreground': string;
  'minRatio':   number;
  'passed':     boolean;
  'ratio':      number;
};

/** Shape of a single variant configuration entry (read by derive:variant). */
export type VariantConfigInterfaceType = {
  'invertLightness':  boolean;
  'lightnessOffset'?: number;
  'name':             string;
};

export interface PaletteStateInterface {
  'colors':            ColorRecordInterfaceType[];
  readonly 'input':    InputInterface;
  'metadata':          Record<string, unknown>;
  'outputs':           Record<string, unknown>;
  'roles':             Record<string, ColorRecordInterfaceType>;
  readonly 'runtime':  RuntimeOptionsInterface;
  'variants':          Record<string, Record<string, ColorRecordInterfaceType>>;
}
