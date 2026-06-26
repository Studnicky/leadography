/**
 * Services — composition root for the W4-A orchestration layer.
 *
 * Assembles the concrete `DagServices.Interface` from all infrastructure
 * implementations (graph store, IRI minter, vector store, embedder, adapters,
 * scoring, geo, time, LLM utilities). Headless-safe: no browser-only APIs.
 *
 * @module
 */

import type { DagServices } from '../dags/services/DagServices.js';

import { AdapterRegistry } from '../adapters/AdapterRegistry.js';
import { CountryCentroid } from '../geo/CountryCentroid.js';
import { GeohashTzMap } from '../geo/GeohashTzMap.js';
import { IriMint } from '../graph/IriMint.js';
import { TieredGraphStore } from '../graph/TieredGraphStore.js';
import { Decode } from '../llm/Decode.js';
import { Route } from '../llm/Route.js';
import { SourceEvaluator } from '../scoring/SourceEvaluator.js';
import { InMemoryVecStore } from '../semantic/InMemoryVecStore.js';
import { LocalTime } from '../time/LocalTime.js';
import { NumberLocale } from '../time/NumberLocale.js';
import { StubEmbedder } from './StubEmbedder.js';

export class Services {
  static build(): DagServices.Interface {
    const geoMap = new GeohashTzMap();

    const geo: DagServices.GeoServiceInterface = {
      'centroid': function(countryCode: string) {
        const args = { 'country': countryCode };
        return CountryCentroid.lookup(args);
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

    return {
      'adapters': AdapterRegistry,
      'coinsort': {
        'classify': function(_row: Record<string, unknown>) {
          return { 'allValid': false, 'fail': {}, 'failCount': 0, 'pass': {}, 'passCount': 0 };
        }
      },
      'config': {
        'corefAmbiguousMin': 0.6,
        'corefAutoThreshold': 0.9,
        'llmConfidenceThreshold': 0.7,
        'vectorCollection': 'leadography-records'
      },
      'embedder': new StubEmbedder(),
      'geo': geo,
      'graphStore': TieredGraphStore.oneTier(),
      'iriMint': IriMint,
      'llm': llm,
      'scoring': { 'evaluate': SourceEvaluator.evaluate },
      'time': time,
      'vecStore': new InMemoryVecStore()
    };
  }
}
