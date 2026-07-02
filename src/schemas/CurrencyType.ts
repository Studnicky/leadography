import type { Currency } from './Currency.js';

export type CurrencyType = (typeof Currency)[keyof typeof Currency];
