/**
 * VendorVocabulary — the single canonical vendor-slug list and display-label
 * lookup shared between SourceConfirmPanel and SchemaMappingPanel. Slugs match
 * `PlatformId` — the same vocabulary `CONFIRM_SOURCE`'s payload carries and the
 * ingest pipeline's model-detection adapters key off of (`DetectModelNode`,
 * `DecodeEdgeGuardNode`) — so this is the vendor vocabulary the pipeline
 * actually consumes. Labels reuse `Generators.listPlatforms()`'s existing
 * Title Case display names rather than introducing a second naming source.
 *
 * @module
 */

import { Generators } from '../../generators/index.js';

const _LABELS: ReadonlyMap<string, string> = new Map(
  Generators.listPlatforms().map(p => { return [p.id, p.label] as const; })
);

type VendorVocabularyEntryType = {
  readonly 'action': string;
  readonly 'label': string;
  readonly 'meaning': string;
  readonly 'slug': string;
  readonly 'status': 'detected' | 'unknown';
};

/** Domain object for the canonical vendor slug list and label lookup. */
export class VendorVocabulary {
  /** Every confirmable vendor slug, 'unknown' first, matching CONFIRM_SOURCE's payload vocabulary. */
  static readonly SLUGS: readonly string[] = ['unknown', ...Generators.listPlatforms().map(p => { const result = p.id;
    return result; })];

  static all(): readonly VendorVocabularyEntryType[] {
    const result = VendorVocabulary.SLUGS.map((slug) => {
      const result = VendorVocabulary.get(slug);
      return result;
    });
    return result;
  }

  static get(slug: string): VendorVocabularyEntryType {
    const unknown = slug === 'unknown' || slug === 'ambiguous';
    return {
      'action': unknown ? 'Confirm source manually' : 'Use detected source',
      'label': VendorVocabulary.label(slug),
      'meaning': unknown ? 'The upload needs an explicit source selection.' : 'The upload can use this platform adapter.',
      'slug': unknown ? 'unknown' : slug,
      'status': unknown ? 'unknown' : 'detected'
    };
  }

  /** Human-readable Title Case label for a vendor slug (falls back to the slug itself). */
  static label(slug: string): string {
    if (slug === 'unknown' || slug === 'ambiguous') { return 'Unknown'; }
    return _LABELS.get(slug) ?? slug;
  }
}
