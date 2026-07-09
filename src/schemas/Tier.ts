/**
 * Tier — shared traffic-quality tier enum.
 *
 * Four-band classification (poison / scale / uncertain / watchlist) used
 * wherever a pocket's composite score is bucketed into a quality band.
 *
 * @module
 */

// Private tuple — source of truth for the Tier enum; drives FromSchema inference.
export const _TIER = ['poison', 'scale', 'uncertain', 'watchlist'] as const;

/** Named enum for the four traffic-quality tier bands. */
export const Tier = Object.freeze(
  Object.fromEntries(_TIER.map((v) => {return [v, v];})) as { readonly [K in typeof _TIER[number]]: K }
);

export type TierType = typeof _TIER[number];
