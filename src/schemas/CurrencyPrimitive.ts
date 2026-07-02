// Local copy of the enum member list — must match Currency.ts's _CURRENCY.
const _CURRENCY = ['AUD', 'CAD', 'CHF', 'DKK', 'EUR', 'GBP', 'NOK', 'NZD', 'SEK', 'USD'] as const;

export const CurrencyPrimitive = {
  '$id': 'urn:leadography:primitive:currency',
  'description': 'ISO-4217 currency code subset used in monetization fields.',
  'enum': _CURRENCY,
  'title': 'Currency',
  'type': 'string'
} as const;
