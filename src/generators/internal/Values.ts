/**
 * Values — seed-bridged json-schema-faker + @faker-js/faker value engine.
 *
 * JSONSchemaFaker.generate() is synchronous. Both the random option and the
 * faker seed are rebound immediately before each call — no await between bind
 * and generate — so concurrent async generators interleaving at await points
 * never corrupt each other's PRNG stream. faker is re-seeded on every
 * string() call from our Rng so the faker sequence is deterministic under
 * the caller's seed and immune to other Values instances' interleaving.
 *
 * @module
 */

import type { Schema } from 'json-schema-faker';

import { faker } from '@faker-js/faker/locale/en';
import { JSONSchemaFaker } from 'json-schema-faker';

import type { JsonSchemaType } from '../../coinsort/types/JsonSchemaInterface.js';
import type { Rng } from './Rng.js';

export namespace Values {

  export type ApiType = {
    generate(input: { readonly 'schema': JsonSchemaType }): unknown;
    integer(input: { readonly 'schema': JsonSchemaType }): number;
    number(input: { readonly 'schema': JsonSchemaType }): number;
    string(input: { readonly 'fakerMethod': string }): string;
  };

  export const create = (input: { readonly 'rng': Rng.ApiType }): ApiType => {
    const { rng } = input;

    // Register faker extension once so { faker: 'path.method' } keyword works.
    JSONSchemaFaker.extend('faker', () => {
      const instance = faker;
      return instance;
    });

    // Store a direct reference to rng.next — the closure already binds the
    // RNG state so no .bind() call is needed.
    const boundRng = rng.next;

    return {
      'generate': (inner) => {
        // Re-bind random immediately before generate — no await between.
        JSONSchemaFaker.option({
          'alwaysFakeOptionals': true,
          'random': boundRng,
          'useDefaultValue': false
        });
        return JSONSchemaFaker.generate(inner.schema as unknown as Schema);
      },
      'integer': (inner) => {
        JSONSchemaFaker.option({
          'alwaysFakeOptionals': true,
          'random': boundRng,
          'useDefaultValue': false
        });
        const raw = JSONSchemaFaker.generate(inner.schema as unknown as Schema);
        if (typeof raw !== 'number' || !Number.isFinite(raw)) {
          throw new Error(`Values.integer: expected finite number, got ${String(raw)}`);
        }
        return raw;
      },
      'number': (inner) => {
        JSONSchemaFaker.option({
          'alwaysFakeOptionals': true,
          'random': boundRng,
          'useDefaultValue': false
        });
        const raw = JSONSchemaFaker.generate(inner.schema as unknown as Schema);
        if (typeof raw !== 'number' || !Number.isFinite(raw)) {
          throw new Error(`Values.number: expected finite number, got ${String(raw)}`);
        }
        return raw;
      },
      'string': (inner) => {
        // Re-seed faker immediately before generation — same atomic
        // rebind-before-use pattern as the random option above.
        // Consuming one rng value here keeps the seed bridge deterministic.
        const fakerCallSeed = rng.int({ 'max': 2_147_483_647, 'min': 0 });
        faker.seed(fakerCallSeed);
        const fakerSchema: JsonSchemaType = {
          'faker': inner.fakerMethod,
          'type': 'string'
        };
        JSONSchemaFaker.option({
          'alwaysFakeOptionals': true,
          'random': boundRng,
          'useDefaultValue': false
        });
        const raw = JSONSchemaFaker.generate(fakerSchema as unknown as Schema);
        if (typeof raw !== 'string') {
          throw new Error(`Values.string: '${inner.fakerMethod}' returned ${typeof raw}`);
        }
        return raw;
      }
    };
  };

}
