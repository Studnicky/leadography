/**
 * GeneratorOptions — the user-facing configuration for all platform generators.
 * Optional fields have defaults applied by Options.resolve before generation.
 *
 * @module
 */

export namespace GeneratorOptions {

  export type Type = {
    'blankFillRate'?: number;
    'chaos'?: number;
    'count': number;
    'gzip'?: boolean;
    'seed'?: number;
    'targetCountry'?: string;
  };

}
