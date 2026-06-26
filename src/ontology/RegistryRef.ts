/**
 * RegistryRef — lazy singleton reference to the LeadographyRegistry instance.
 *
 * Breaks the circular import between entity files (which need the registry
 * for their `validate` functions) and `LeadographyRegistry.ts` (which imports
 * the entity schemas). Entity `validate` functions import only this module;
 * `LeadographyRegistry.ts` populates `RegistryRef.instance` after creation.
 *
 * `validate` functions MUST NOT be called before `LeadographyRegistry.ts`
 * has been imported at least once. In practice this is always satisfied
 * because the registry is imported before any domain logic runs.
 *
 * @module
 */

interface RegistryLikeInterface {
  'validate': (schemaId: string, data: unknown) => { readonly 'ok': boolean };
}

export const RegistryRef: { 'instance': null | RegistryLikeInterface } = { 'instance': null };
