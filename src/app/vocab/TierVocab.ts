/**
 * TierVocab — single source of truth for the four scoring tiers.
 *
 * Maps each tier to its presentation metadata: badge code, human label,
 * plain-language meaning, recommended action, and authoritative rgba color
 * (synced from LeadoLayerFactory FALLBACK_TIER constants).
 *
 * @module
 */

import type { Protocol } from '../worker/protocol.js';

type TierEntry = {
  readonly 'action': string;
  readonly 'badgeClassName': string;
  readonly 'code': 'P' | 'S' | 'U' | 'W';
  readonly 'label': string;
  readonly 'meaning': string;
  readonly 'rgba': [number, number, number, number];
  readonly 'role': string;
};

type TierWithEntry = TierEntry & { readonly 'tier': Protocol.LeadTierType };

const TIER_MAP: ReadonlyMap<Protocol.LeadTierType, TierEntry> = new Map<Protocol.LeadTierType, TierEntry>([
  ['poison',    { 'action': 'Suppress segment', 'badgeClassName': 'bg-[var(--tier-poison)]/20 text-[var(--tier-poison)] border-transparent', 'code': 'P', 'label': 'Poison', 'meaning': 'Losing money; suppress this traffic.', 'rgba': [220, 50,  50,  235], 'role': 'tier-poison' }],
  ['scale',     { 'action': 'Increase spend', 'badgeClassName': 'bg-[var(--tier-scale)]/20 text-[var(--tier-scale)] border-transparent', 'code': 'S', 'label': 'Scale', 'meaning': 'Profitable segment with enough evidence.', 'rgba': [0,   200, 120, 235], 'role': 'tier-scale' }],
  ['uncertain', { 'action': 'Collect more data', 'badgeClassName': 'bg-[var(--tier-uncertain)]/20 text-[var(--tier-uncertain)] border-transparent', 'code': 'U', 'label': 'Uncertain', 'meaning': 'Not enough data for a confident call.', 'rgba': [255, 150, 40,  235], 'role': 'tier-uncertain' }],
  ['watchlist', { 'action': 'Watch closely', 'badgeClassName': 'bg-[var(--tier-watchlist)]/20 text-[var(--tier-watchlist)] border-transparent', 'code': 'W', 'label': 'Watchlist', 'meaning': 'Borderline segment that needs monitoring.', 'rgba': [255, 205, 60,  235], 'role': 'tier-watchlist' }]
]);

/** Stable display order for legend and summary rendering. */
const DISPLAY_ORDER: readonly Protocol.LeadTierType[] = ['scale', 'watchlist', 'uncertain', 'poison'];

/** Live theme palette's role-name → RGBA map (`PaletteArtifactType['rgba']`), narrowed to avoid a theme-module import here. */
type ResolvedPaletteType = Record<string, [number, number, number, number]>;

/**
 * Domain object for tier presentation vocabulary.
 * All four tiers (scale, poison, watchlist, uncertain) are covered.
 */
export class TierVocab {
  /** Return the presentation entry for a tier. Throws on unknown tier. */
  static get(tier: Protocol.LeadTierType): TierEntry {
    const entry = TIER_MAP.get(tier);
    if (entry === undefined) { throw new Error(`TierVocab: unknown tier "${tier}"`); }
    return entry;
  }

  /** Return all tiers in stable display order: scale, watchlist, uncertain, poison. */
  static all(): readonly TierWithEntry[] {
    const result: TierWithEntry[] = [];
    for (const tier of DISPLAY_ORDER) {
      const entry = TIER_MAP.get(tier);
      if (entry !== undefined) {
        result.push({ 'tier': tier, ...entry });
      }
    }
    return result;
  }

  /**
   * Resolve a tier's RGBA from the live theme palette when available (keyed
   * as `tier-{tier}-base`, matching `LeadoLayerFactory.tierColor`'s exact
   * role-key convention for the map), falling back to the static `rgba`
   * when `palette` is null or lacks that role.
   */
  static resolve(tier: Protocol.LeadTierType, palette: ResolvedPaletteType | null): [number, number, number, number] {
    const entry = TierVocab.get(tier);
    if (palette === null) { return entry.rgba; }
    return palette[`tier-${tier}-base`] ?? entry.rgba;
  }

  static legend(palette: ResolvedPaletteType | null): readonly (TierWithEntry & { readonly 'swatch': [number, number, number, number] })[] {
    const result = TierVocab.all().map((entry) => {
      return { ...entry, 'swatch': TierVocab.resolve(entry.tier, palette) };
    });
    return result;
  }
}
