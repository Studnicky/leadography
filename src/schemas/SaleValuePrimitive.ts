export const SaleValuePrimitive = {
  '$id': 'urn:leadography:primitive:saleValue',
  'description': 'Monetary value of a confirmed sale downstream of lead submission (non-negative).',
  'minimum': 0,
  'title': 'Sale Value',
  'type': 'number'
} as const;
