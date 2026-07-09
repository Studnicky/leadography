/**
 * LoadServices — shared load-phase service-bag construction (geo, time, llm,
 * scoring, adapters, coinsort).
 *
 * Both `Services.build()` (eager, headless-safe composition root) and
 * `ServiceContainer.prepareLoad()` (per-phase lifecycle for the ingest
 * pipeline worker) need the identical load-phase bag — this is the single
 * source of truth for it so the two composition roots cannot drift.
 *
 * @module
 */

import type { DagServices } from '../dags/services/DagServices.js';

import { AdapterRegistry } from '../adapters/AdapterRegistry.js';
import { SchemaValidator } from '../coinsort/validators/SchemaValidator.js';
import { CountryCentroid } from '../geo/CountryCentroid.js';
import { GeohashTzMap } from '../geo/GeohashTzMap.js';
import { Decode } from '../llm/Decode.js';
import { Route } from '../llm/Route.js';
import { SourceEvaluator } from '../scoring/SourceEvaluator.js';
import { LocalTime } from '../time/LocalTime.js';
import { NumberLocale } from '../time/NumberLocale.js';

// ── Module-private validator instance (shared across build calls) ────────────

/** Detection schemas with injected $id for unambiguous SchemaValidator LRU keys. */
const DETECTION_SCHEMAS: Record<string, Record<string, unknown> & { '$id': string }> =
  Object.fromEntries(
    AdapterRegistry.all().map((a) => {
      const schema = { ...a.detectionSchema, '$id': `urn:leadography:detection:${a.id}` };
      return [a.id, schema] as const;
    })
  );

/** Shared SchemaValidator instance for `coinsort.classify`. */
const COINSORT_VALIDATOR = SchemaValidator.create({ 'cacheSize': 512 });

export namespace LoadServices {
  export type BagType = Pick<
    DagServices.Interface,
    'adapters' | 'coinsort' | 'geo' | 'llm' | 'scoring' | 'time'
  >;
}

export class LoadServices {

  /** Construct the load-phase service bag: geo, time, llm, scoring, adapters, coinsort. */
  static build(): LoadServices.BagType {
    const geoMap = new GeohashTzMap();

    const geo: DagServices.GeoServiceInterface = {
      'centroid': function(countryCode: string) {
        const result = CountryCentroid.lookup({ 'country': countryCode });
        return result;
      },
      'countryFromLocale': function(locale: string): string | null {
        try {
          const parsed = new Intl.Locale(locale);
          return parsed.region ?? null;
        } catch {
          return null;
        }
      },
      'timezoneFromCoords': function(lat: number, lng: number): string | null {
        try {
          const result = geoMap.lookup(lat, lng);
          return result.timezone;
        } catch {
          return null;
        }
      }
    };

    const time: DagServices.TimeServiceInterface = {
      'deriveLocal': LocalTime.derive,
      'parseNumber': NumberLocale.parse
    };

    const llm: DagServices.LlmServiceInterface = {
      'decodeNumbered': Decode.fromNumbered,
      'decodeToolCall': Decode.fromToolCall,
      'routeDeterministic': Route.deterministic
    };

    const coinsort: DagServices.CoinsortInterface = {
      'classify': function(row: Record<string, unknown>) {
        const result = COINSORT_VALIDATOR.classify(row, DETECTION_SCHEMAS);
        return result;
      }
    };

    return {
      'adapters': AdapterRegistry.createClassifier(),
      'coinsort': coinsort,
      'geo': geo,
      'llm': llm,
      'scoring': { 'evaluate': SourceEvaluator.evaluate },
      'time': time
    };
  }
}
