export const PayoutPrimitive = {
  '$id': 'urn:leadography:primitive:payout',
  'description': 'Affiliate or partner payout amount (non-negative).',
  'minimum': 0,
  'title': 'Payout',
  'type': 'number'
} as const;
