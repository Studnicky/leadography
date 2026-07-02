export const SpendPrimitive = {
  '$id': 'urn:leadography:primitive:spend',
  'description': 'Advertising spend amount (non-negative, in declared currency).',
  'minimum': 0,
  'title': 'Spend',
  'type': 'number'
} as const;
