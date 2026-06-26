/**
 * Minimal ambient declaration for ajv-formats (CJS package, no exports field).
 * Overrides the module's default export to be directly callable as the
 * FormatsPlugin function, enabling `import addFormats from 'ajv-formats'`
 * without any casts.
 *
 * Must remain a script (no top-level imports) so that `declare module`
 * acts as an ambient override rather than an augmentation.
 */
declare module 'ajv-formats' {
  import type Ajv from 'ajv';

  type FormatsPluginOptions = string[] | { formats?: string[]; keywords?: boolean; mode?: string };

  interface FormatsPlugin {
    (ajv: Ajv, options?: FormatsPluginOptions): Ajv;
  }

  const addFormats: FormatsPlugin;
  export default addFormats;
  export type { FormatsPlugin, FormatsPluginOptions };
}
