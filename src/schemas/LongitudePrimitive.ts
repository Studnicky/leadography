export const LongitudePrimitive = {
  '$id': 'urn:leadography:primitive:longitude',
  'description': 'WGS-84 longitude in decimal degrees, constrained to [-180, 180].',
  'maximum': 180,
  'minimum': -180,
  'title': 'Longitude',
  'type': 'number'
} as const;
