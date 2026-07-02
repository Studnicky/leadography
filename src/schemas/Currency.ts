const _CURRENCY = ['AUD', 'CAD', 'CHF', 'DKK', 'EUR', 'GBP', 'NOK', 'NZD', 'SEK', 'USD'] as const;
export const Currency = Object.freeze(
  Object.fromEntries(_CURRENCY.map((v) => {return [v, v];})) as { readonly [K in typeof _CURRENCY[number]]: K }
);
