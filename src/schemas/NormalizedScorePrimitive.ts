export const NormalizedScorePrimitive = {
  '$id': 'urn:leadography:primitive:normalizedScore',
  'description': 'Floating-point confidence score in the closed interval [0, 1] — used for Admiralty-scale confidence values and normalised probability fields.',
  'maximum': 1,
  'minimum': 0,
  'title': 'Normalized Score',
  'type': 'number'
} as const;
