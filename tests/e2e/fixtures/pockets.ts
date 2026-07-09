import type { Protocol } from '../../../src/app/worker/protocol.js';

export function makePocket(overrides?: Partial<Protocol.GeoSegmentMetricsType>): Protocol.GeoSegmentMetricsType {
  return {
    'campaignIds': [],
    'count': 10,
    'country': 'US',
    'daypart': null,
    'device': null,
    'geoType': 'derived',
    'geohashCell': '8928308280fffff',
    'lat': 32.7767,
    'lng': -96.797,
    'offer': null,
    'page': null,
    'pocketId': 'geo:us:tx:dallas',
    'sampleIris': [],
    'score': 0.31,
    'source': null,
    'sourceRows': [],
    'tier': 'poison',
    ...overrides
  };
}
