export const LatitudePrimitive = {
  '$id': 'urn:leadography:primitive:latitude',
  'description': 'WGS-84 latitude in decimal degrees, constrained to [-90, 90].',
  'maximum': 90,
  'minimum': -90,
  'title': 'Latitude',
  'type': 'number'
} as const;
