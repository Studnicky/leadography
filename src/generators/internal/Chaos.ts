/**
 * Chaos — composable cell-level noise functions for REQ-GEN-3.
 * Each function receives an Rng instance so all chaos is seed-deterministic.
 * Platform generators call these per-field to produce deliberately-chaotic exports.
 *
 * @module
 */

import type { RawCell } from '../types/RawCell.js';
import type { Rng } from './Rng.js';

export namespace Chaos {

  /**
   * Returns the value unchanged or replaces it with vendor-realistic emptiness
   * (null, undefined, or empty string) at the given probability.
   */
  export const maybeDrop = (input: {
    readonly 'probability': number;
    readonly 'rng': Rng.ApiType;
    readonly 'value': RawCell.Type;
  }): RawCell.Type => {
    if (!input.rng.bool({ 'probability': input.probability })) {
      return input.value;
    }
    const variant = input.rng.int({ 'max': 2, 'min': 0 });
    if (variant === 0) {
      return null;
    }
    if (variant === 1) {
      return undefined;
    }
    return '';
  };

  /**
   * Encodes a boolean as one of several vendor-specific truthy/falsy string
   * variants, drawn from the caller-supplied encoding lists.
   */
  export const encodeBool = <T extends string>(input: {
    readonly 'falsy': readonly T[];
    readonly 'rng': Rng.ApiType;
    readonly 'truthy': readonly T[];
    readonly 'value': boolean;
  }): T => {
    return input.value
      ? input.rng.pick({ 'items': input.truthy })
      : input.rng.pick({ 'items': input.falsy });
  };

  /**
   * Randomly formats a number as a locale-variant string, stray currency
   * symbol, or non-numeric blob to simulate real vendor export noise.
   */
  export const garbleNumber = (input: {
    readonly 'rng': Rng.ApiType;
    readonly 'value': number;
  }): number | string => {
    const n = input.rng.int({ 'max': 5, 'min': 0 });
    if (n === 1) {
      return input.value.toLocaleString('en-US', { 'maximumFractionDigits': 2 });
    }
    if (n === 2) {
      return input.value.toLocaleString('de-DE', { 'maximumFractionDigits': 2 });
    }
    if (n === 3) {
      return input.value.toLocaleString('fr-FR', { 'maximumFractionDigits': 2 });
    }
    if (n === 4) {
      return `$${input.value.toFixed(2)}`;
    }
    if (n === 5) {
      return input.rng.pick({ 'items': ['#ERROR', '-', 'N/A'] });
    }
    return input.value;
  };

  /**
   * Randomly changes the casing of a string label (lower, UPPER, or Title Case).
   */
  export const varyCase = (input: {
    readonly 'rng': Rng.ApiType;
    readonly 'value': string;
  }): string => {
    const choice = input.rng.int({ 'max': 2, 'min': 0 });
    if (choice === 0) {
      return input.value.toLowerCase();
    }
    if (choice === 1) {
      return input.value.toUpperCase();
    }
    return input.value.replace(/\b\w/gu, (ch) => {
      const upper = ch.toUpperCase();
      return upper;
    });
  };

  /**
   * Injects leading, trailing, or inner whitespace noise into a string.
   */
  export const whitespaceNoise = (input: {
    readonly 'rng': Rng.ApiType;
    readonly 'value': string;
  }): string => {
    const choice = input.rng.int({ 'max': 3, 'min': 0 });
    if (choice === 0) {
      return ` ${input.value}`;
    }
    if (choice === 1) {
      return `${input.value} `;
    }
    if (choice === 2) {
      return `  ${input.value}  `;
    }
    return input.value.replace(' ', '  ');
  };

  /**
   * Occasionally truncates the value or appends/prepends junk characters,
   * simulating corrupt vendor export cells.
   */
  export const corruptCell = (input: {
    readonly 'rng': Rng.ApiType;
    readonly 'value': string;
  }): string => {
    const choice = input.rng.int({ 'max': 2, 'min': 0 });
    if (choice === 0) {
      const len = Math.max(1, Math.floor(input.value.length * 0.5));
      return input.value.slice(0, len);
    }
    if (choice === 1) {
      const junk = input.rng.pick({ 'items': ['##', 'NULL', '\x00', '???'] });
      return `${input.value}${junk}`;
    }
    const junk = input.rng.pick({ 'items': ['!', '^', '~'] });
    return `${junk}${input.value}`;
  };

}
