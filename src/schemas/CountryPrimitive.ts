import { CountryCentroid } from '../geo/CountryCentroid.js';

export const CountryPrimitive = {
  '$id': 'urn:leadography:primitive:country',
  'description': 'ISO 3166-1 alpha-2 country code drawn from the validated country set (191 codes). Non-codes such as "ZZ" are rejected.',
  'enum': CountryCentroid.CODES,
  'title': 'Country Code',
  'type': 'string'
} as const;
