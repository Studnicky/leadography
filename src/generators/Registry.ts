/**
 * Registry — the authoritative list of all 12 platform generators.
 * Provides a read-only array, an id list, and a Map-backed byId lookup.
 * All 12 platform ids are known at compile time; byId throws only on
 * values outside PlatformId.Type (unreachable in practice).
 *
 * @module
 */

import type { PlatformGenerator } from './types/PlatformGenerator.js';
import type { PlatformId } from './types/PlatformId.js';

import { Cake } from './platforms/Cake.js';
import { Everflow } from './platforms/Everflow.js';
import { Google } from './platforms/Google.js';
import { Highlevel } from './platforms/Highlevel.js';
import { Hubspot } from './platforms/Hubspot.js';
import { Klaviyo } from './platforms/Klaviyo.js';
import { Mailchimp } from './platforms/Mailchimp.js';
import { Meta } from './platforms/Meta.js';
import { Redtrack } from './platforms/Redtrack.js';
import { Taboola } from './platforms/Taboola.js';
import { Tiktok } from './platforms/Tiktok.js';
import { Tune } from './platforms/Tune.js';

export namespace Registry {

  const ALL_GENERATORS: readonly PlatformGenerator.Type[] = [
    Cake.generator,
    Everflow.generator,
    Google.generator,
    Highlevel.generator,
    Hubspot.generator,
    Klaviyo.generator,
    Mailchimp.generator,
    Meta.generator,
    Redtrack.generator,
    Taboola.generator,
    Tiktok.generator,
    Tune.generator
  ];

  const BY_ID_MAP = new Map<PlatformId.Type, PlatformGenerator.Type>();
  for (let gi = 0; gi < ALL_GENERATORS.length; gi += 1) {
    const gen = ALL_GENERATORS[gi];
    if (gen !== undefined) {
      BY_ID_MAP.set(gen.id, gen);
    }
  }

  /** All 12 platform generators in alphabetical id order. */
  export const all: readonly PlatformGenerator.Type[] = ALL_GENERATORS;

  /** All 12 platform ids in alphabetical order. */
  const idsArr: PlatformId.Type[] = [];
  for (let gi = 0; gi < ALL_GENERATORS.length; gi += 1) {
    const gen = ALL_GENERATORS[gi];
    if (gen !== undefined) {
      idsArr.push(gen.id);
    }
  }
  export const ids: readonly PlatformId.Type[] = idsArr;

  /**
   * Returns the generator for the given platform id.
   * Throws a clear Error if the id is not registered (all 12 are always registered).
   */
  export const byId = (input: { readonly 'id': PlatformId.Type }): PlatformGenerator.Type => {
    const gen = BY_ID_MAP.get(input.id);
    if (gen === undefined) {
      throw new Error(`Registry.byId: unknown platform id "${input.id}"`);
    }
    return gen;
  };

}
